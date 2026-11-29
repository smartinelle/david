// Coach voice playback and live voice sessions (zero dependencies, iOS WebKit safe).
// Audio is routed through an AnalyserNode so the orb and the coach figure react to real amplitude.
// Every request goes through window.davidApi.request (public/api.js).
//
// Turn-taking policy (web and native agree): half duplex. While the coach is
// thinking or speaking the runner's microphone is not sent anywhere, so the
// coach never hears and answers its own voice through the speaker. Listening
// resumes on its own as soon as the reply has been spoken. End stops it all.

// Pages should load api.js before this file. If one does not, load it on first use
// (the same loader is defined in workout.js; whichever runs first wins).
window.davidApiReady ||= () => {
  if (window.davidApi) return Promise.resolve(window.davidApi);
  window.davidApiLoading ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/api.js";
    script.onload = () =>
      window.davidApi ? resolve(window.davidApi) : reject(new Error("David couldn't start. Reload the page."));
    script.onerror = () => {
      window.davidApiLoading = null;
      reject(new Error("You're offline. Check your connection and try again."));
    };
    document.head.append(script);
  });
  return window.davidApiLoading;
};

async function voiceApiRequest(url, options) {
  const api = await window.davidApiReady();
  return api.request(url, options);
}

const voiceIsAbort = (error) => error?.name === "AbortError";
const voiceIsSignedOut = (error) => error?.status === 401 || error?.code === "auth_required";
const voiceIsApiError = (error) => Boolean(window.davidApi && error instanceof window.davidApi.ApiError);
const voiceFallbackMessage = () =>
  window.davidApi?.GENERIC || "David couldn't answer just now. Try again.";
const voiceNow = () => performance.now();
const voiceDelay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const VOICE = Object.freeze({
  recognizerRate: 24000, // "pcm" input of the live recognizer
  setupTimeoutMs: 10000, // token + socket + ready
  flushTimeoutMs: 2500, // end of turn decided, waiting for the last words
  turnTimeoutMs: 45000, // coach answer (server worst case is ~37 s)
  endOfTurn: 0.6, // inactivity probability over the 2 s horizon
  maxUtteranceMs: 40000, // a runner talking this long gets an answer anyway
  reconnects: 2, // live connection drops survived per session before recording instead
  recorderMaxMs: 30000,
  recorderSilenceMs: 900,
  recorderMinVoicedMs: 210, // shorter than this is a click or a breath, not a turn
  maxTranscript: 1500,
});

const VOICE_MESSAGES = Object.freeze({
  unsupported: "Use the David iPhone app or a browser with microphone support.",
  denied: "Allow microphone access to talk, or type a message.",
  noMic: "No microphone found. Connect one, or type a message.",
  micFailed: "Could not open the microphone. Tap the mic to try again.",
  micStopped: "The microphone stopped. Tap the mic to reconnect.",
  slow: "David took too long to answer. Try again.",
});

// Shared by window.davidVoice: the coach for the next session, whether the
// runner muted the microphone, and everything that is running and has to stop
// when the coach changes.
const voiceRegistry = {
  coachId: null,
  muted: false,
  mode: null, // "live" | "recorder" | "native" while a session runs
  sessions: new Set(),
  players: new Set(),
  timings: [],
};

// Per-turn latency marks (performance.now() ms), newest last. Read by
// window.davidVoice.timings and the end-to-end voice test.
function voiceMark(turn, key) {
  if (turn && turn[key] == null) turn[key] = Math.round(voiceNow());
}
function voiceNewTiming(mode) {
  const timing = { mode };
  voiceRegistry.timings.push(timing);
  if (voiceRegistry.timings.length > 30) voiceRegistry.timings.shift();
  return timing;
}

function voiceCoachId(options) {
  return voiceRegistry.coachId || options?.coach?.() || null;
}

// A turn is stale once the coach or the chat it was sent in is no longer the
// one on screen. Stale replies are never spoken.
function voiceTurnContext(options, coachId) {
  return { coach: coachId, chat: options?.chatStartedAt?.() };
}
function voiceTurnIsStale(context, options) {
  const coachNow = voiceCoachId(options);
  if (context.coach && coachNow && coachNow !== context.coach) return true;
  if (options?.chatStartedAt && options.chatStartedAt() !== context.chat) return true;
  return false;
}

function createAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    // "interactive" keeps output latency low; older WebKit rejects options.
    return new Ctx({ latencyHint: "interactive" });
  } catch {
    try {
      return new Ctx();
    } catch {
      return null;
    }
  }
}

function voiceBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function voicePcmRate(response) {
  const header = Number(response.headers.get("x-audio-sample-rate"));
  if (Number.isFinite(header) && header >= 8000) return header;
  const match = /rate=(\d+)/.exec(response.headers.get("content-type") || "");
  return match ? Number(match[1]) : 24000;
}

