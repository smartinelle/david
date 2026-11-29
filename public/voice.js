// Coach voice playback and live voice sessions (zero dependencies, iOS WebKit safe).
// Audio is routed through an AnalyserNode so the orb and the coach figure react to real amplitude.
// Every request goes through window.davidApi.request (public/api.js).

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

// Shared by window.davidVoice: the coach for the next session, whether the
// runner muted the microphone, and everything that is running and has to stop
// when the coach changes.
const voiceRegistry = {
  coachId: null,
  muted: false,
  sessions: new Set(),
  players: new Set(),
};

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
  return Ctx ? new Ctx() : null;
}

function createVoicePlayer({ onAmplitude, onSpeakingChange, onError } = {}) {
  let ctx = null;
  let activeSource = null;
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

  function ensureContext() {
    if (!ctx || ctx.state === "closed") {
      ctx = createAudioContext();
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function stop() {
    activeJobId += 1;
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
    if (activeSource) {
      try {
        activeSource.onended = null;
        activeSource.stop();
        activeSource.disconnect();
      } catch {
        // Ignore already-stopped AudioBufferSourceNode
      }
      activeSource = null;
    }
    stopMeter();
    setSpeaking(false);
  }

  // `coach` is always the coach id (never the display name).
  async function speak({ text, voiceId, style, coach, signal, previewAsset } = {}) {
    const cleanText = String(text || "").trim();
    if (!cleanText) return { source: "none" };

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
      const audioCtx = ensureContext();
      const response = previewAsset
        ? await voiceApiRequest(previewAsset, { signal: controller.signal, raw: true })
        : await voiceApiRequest("/api/tts", {
            json: {
              text: cleanText,
              ...(voiceId ? { voiceId } : {}),
              ...(style ? { style } : {}),
              ...(coach ? { coach } : {}),
              format: "wav",
            },
            signal: controller.signal,
            raw: true,
          });

      const arrayBuffer = await response.arrayBuffer();
      if (jobId !== activeJobId || controller.signal.aborted) {
        return { source: "aborted" };
      }

      if (!audioCtx) {
        throw new Error("AudioContext unavailable");
      }
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => {});
      }

      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
      if (jobId !== activeJobId || controller.signal.aborted) {
        return { source: "aborted" };
      }

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.72;

      const sourceNode = audioCtx.createBufferSource();
      sourceNode.buffer = audioBuffer;
      sourceNode.connect(analyser);
      analyser.connect(audioCtx.destination);
      activeSource = sourceNode;

      const samples = new Float32Array(analyser.fftSize);
      setSpeaking(true);

      const updateAmplitude = () => {
        if (jobId !== activeJobId || activeSource !== sourceNode) return;
        analyser.getFloatTimeDomainData(samples);
        let sumSq = 0;
        for (let i = 0; i < samples.length; i++) {
          sumSq += samples[i] * samples[i];
        }
        const rms = Math.sqrt(sumSq / samples.length);
        const normalized = Math.min(1, rms * 5.2);
        smoothLevel = smoothLevel * 0.55 + normalized * 0.45;
        emitAmp(smoothLevel);
        rafId = requestAnimationFrame(updateAmplitude);
      };

      await new Promise((resolve, reject) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          if (activeSource === sourceNode) activeSource = null;
          if (jobId === activeJobId) {
            stopMeter();
            setSpeaking(false);
          }
          resolve();
        };
        sourceNode.onended = finish;
        controller.signal.addEventListener("abort", finish, { once: true });
        try {
          sourceNode.start(0);
          updateAmplitude();
        } catch (error) {
          reject(error);
          finish();
        }
      });

      return { source: "voice" };
    } catch (error) {
      if (voiceIsAbort(error) || jobId !== activeJobId) {
        return { source: "aborted" };
      }
      onError?.(voiceIsApiError(error) ? error.message : "Couldn’t play the reply.");
      return { source: "unavailable" };
    } finally {
      if (signal) signal.removeEventListener("abort", onExternalAbort);
      if (activeController === controller) activeController = null;
    }
  }

  const player = {
    unlock,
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

// Send PCM to the recognizer with a single-use token, and wait for final words at each turn boundary.
// `fatal` ends the session with a message; `notice` shows a message and keeps listening.
async function streamingVoice(session, stream, { onTurn, onState, player, fatal, notice, onUserSpeech, options }) {
  const { token } = await voiceApiRequest("/api/voice-token", {
    method: "POST",
    signal: session.controller.signal,
  });
  if (!token) throw new Error("Live voice couldn't connect. Tap the mic to try again.");
  await session.context.audioWorklet.addModule("/voice-pcm.js");
  if (session.controller.signal.aborted) return;
  const url = new URL("wss://api.gradium.ai/api/speech/asr");
  url.searchParams.set("token", token);
  const ws = new WebSocket(url);
  const source = session.context.createMediaStreamSource(stream);
  const tap = new AudioWorkletNode(session.context, "voice-pcm");
  let mode = "setup",
    words = [],
    speaking = false,
    generation = 0,
    flushId = 0;
  const close = () => {
    mode = "off";
    generation++;
    ws.close();
    source.disconnect();
    tap.disconnect();
  };
  session.controller.signal.addEventListener("abort", close, { once: true });
  const fail = () => {
    if (!session.controller.signal.aborted)
      fatal("Voice connection interrupted. Tap the mic to reconnect.");
  };
  const timeout = setTimeout(fail, 12000);
  session.controller.signal.addEventListener(
    "abort",
    () => clearTimeout(timeout),
    { once: true },
  );
  ws.onclose = fail;
  ws.onerror = fail;
  ws.onopen = () =>
    ws.send(
      JSON.stringify({
        type: "setup",
        model_name: "default",
        input_format: "pcm",
        json_config: { language: "any" },
      }),
    );
  tap.port.onmessage = ({ data }) => {
    if (mode !== "listen" || ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 1024 * 1024) {
      fail();
      return;
    }
    ws.send(
      JSON.stringify({
        type: "audio",
        audio: btoa(String.fromCharCode(...new Uint8Array(data.buffer))),
      }),
    );
  };
  ws.onmessage = async ({ data }) => {
    try {
      const msg = JSON.parse(data);
      if (msg.type === "ready") {
        clearTimeout(timeout);
        source.connect(tap);
        tap.connect(session.context.destination);
        mode = "listen";
        onState("listen");
      }
      if (msg.type === "error") throw new Error("Recognition unavailable.");
      if (
        msg.type === "text" &&
        ["listen", "flush"].includes(mode) &&
        msg.text.trim()
      ) {
        words.push(msg.text.trim());
        if (speaking) {
          generation++;
          player.stop();
          speaking = false;
          onState("listen");
        }
        if (words.length === 1) onUserSpeech?.();
      }
      if (
        mode === "listen" &&
        words.length &&
        msg.type === "step" &&
        msg.vad?.[2]?.inactivity_prob > 0.65
      ) {
        mode = "flush";
        ws.send(JSON.stringify({ type: "flush", flush_id: ++flushId }));
      }
      if (
        mode === "flush" &&
        msg.type === "flushed" &&
        msg.flush_id === flushId
      ) {
        const text = words.join(" ");
        words = [];
        mode = "reply";
        onState("reply");
        const context = voiceTurnContext(options, session.coach);
        let turn;
        try {
          turn = await onTurn({ text }, session.controller.signal);
        } catch (error) {
          if (session.controller.signal.aborted || voiceIsAbort(error)) return;
          if (voiceIsSignedOut(error)) return fatal(error.message);
          notice(error?.message || voiceFallbackMessage());
          mode = "listen";
          onState("listen");
          return;
        }
        if (session.controller.signal.aborted) return;
        mode = "listen";
        if (!turn?.reply || voiceTurnIsStale(context, options)) {
          onState("listen");
          return;
        }
        const myGeneration = ++generation;
        speaking = true;
        await player.speak({
          text: turn.reply,
          voiceId: turn.voiceId,
          style: turn.voiceStyle,
          coach: turn.coachId || session.coach || undefined,
          signal: session.controller.signal,
        });
        if (!session.controller.signal.aborted && generation === myGeneration) {
          speaking = false;
          onState("listen");
        }
      }
    } catch {
      fail();
    }
  };
}

// The native app owns the microphone and recognizer across screen lock.
function nativeVoiceSession(bridge, options) {
  const { onState, onError, sport, chatStartedAt, onSavedTurn, onUserSpeech } = options;
  let activeCoach = null;
  window.addEventListener("david-voice", ({ detail }) => {
    // activeCoach stays set after the native side reports "off": stopping an idle
    // native session is harmless, missing a restart that is still connecting is not.
    if (detail.type === "state") onState(detail.state);
    if (detail.type === "speech") {
      onUserSpeech?.();
      // Keep the native session on the current chat and sport.
      bridge.postMessage({ action: "context", sport: sport(), chatStartedAt: chatStartedAt() });
    }
    if (detail.type === "error") onError(detail.message);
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
      activeCoach = coach;
      onState("connecting");
      bridge.postMessage({ action: "start", coach, sport: sport(), chatStartedAt: chatStartedAt(), muted: voiceRegistry.muted });
      // Older app builds ignore `muted` on start; the separate message covers them.
      if (voiceRegistry.muted) bridge.postMessage({ action: "mute", muted: true });
    },
    stop() {
      activeCoach = null;
      bridge.postMessage({ action: "stop" });
    },
    setMuted(muted) {
      bridge.postMessage({ action: "mute", muted });
    },
  };
  voiceRegistry.sessions.add(session);
  return { start: session.start, stop: session.stop };
}

// Record one utterance at a time. Pause the microphone while the coach speaks.
function voiceSession(options = {}) {
  const { onTurn, onState, onError, onAmplitude, onUserSpeech, player } = options;
  const voicePlayer = player || createVoicePlayer({ onAmplitude, onError });
  let current = null;

  function emitAmp(level) {
    if (typeof onAmplitude === "function") onAmplitude(level);
  }

  function stop() {
    const session = current;
    if (!session) return;
    current = null;
    session.controller.abort();
    clearInterval(session.timer);
    if (session.recorder?.state === "recording") {
      try {
        session.recorder.stop();
      } catch {
        // Ignore
      }
    }
    session.stream?.getTracks().forEach((track) => track.stop());
    session.context?.close().catch(() => {});
    voicePlayer.stop();
    emitAmp(0);
    onState?.("off");
  }

  const endWith = (message) => {
    stop();
    onError?.(message);
  };

  async function start() {
    if (current) return;
    voicePlayer.unlock();

    if (
      !navigator.mediaDevices?.getUserMedia ||
      !window.MediaRecorder ||
      !(window.AudioContext || window.webkitAudioContext)
    ) {
      onError?.(
        "Use the David iPhone app or a browser with microphone support.",
      );
      return;
    }

    const session = {
      coach: voiceCoachId(options),
      controller: new AbortController(),
      context: new (window.AudioContext || window.webkitAudioContext)({
        sampleRate: 24000,
      }),
    };
    current = session;
    onState?.("connecting");

    try {
      await session.context.resume();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      session.stream = stream;
      // A muted (disabled) track delivers silence: the streaming recognizer keeps
      // its connection and hears nothing, the recorder hears no speech.
      session.capturing = true;
      stream.getAudioTracks().forEach((track) => (track.enabled = !voiceRegistry.muted));
      if (window.davidGradiumReady && session.context.audioWorklet) {
        try {
          await streamingVoice(session, stream, {
            onTurn,
            onState,
            player: voicePlayer,
            fatal: (msg) => { if (current === session) endWith(msg); },
            notice: (msg) => onError?.(msg),
            onUserSpeech,
            options,
          });
          return;
        } catch (error) {
          if (current !== session || voiceIsAbort(error)) return;
          // Live recognition is down on the server side: record whole utterances instead.
          if (!(voiceIsApiError(error) && error.status >= 500)) throw error;
        }
      }
      const analyser = session.context.createAnalyser();
      analyser.fftSize = 1024;
      session.context.createMediaStreamSource(stream).connect(analyser);
      const waveform = new Float32Array(analyser.fftSize);
      const mimeType = [
        "audio/mp4",
        "audio/webm;codecs=opus",
        "audio/webm",
      ].find((type) => MediaRecorder.isTypeSupported(type));

      const listen = () => {
        if (current !== session) return;
        session.capturing = true;
        stream.getAudioTracks().forEach((track) => (track.enabled = !voiceRegistry.muted));
        const recorder = new MediaRecorder(
          stream,
          mimeType ? { mimeType } : undefined,
        );
        session.recorder = recorder;
        const chunks = [];
        const startTime = performance.now();
        let lastSpeech = 0;

        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };

        recorder.onerror = () => {
          if (current === session) {
            endWith("The microphone stopped. Tap the mic to reconnect.");
          }
        };

        recorder.onstop = async () => {
          if (current !== session) return;
          if (!lastSpeech) {
            listen();
            return;
          }
          session.capturing = false;
          stream.getAudioTracks().forEach((track) => (track.enabled = false));
          emitAmp(0);
          onState?.("reply");

          let data;
          try {
            const blob = new Blob(chunks, { type: recorder.mimeType });
            data = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onerror = reject;
              reader.onload = () => resolve(reader.result.split(",")[1]);
              reader.readAsDataURL(blob);
            });
            data = { mimeType: blob.type.split(";")[0], data };
          } catch {
            if (current === session) endWith("The microphone stopped. Tap the mic to reconnect.");
            return;
          }
          if (current !== session) return;

          const context = voiceTurnContext(options, session.coach);
          let turnResult;
          try {
            turnResult = await onTurn({ audio: data }, session.controller.signal);
          } catch (error) {
            if (current !== session || voiceIsAbort(error)) return;
            if (voiceIsSignedOut(error)) return endWith(error.message);
            onError?.(error?.message || voiceFallbackMessage());
            listen();
            return;
          }
          if (current !== session) return;

          const speechPayload =
            typeof turnResult === "string"
              ? { text: turnResult }
              : {
                  text: turnResult?.reply || "",
                  voiceId: turnResult?.voiceId,
                  style: turnResult?.voiceStyle,
                  coach: turnResult?.coachId || session.coach || undefined,
                };

          if (speechPayload.text && !voiceTurnIsStale(context, options)) {
            await voicePlayer.speak({
              ...speechPayload,
              signal: session.controller.signal,
            });
          }
          if (current === session) {
            listen();
          }
        };

        recorder.start();
        onState?.("listen");
        session.timer = setInterval(() => {
          if (current !== session) return;
          analyser.getFloatTimeDomainData(waveform);
          let sumSq = 0;
          for (let i = 0; i < waveform.length; i++) {
            sumSq += waveform[i] * waveform[i];
          }
          const rms = Math.sqrt(sumSq / waveform.length);
          emitAmp(Math.min(1, rms * 6.5));
          const now = performance.now();
          if (rms > 0.019) {
            if (!lastSpeech) onUserSpeech?.();
            lastSpeech = now;
          }
          if (
            (lastSpeech && now - lastSpeech > 850) ||
            now - startTime > 18000
          ) {
            clearInterval(session.timer);
            if (recorder.state === "recording") recorder.stop();
          }
        }, 70);
      };

      listen();
    } catch (error) {
      if (current !== session || voiceIsAbort(error)) return;
      endWith(
        error?.name === "NotAllowedError"
          ? "Allow microphone access to talk, or type a message."
          : voiceIsApiError(error)
            ? error.message
            : "Could not open the microphone. Tap the mic to try again.",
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
      // While the recorder waits for a reply its track stays off either way.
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
});