function createVoicePlayer({ onAmplitude, onSpeakingChange, onError } = {}) {
  let ctx = null;
  let unlocked = false;
  const activeSources = new Set();
  let activeController = null;
  let activeJobId = 0;
  let rafId = 0;
  let speaking = false;
  let smoothLevel = 0;

  function emitAmp(level) {
    if (typeof onAmplitude === "function") onAmplitude(level);
  }

  function setSpeaking(next) {
    if (speaking === next) return;
    speaking = next;
    if (typeof onSpeakingChange === "function") onSpeakingChange(next);
  }

  function stopMeter() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    smoothLevel = 0;
    emitAmp(0);
  }

  // One AudioContext for playback and microphone capture, created inside the
  // first tap. iOS reports "interrupted" (not "suspended") after a call, Siri or
  // the microphone starting, so anything but "running" gets a resume.
  function ensureContext() {
    if (!ctx || ctx.state === "closed") {
      ctx = createAudioContext();
      unlocked = false;
    }
    if (ctx && ctx.state !== "running") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  // Call from a user gesture: playing one silent sample is what unlocks Web
  // Audio on iOS for the rest of the page's life.
  function unlock() {
    const audioCtx = ensureContext();
    if (!audioCtx || unlocked) return;
    try {
      const source = audioCtx.createBufferSource();
      source.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
      source.connect(audioCtx.destination);
      source.start(0);
      unlocked = true;
    } catch {
      // Unlocking again on the next tap is harmless.
    }
  }

  async function running() {
    const audioCtx = ensureContext();
    if (!audioCtx) return null;
    if (audioCtx.state !== "running") {
      // Some browsers never settle resume() without a gesture; do not hang on it.
      await Promise.race([audioCtx.resume().catch(() => {}), voiceDelay(1500)]);
    }
    return audioCtx;
  }

  function stop() {
    activeJobId += 1;
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
    for (const source of activeSources) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // Already stopped
      }
    }
    activeSources.clear();
    stopMeter();
    setSpeaking(false);
  }

  function startMeter(analyser, jobId) {
    const samples = new Float32Array(analyser.fftSize);
    const update = () => {
      if (jobId !== activeJobId || !speaking) return;
      analyser.getFloatTimeDomainData(samples);
      let sumSq = 0;
      for (let i = 0; i < samples.length; i++) sumSq += samples[i] * samples[i];
      const normalized = Math.min(1, Math.sqrt(sumSq / samples.length) * 5.2);
      smoothLevel = smoothLevel * 0.55 + normalized * 0.45;
      emitAmp(smoothLevel);
      rafId = requestAnimationFrame(update);
    };
    if (rafId) cancelAnimationFrame(rafId);
    update();
  }

  // Raw 16-bit PCM read from the response as it streams in. Each ~100 ms of
  // audio is scheduled right behind the previous one, so playback starts at
  // the first bytes instead of after the whole reply has been synthesized.
  async function playPcm(response, audioCtx, jobId, controller, onStart) {
    const rate = voicePcmRate(response);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.72;
    analyser.connect(audioCtx.destination);
    let nextTime = 0;
    let started = false;
    let done = false;
    let finish;
    const ended = new Promise((resolve) => (finish = resolve));
    const settle = () => {
      if (done && activeSources.size === 0) finish();
    };
    const schedule = (bytes) => {
      const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
      if (!samples.length) return;
      const buffer = audioCtx.createBuffer(1, samples.length, rate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(analyser);
      const now = audioCtx.currentTime;
      // A small lead on the first chunk; after an underrun, continue right away.
      if (nextTime < now + 0.01) nextTime = now + (started ? 0.02 : 0.05);
      source.onended = () => {
        activeSources.delete(source);
        source.disconnect();
        settle();
      };
      activeSources.add(source);
      source.start(nextTime);
      nextTime += buffer.duration;
      if (!started) {
        started = true;
        setSpeaking(true);
        onStart?.();
        startMeter(analyser, jobId);
      }
    };

    const reader = response.body?.getReader?.();
    let pending = [];
    let pendingBytes = 0;
    // Schedule everything buffered except a trailing odd byte (half a sample).
    const flushPending = () => {
      const usable = pendingBytes - (pendingBytes % 2);
      if (usable <= 0) return;
      const joined = new Uint8Array(pendingBytes);
      let offset = 0;
      for (const part of pending) {
        joined.set(part, offset);
        offset += part.length;
      }
      schedule(joined.subarray(0, usable));
      pending = usable < pendingBytes ? [joined.slice(usable)] : [];
      pendingBytes -= usable;
    };
    try {
      if (!reader) {
        pending = [new Uint8Array(await response.arrayBuffer())];
        pendingBytes = pending[0].length;
      } else {
        for (;;) {
          const { done: streamDone, value } = await reader.read();
          if (jobId !== activeJobId || controller.signal.aborted) {
            reader.cancel().catch(() => {});
            return "aborted";
          }
          if (streamDone) break;
          if (!value?.length) continue;
          pending.push(value);
          pendingBytes += value.length;
          // 150 ms before the first chunk to ride out network jitter, then 100 ms chunks.
          if (pendingBytes >= rate * 2 * (started ? 0.1 : 0.15)) flushPending();
        }
      }
    } catch (error) {
      // The stream broke off mid-reply: play what arrived.
      if (voiceIsAbort(error) || jobId !== activeJobId) return "aborted";
    }
    if (jobId !== activeJobId) return "aborted";
    flushPending();
    done = true;
    if (!started) {
      analyser.disconnect();
      throw new Error("No audio");
    }
    settle();
    const aborted = new Promise((resolve) => controller.signal.addEventListener("abort", resolve, { once: true }));
    await Promise.race([ended, aborted]);
    analyser.disconnect();
    return controller.signal.aborted || jobId !== activeJobId ? "aborted" : "voice";
  }

  // A whole audio file (voice previews, or a server that answers with WAV).
  async function playFile(response, audioCtx, jobId, controller, onStart) {
    const arrayBuffer = await response.arrayBuffer();
    if (jobId !== activeJobId || controller.signal.aborted) return "aborted";
    const audioBuffer = await new Promise((resolve, reject) => {
      // Old WebKit only supports the callback form.
      const pending = audioCtx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
      pending?.then?.(resolve, reject);
    });
    if (jobId !== activeJobId || controller.signal.aborted) return "aborted";
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.72;
    analyser.connect(audioCtx.destination);
    const sourceNode = audioCtx.createBufferSource();
    sourceNode.buffer = audioBuffer;
    sourceNode.connect(analyser);
    activeSources.add(sourceNode);
    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        activeSources.delete(sourceNode);
        resolve();
      };
      sourceNode.onended = finish;
      controller.signal.addEventListener("abort", finish, { once: true });
      try {
        sourceNode.start(0);
        setSpeaking(true);
        onStart?.();
        startMeter(analyser, jobId);
      } catch (error) {
        settled = true;
        activeSources.delete(sourceNode);
        reject(error);
      }
    });
    analyser.disconnect();
    return controller.signal.aborted || jobId !== activeJobId ? "aborted" : "voice";
  }

  // `coach` is always the coach id (never the display name). `onStart` runs
  // when the first sound actually plays.
  async function speak({ text, voiceId, style, coach, signal, previewAsset, onStart } = {}) {
    const cleanText = String(text || "").trim();
    if (!cleanText && !previewAsset) return { source: "none" };

    stop();
    const jobId = activeJobId;
    const controller = new AbortController();
    activeController = controller;

    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) return { source: "aborted" };
      signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    try {
      const audioCtx = await running();
      if (!audioCtx) throw new Error("AudioContext unavailable");
      if (jobId !== activeJobId || controller.signal.aborted) return { source: "aborted" };
      const synthesize = () =>
        voiceApiRequest("/api/tts", {
          json: {
            text: cleanText,
            ...(voiceId ? { voiceId } : {}),
            ...(style ? { style } : {}),
            ...(coach ? { coach } : {}),
            format: "pcm_24000",
            stream: true,
          },
          signal: controller.signal,
          raw: true,
        });
      let response;
      if (previewAsset) {
        response = await voiceApiRequest(previewAsset, { signal: controller.signal, raw: true });
      } else {
        try {
          response = await synthesize();
        } catch (error) {
          // One quick retry for a passing upstream failure (not for "not configured" or limits).
          if (!(voiceIsApiError(error) && error.status >= 500 && error.status !== 503)) throw error;
          await voiceDelay(250);
          if (jobId !== activeJobId || controller.signal.aborted) return { source: "aborted" };
          response = await synthesize();
        }
      }
      if (jobId !== activeJobId || controller.signal.aborted) return { source: "aborted" };
      const type = response.headers.get("content-type") || "";
      const source = type.startsWith("audio/pcm")
        ? await playPcm(response, audioCtx, jobId, controller, onStart)
        : await playFile(response, audioCtx, jobId, controller, onStart);
      return { source };
    } catch (error) {
      if (voiceIsAbort(error) || jobId !== activeJobId || controller.signal.aborted) {
        return { source: "aborted" };
      }
      // The reply is already in the chat; a missing voice for it is not an error
      // the runner has to act on, so nothing is shown and the voice loop goes on.
      console.info("Voice: reply not spoken", error?.status || error?.message || "");
      return { source: "unavailable" };
    } finally {
      if (signal) signal.removeEventListener("abort", onExternalAbort);
      if (activeController === controller) activeController = null;
      if (jobId === activeJobId) {
        stopMeter();
        setSpeaking(false);
      }
    }
  }

  const player = {
    unlock,
    // The shared AudioContext (created if needed). Microphone capture uses it too.
    context: ensureContext,
    running,
    suspend() {
      stop();
      return ctx?.state === "running" ? ctx.suspend().catch(() => {}) : Promise.resolve();
    },
    speak,
    stop,
    isSpeaking: () => speaking,
  };
  voiceRegistry.players.add(player);
  return player;
}

const voiceWorklets = new WeakMap();
function voiceLoadWorklet(ctx) {
  if (!voiceWorklets.has(ctx)) {
    const loading = ctx.audioWorklet.addModule("/voice-pcm.js?v=2");
    loading.catch(() => voiceWorklets.delete(ctx));
    voiceWorklets.set(ctx, loading);
  }
  return voiceWorklets.get(ctx);
}

function voiceRecorderType() {
  if (!window.MediaRecorder?.isTypeSupported) return "";
  // Opus in WebM where it exists (Chrome, Firefox, newer Safari); AAC in MP4 on older Safari.
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

// The native app owns the microphone and recognizer across screen lock.
function nativeVoiceSession(bridge, options) {
  const { onState, onError, sport, chatStartedAt, onSavedTurn, onUserSpeech, onTranscript } = options;
  let activeCoach = null;
  let state = "off";
  window.addEventListener("david-voice", ({ detail }) => {
    if (!detail || typeof detail !== "object") return;
    // activeCoach stays set after the native side reports "off": stopping an idle
    // native session is harmless, missing a restart that is still connecting is not.
    if (detail.type === "state") {
      state = typeof detail.state === "string" ? detail.state : "off";
      voiceRegistry.mode = state === "off" ? null : "native";
      onState(state);
    }
    if (detail.type === "speech") {
      // Newer app builds send the words so far with every word; only the first one syncs context.
      onUserSpeech?.(typeof detail.text === "string" ? detail.text : "");
      // Keep the native session on the current chat and sport.
      if (!detail.more) bridge.postMessage({ action: "context", sport: sport(), chatStartedAt: chatStartedAt() });
    }
    if (detail.type === "transcript" && typeof detail.message === "string") {
      const coachNow = voiceCoachId(options);
      if (!detail.coach || !coachNow || detail.coach === coachNow) onTranscript?.(detail.message, detail.id);
    }
    if (detail.type === "error" && detail.message) onError(detail.message);
    if (detail.type === "turn") {
      // A turn from a coach the runner has since left belongs to that chat, not this one.
      const coachNow = voiceCoachId(options);
      if (!detail.coach || !coachNow || detail.coach === coachNow) {
        onSavedTurn(detail.message, detail.answer, detail.id);
      }
      bridge.postMessage({ action: "ack", id: detail.id });
    }
  });
  const sync = () => bridge.postMessage({ action: "sync" });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });
  window.addEventListener("pageshow", sync);
  const session = {
    activeCoach: () => activeCoach,
    start() {
      const coach = voiceCoachId(options);
      if (!coach) return;
      // A second tap while the native side is still starting must not start twice.
      if (activeCoach === coach && state !== "off") return;
      activeCoach = coach;
      state = "connecting";
      onState("connecting");
      bridge.postMessage({ action: "start", coach, sport: sport(), chatStartedAt: chatStartedAt(), muted: voiceRegistry.muted });
      // Older app builds ignore `muted` on start; the separate message covers them.
      if (voiceRegistry.muted) bridge.postMessage({ action: "mute", muted: true });
    },
    stop() {
      activeCoach = null;
      voiceRegistry.muted = false;
      bridge.postMessage({ action: "stop" });
      // The native side confirms with a state event; do not leave the page in
      // "connecting" if that never comes (app in the background, older build).
      if (state !== "off") {
        state = "off";
        voiceRegistry.mode = null;
        onState("off");
      }
    },
    setMuted(muted) {
      bridge.postMessage({ action: "mute", muted });
    },
  };
  voiceRegistry.sessions.add(session);
  return { start: session.start, stop: session.stop };
}

// Web voice session. Live recognition streams the microphone to the recognizer
// and ends the turn on its semantic end-of-turn signal; when that is not
// available (no token, socket blocked, old browser) it records one utterance
// at a time and sends the recording instead. Both keep going hands-free:
// listen, answer, speak, listen again, until End.
function voiceSession(options = {}) {
  const { onTurn, onState, onError, onAmplitude, onUserSpeech, player } = options;
  const voicePlayer = player || createVoicePlayer({ onAmplitude, onError });
  let current = null;

  function emitAmp(level) {
    if (typeof onAmplitude === "function") onAmplitude(level);
  }

  function setState(session, state) {
    if (current !== session || session.state === state) return;
    session.state = state;
    onState?.(state);
  }

  function setTracks(session, enabled) {
    session.stream?.getAudioTracks().forEach((track) => (track.enabled = enabled && !voiceRegistry.muted));
  }

  function stop() {
    const session = current;
    if (!session) return;
    current = null;
    voiceRegistry.mode = null;
    voiceRegistry.muted = false;
    session.controller.abort();
    for (const cleanup of session.cleanups.splice(0).reverse()) {
      try {
        cleanup();
      } catch {
        // Keep releasing the rest.
      }
    }
    // Releases the microphone: every track ends (readyState "ended").
    session.stream?.getTracks().forEach((track) => track.stop());
    voicePlayer.stop();
    emitAmp(0);
    onState?.("off");
  }

  const endWith = (session, message) => {
    if (current !== session) return;
    stop();
    onError?.(message);
  };

  // One coach turn, shared by both input paths. Never throws; returns once the
  // reply has been spoken (or could not be), so the caller listens again.
  async function runTurn(session, input, timing) {
    setState(session, "reply");
    voiceMark(timing, "sentAt");
    const context = voiceTurnContext(options, session.coach);
    const limit = new AbortController();
    const abortTurn = () => limit.abort();
    session.controller.signal.addEventListener("abort", abortTurn, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      limit.abort();
    }, VOICE.turnTimeoutMs);
    let turn;
    try {
      turn = await onTurn(input, limit.signal);
    } catch (error) {
      if (current !== session) return;
      if (voiceIsSignedOut(error)) return endWith(session, error.message);
      onError?.(timedOut ? VOICE_MESSAGES.slow : voiceIsAbort(error) ? voiceFallbackMessage() : error?.message || voiceFallbackMessage());
      return;
    } finally {
      clearTimeout(timer);
      session.controller.signal.removeEventListener("abort", abortTurn);
    }
    if (current !== session) return;
    voiceMark(timing, "replyAt");
    const reply = typeof turn === "string" ? turn : turn?.reply;
    if (!reply || voiceTurnIsStale(context, options) || options?.isMuted?.()) return;
    const result = await voicePlayer.speak({
      text: reply,
      voiceId: typeof turn === "object" ? turn.voiceId : undefined,
      style: typeof turn === "object" ? turn.voiceStyle : undefined,
      coach: (typeof turn === "object" && turn.coachId) || session.coach || undefined,
      signal: session.controller.signal,
      onStart: () => {
        voiceMark(timing, "audioAt");
        setState(session, "speaking");
      },
    });
    if (timing) timing.spoken = result?.source;
  }

  // ---------------------------------------------------------- live recognition
  async function liveRecognition(session, ctx) {
    await voiceLoadWorklet(ctx);
    if (current !== session) return;
    const live = { ws: null, phase: "connecting", words: [], flushId: 0, flushTimer: 0, firstWordAt: 0, drops: 0, timing: null, redial: false };
    session.live = live;
    const tap = new AudioWorkletNode(ctx, "voice-pcm", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: { targetRate: VOICE.recognizerRate },
    });
    const silent = ctx.createGain();
    silent.gain.value = 0;
    session.source.connect(tap);
    // The worklet only runs while connected towards the destination; its output is silence.
    tap.connect(silent).connect(ctx.destination);
    const releaseTap = () => {
      tap.port.onmessage = null;
      try { session.source.disconnect(tap); } catch { /* already */ }
      tap.disconnect();
      silent.disconnect();
    };
    session.cleanups.push(releaseTap);
    session.cleanups.push(() => clearTimeout(live.flushTimer));
    tap.port.onmessage = ({ data }) => {
      if (current !== session || live.phase !== "listen") return;
      emitAmp(Math.min(1, (data.level || 0) * 6.5));
      const ws = live.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      // Over ~6 s of audio queued: the connection is stuck, start over.
      if (ws.bufferedAmount > 512 * 1024) {
        dropped(session, live, ws);
        return;
      }
      ws.send(`{"type":"audio","audio":"${voiceBase64(new Uint8Array(data.pcm.buffer))}"}`);
    };
    await connect(session, live);
    if (current !== session) return;
    voiceRegistry.mode = "live";
    session.mode = "live";
    listenAgain(session, live);
    session.fallback = () => {
      releaseTap();
      if (live.ws) {
        const ws = live.ws;
        live.ws = null;
        ws.close();
      }
      recorder(session, ctx);
    };
  }

  // Token, socket, setup, ready. Resolves when the recognizer is ready; rejects
  // (and closes the socket) on any failure before that.
  async function connect(session, live) {
    const { token } = await voiceApiRequest("/api/voice-token", { method: "POST", signal: session.controller.signal });
    if (current !== session) throw new DOMException("Voice stopped", "AbortError");
    if (!token) throw new Error("No voice token");
    const url = new URL("wss://api.gradium.ai/api/speech/asr");
    url.searchParams.set("token", token);
    const ws = new WebSocket(url);
    live.ws = ws;
    session.cleanups.push(() => {
      ws.onclose = ws.onerror = ws.onmessage = null;
      try { ws.close(); } catch { /* closed */ }
    });
    await new Promise((resolve, reject) => {
      let ready = false;
      const fail = (reason) => {
        clearTimeout(timer);
        ws.onclose = ws.onerror = ws.onmessage = null;
        try { ws.close(); } catch { /* closed */ }
        if (live.ws === ws) live.ws = null;
        reject(new Error(reason));
      };
      const timer = setTimeout(() => fail("Recognizer did not get ready"), VOICE.setupTimeoutMs);
      const onAbort = () => fail("aborted");
      session.controller.signal.addEventListener("abort", onAbort, { once: true });
      ws.onopen = () =>
        ws.send(JSON.stringify({ type: "setup", model_name: "default", input_format: "pcm", json_config: { language: "any" } }));
      ws.onerror = () => {
        if (!ready) fail("Recognizer connection failed");
      };
      ws.onclose = () => {
        if (!ready) fail("Recognizer closed during setup");
        else dropped(session, live, ws);
      };
      ws.onmessage = ({ data }) => {
        let msg;
        try {
          msg = JSON.parse(data);
        } catch {
          return;
        }
        if (!ready) {
          if (msg.type === "ready") {
            ready = true;
            clearTimeout(timer);
            session.controller.signal.removeEventListener("abort", onAbort);
            ws.onerror = () => dropped(session, live, ws);
            resolve();
          } else if (msg.type === "error") {
            fail("Recognizer refused setup");
          }
          return;
        }
        if (msg.type === "error") return dropped(session, live, ws);
        recognized(session, live, msg);
      };
    });
  }

  function recognized(session, live, msg) {
    if (current !== session) return;
    if (msg.type === "text") {
      // Half duplex: words heard while the coach thinks or talks are ignored.
      if (live.phase !== "listen" && live.phase !== "flush") return;
      const word = String(msg.text || "").trim();
      if (!word) return;
      if (!live.words.length) {
        live.firstWordAt = voiceNow();
        live.timing = voiceNewTiming("live");
        voiceMark(live.timing, "speechAt");
      }
      live.words.push(word);
      // The words so far, so the runner sees they were understood while still talking.
      onUserSpeech?.(live.words.join(" "));
      voiceMark(live.timing, "firstWordAt");
      live.timing.lastWordAt = Math.round(voiceNow());
      return;
    }
    if (msg.type === "step") {
      if (live.phase !== "listen" || !live.words.length) return;
      const vad = Array.isArray(msg.vad) ? msg.vad : [];
      const inactive = Number((vad[2] || vad[vad.length - 1])?.inactivity_prob) || 0;
      if (inactive > VOICE.endOfTurn || voiceNow() - live.firstWordAt > VOICE.maxUtteranceMs) endTurn(session, live);
      return;
    }
    if (msg.type === "flushed" && live.phase === "flush" && msg.flush_id === live.flushId) {
      finishUtterance(session, live);
    }
  }

  // The runner stopped talking: ask for the last words, then answer.
  function endTurn(session, live) {
    live.phase = "flush";
    voiceMark(live.timing, "endAt");
    live.flushId += 1;
    try {
      live.ws?.send(JSON.stringify({ type: "flush", flush_id: live.flushId }));
    } catch {
      // A dead socket is handled by its close event; the timer below answers anyway.
    }
    clearTimeout(live.flushTimer);
    live.flushTimer = setTimeout(() => {
      if (current === session && live.phase === "flush") finishUtterance(session, live);
    }, VOICE.flushTimeoutMs);
  }

  async function finishUtterance(session, live) {
    clearTimeout(live.flushTimer);
    const text = live.words.join(" ").replace(/\s+/g, " ").trim().slice(0, VOICE.maxTranscript);
    const timing = live.timing;
    live.words = [];
    live.timing = null;
    voiceMark(timing, "flushedAt");
    // Nothing but noise or punctuation: no empty turn.
    if (!/[\p{L}\p{N}]/u.test(text)) {
      if (live.ws) listenAgain(session, live);
      else redial(session, live);
      return;
    }
    live.phase = "turn";
    await runTurn(session, { text }, timing);
    if (current !== session) return;
    live.drops = 0;
    if (!live.ws || live.redial) redial(session, live);
    else listenAgain(session, live);
  }

  function listenAgain(session, live) {
    if (current !== session) return;
    live.phase = "listen";
    setTracks(session, true);
    setState(session, "listen");
  }

  // The live connection closed or broke while the session was running.
  function dropped(session, live, ws) {
    if (current !== session || live.ws !== ws) return;
    live.ws = null;
    ws.onclose = ws.onerror = ws.onmessage = null;
    try { ws.close(); } catch { /* closed */ }
    if (live.phase === "turn") {
      // Let the current answer finish, then reconnect.
      live.redial = true;
      return;
    }
    if (live.phase === "flush" || live.words.length) {
      // Answer what was already heard; reconnect afterwards.
      finishUtterance(session, live);
      return;
    }
    redial(session, live);
  }

  async function redial(session, live) {
    if (current !== session) return;
    live.redial = false;
    live.phase = "connecting";
    if (live.drops >= VOICE.reconnects) {
      session.fallback?.();
      return;
    }
    live.drops += 1;
    setState(session, "connecting");
    try {
      await voiceDelay(250 * live.drops);
      if (current !== session) return;
      await connect(session, live);
      listenAgain(session, live);
    } catch (error) {
      if (current !== session || voiceIsAbort(error)) return;
      if (voiceIsSignedOut(error)) return endWith(session, error.message);
      session.fallback?.();
    }
  }

  // ---------------------------------------------------- whole-utterance recorder
  function recorder(session, ctx) {
    if (current !== session) return;
    if (!window.MediaRecorder) return endWith(session, VOICE_MESSAGES.unsupported);
    session.mode = "recorder";
    voiceRegistry.mode = "recorder";
    const stream = session.stream;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    session.source.connect(analyser);
    session.cleanups.push(() => {
      try { session.source.disconnect(analyser); } catch { /* already */ }
    });
    const waveform = new Float32Array(analyser.fftSize);
    const mimeType = voiceRecorderType();
    let noiseFloor = 0.004;

    const listen = () => {
      if (current !== session) return;
      session.capturing = true;
      setTracks(session, true);
      let rec;
      try {
        rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      } catch {
        try {
          rec = new MediaRecorder(stream);
        } catch {
          return endWith(session, VOICE_MESSAGES.unsupported);
        }
      }
      session.recorder = rec;
      const chunks = [];
      const startedAt = voiceNow();
      let firstSpeech = 0;
      let lastSpeech = 0;
      let voicedMs = 0;
      let timing = null;

      rec.ondataavailable = (event) => {
        if (event.data?.size) chunks.push(event.data);
      };
      rec.onerror = () => endWith(session, VOICE_MESSAGES.micStopped);
      rec.onstop = async () => {
        clearInterval(timer);
        if (current !== session) return;
        // Silence, a click or a breath: record again, send nothing.
        if (voicedMs < VOICE.recorderMinVoicedMs) return listen();
        session.capturing = false;
        setTracks(session, false);
        emitAmp(0);
        let audio;
        try {
          const blob = new Blob(chunks, { type: rec.mimeType || mimeType || "audio/webm" });
          const data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = reject;
            reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
            reader.readAsDataURL(blob);
          });
          audio = { mimeType: blob.type.split(";")[0], data };
        } catch {
          return endWith(session, VOICE_MESSAGES.micStopped);
        }
        if (current !== session) return;
        if (!audio.data) return listen();
        await runTurn(session, { audio }, timing);
        listen();
      };

      const timer = setInterval(() => {
        if (current !== session || rec.state !== "recording") {
          clearInterval(timer);
          return;
        }
        analyser.getFloatTimeDomainData(waveform);
        let sumSq = 0;
        for (let i = 0; i < waveform.length; i++) sumSq += waveform[i] * waveform[i];
        const rms = Math.sqrt(sumSq / waveform.length);
        emitAmp(Math.min(1, rms * 6.5));
        const now = voiceNow();
        // Speech is clearly above the room's own level (fans, wind, traffic).
        if (rms > Math.max(0.012, noiseFloor * 3)) {
          if (!firstSpeech) firstSpeech = now;
          voicedMs += 70;
          lastSpeech = now;
          if (!timing && voicedMs >= VOICE.recorderMinVoicedMs) {
            timing = voiceNewTiming("recorder");
            timing.speechAt = Math.round(firstSpeech);
            onUserSpeech?.();
          }
        } else if (!voicedMs) {
          noiseFloor = noiseFloor * 0.95 + rms * 0.05;
        }
        const quietFor = lastSpeech ? now - lastSpeech : 0;
        // A blip too short to be speech: forget it and keep listening.
        if (voicedMs && voicedMs < VOICE.recorderMinVoicedMs && quietFor > 1200) {
          voicedMs = 0;
          firstSpeech = 0;
          lastSpeech = 0;
        }
        const spoke = voicedMs >= VOICE.recorderMinVoicedMs;
        if ((spoke && quietFor > VOICE.recorderSilenceMs) || now - startedAt > VOICE.recorderMaxMs) {
          clearInterval(timer);
          if (timing) {
            timing.lastWordAt = Math.round(lastSpeech);
            voiceMark(timing, "endAt");
          }
          try {
            rec.stop();
          } catch {
            endWith(session, VOICE_MESSAGES.micStopped);
          }
        }
      }, 70);
      session.cleanups.push(() => {
        clearInterval(timer);
        rec.ondataavailable = rec.onstop = rec.onerror = null;
        if (rec.state !== "inactive") {
          try { rec.stop(); } catch { /* stopped */ }
        }
      });

      try {
        rec.start();
      } catch {
        return endWith(session, VOICE_MESSAGES.micFailed);
      }
      setState(session, "listen");
    };

    listen();
  }

  async function start() {
    if (current) return;
    // Inside the tap: unlock playback for the whole session (iOS).
    voicePlayer.unlock();

    if (!navigator.mediaDevices?.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) {
      onError?.(VOICE_MESSAGES.unsupported);
      return;
    }

    const session = {
      coach: voiceCoachId(options),
      controller: new AbortController(),
      cleanups: [],
      state: null,
      mode: null,
      capturing: true,
    };
    current = session;
    setState(session, "connecting");

    try {
      const ctx = await voicePlayer.running();
      if (!ctx) throw Object.assign(new Error("No audio"), { name: "NotSupportedError" });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      if (current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      session.stream = stream;
      // A muted (disabled) track delivers silence: the recognizer stays
      // connected and ends a half-spoken turn on that silence.
      setTracks(session, true);
      const track = stream.getAudioTracks()[0];
      const onEnded = () => endWith(session, VOICE_MESSAGES.micStopped);
      track?.addEventListener("ended", onEnded);
      session.cleanups.push(() => track?.removeEventListener("ended", onEnded));
      session.source = ctx.createMediaStreamSource(stream);
      session.cleanups.push(() => session.source.disconnect());

      const canStream =
        window.davidGradiumReady !== false && ctx.audioWorklet && window.AudioWorkletNode && window.WebSocket;
      if (canStream) {
        const mark = session.cleanups.length;
        try {
          await liveRecognition(session, ctx);
          return;
        } catch (error) {
          if (current !== session || voiceIsAbort(error)) return;
          if (voiceIsSignedOut(error)) return endWith(session, error.message);
          // Live recognition is unavailable (token refused, socket blocked):
          // record whole utterances instead, without bothering the runner.
          console.info("Voice: recording whole utterances", error?.status || error?.message || "");
          session.live = null;
          for (const cleanup of session.cleanups.splice(mark).reverse()) {
            try { cleanup(); } catch { /* released */ }
          }
        }
      }
      recorder(session, ctx);
    } catch (error) {
      if (current !== session || voiceIsAbort(error)) return;
      endWith(
        session,
        error?.name === "NotAllowedError" || error?.name === "SecurityError"
          ? VOICE_MESSAGES.denied
          : error?.name === "NotFoundError" || error?.name === "OverconstrainedError"
            ? VOICE_MESSAGES.noMic
            : error?.name === "NotSupportedError"
              ? VOICE_MESSAGES.unsupported
              : voiceIsApiError(error)
                ? error.message
                : VOICE_MESSAGES.micFailed,
      );
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  window.addEventListener("pagehide", stop);

  voiceRegistry.sessions.add({
    activeCoach: () => current?.coach || null,
    stop,
    setMuted(muted) {
      // While a recording waits for its reply the track stays off either way.
      if (!current?.stream || !current.capturing) return;
      current.stream.getAudioTracks().forEach((track) => (track.enabled = !muted));
    },
  });
  return { start, stop, player: voicePlayer };
}

// window.davidVoice.setCoach(coachId): call whenever the coach changes or a new
// coach is created. It records the coach for the next web or native session and
// stops whatever is running for another coach, so nothing speaks in the old voice.
function setVoiceCoach(coachId) {
  const next = typeof coachId === "string" ? coachId.trim() : "";
  if (!next) return;
  const previous = voiceRegistry.coachId;
  voiceRegistry.coachId = next;
  const changed = previous !== null && previous !== next;
  for (const session of voiceRegistry.sessions) {
    const running = session.activeCoach();
    if (running && running !== next) session.stop();
    else if (changed && running) session.stop();
  }
  if (changed) {
    for (const player of voiceRegistry.players) player.stop();
    // The native session may have been started by an earlier page load.
    window.webkit?.messageHandlers?.liveVoice?.postMessage({ action: "stop" });
  }
}

// window.davidVoice.setMicMuted(muted): mute or unmute the microphone of a running
// session (and of the next one). The session stays connected; it just hears
// silence. Web: the audio track is disabled. Native: capture sends silence.
function setVoiceMicMuted(muted) {
  const next = Boolean(muted);
  voiceRegistry.muted = next;
  for (const session of voiceRegistry.sessions) session.setMuted?.(next);
  return next;
}

window.davidVoice = Object.freeze({
  setCoach: setVoiceCoach,
  setMicMuted: setVoiceMicMuted,
  get coachId() {
    return voiceRegistry.coachId;
  },
  get micMuted() {
    return voiceRegistry.muted;
  },
  // "live", "recorder" or "native" while a session runs, otherwise null.
  get mode() {
    return voiceRegistry.mode;
  },
  // Latency marks of recent turns (performance.now() ms): speechAt, lastWordAt,
  // endAt (end of turn decided), sentAt, replyAt, audioAt (first reply sound).
  get timings() {
    return voiceRegistry.timings.map((timing) => ({ ...timing }));
  },
});
