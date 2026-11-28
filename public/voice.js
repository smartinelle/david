// Gradium Web Audio TTS player + voice session manager (zero dependencies, iOS WebKit safe).
// Routes Gradium WAV audio through an AnalyserNode so the orb & corner Funko Pop react to real amplitude.

function createAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  return Ctx ? new Ctx() : null;
}

function createVoicePlayer({ onAmplitude, onSpeakingChange } = {}) {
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
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    stopMeter();
    setSpeaking(false);
  }

  function fallbackSpeechSynthesis(text, jobId, externalSignal) {
    return new Promise((resolve) => {
      if (
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        !text
      ) {
        resolve({ source: "none" });
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        let settled = false;
        let pulsePhase = 0;

        const finish = (source) => {
          if (settled) return;
          settled = true;
          if (externalSignal) {
            externalSignal.removeEventListener("abort", onAbort);
          }
          if (jobId === activeJobId) {
            stopMeter();
            setSpeaking(false);
          }
          resolve({ source });
        };

        const onAbort = () => {
          try {
            window.speechSynthesis.cancel();
          } catch {
            // Ignore
          }
          finish("aborted");
        };

        if (externalSignal) {
          if (externalSignal.aborted) {
            finish("aborted");
            return;
          }
          externalSignal.addEventListener("abort", onAbort, { once: true });
        }

        const tick = () => {
          if (settled || jobId !== activeJobId) return;
          pulsePhase += 0.16;
          emitAmp(0.22 + 0.18 * Math.abs(Math.sin(pulsePhase)));
          rafId = requestAnimationFrame(tick);
        };

        setSpeaking(true);
        tick();
        utter.onend = () => finish("fallback");
        utter.onerror = () => finish("fallback-error");
        window.speechSynthesis.speak(utter);
      } catch {
        stopMeter();
        setSpeaking(false);
        resolve({ source: "none" });
      }
    });
  }

  async function speak({ text, voiceId, style, coach, signal } = {}) {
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

    const audioCtx = ensureContext();

    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: cleanText,
          ...(voiceId ? { voiceId } : {}),
          ...(style ? { style } : {}),
          ...(coach ? { coach } : {}),
          format: "wav",
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`TTS HTTP ${response.status}`);
      }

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

      await new Promise((resolve) => {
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
        } catch {
          finish();
        }
      });

      return { source: "gradium" };
    } catch (error) {
      if (error?.name === "AbortError" || jobId !== activeJobId) {
        return { source: "aborted" };
      }
      // Silent fallback to browser speechSynthesis only if /api/tts fails
      return fallbackSpeechSynthesis(cleanText, jobId, signal);
    } finally {
      if (signal) signal.removeEventListener("abort", onExternalAbort);
      if (activeController === controller) activeController = null;
    }
  }

  return {
    unlock,
    speak,
    stop,
    isSpeaking: () => speaking,
  };
}

// Send PCM to Gradium with a single-use token, and wait for final words at each turn boundary.
async function streamingVoice(
  session,
  stream,
  onTurn,
  onState,
  player,
  onError,
) {
  const grant = await fetch("/api/voice-token", {
    method: "POST",
    signal: session.controller.signal,
  });
  if (!grant.ok) throw new Error("Could not connect to voice recognition.");
  const { token } = await grant.json();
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
      onError("Voice connection interrupted. Tap to reconnect.");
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
        const turn = await onTurn({ text }, session.controller.signal);
        if (session.controller.signal.aborted) return;
        const myGeneration = ++generation;
        mode = "listen";
        speaking = true;
        await player.speak({
          text: turn.reply,
          voiceId: turn.voiceId,
          style: turn.voiceStyle,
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

// Record one utterance at a time. Pause the microphone while the coach speaks via Gradium TTS.
function voiceSession({ onTurn, onState, onError, onAmplitude, player } = {}) {
  const voicePlayer = player || createVoicePlayer({ onAmplitude });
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
      if (window.davidGradiumReady && session.context.audioWorklet) {
        await streamingVoice(
          session,
          stream,
          onTurn,
          onState,
          voicePlayer,
          (msg) => {
            stop();
            onError?.(msg);
          },
        );
        return;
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
        stream.getAudioTracks().forEach((track) => (track.enabled = true));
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
            stop();
            onError?.("The microphone stopped. Tap the orb to reconnect.");
          }
        };

        recorder.onstop = async () => {
          if (current !== session) return;
          try {
            if (!lastSpeech) {
              listen();
              return;
            }
            stream.getAudioTracks().forEach((track) => (track.enabled = false));
            emitAmp(0);
            onState?.("reply");

            const blob = new Blob(chunks, { type: recorder.mimeType });
            const data = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onerror = reject;
              reader.onload = () => resolve(reader.result.split(",")[1]);
              reader.readAsDataURL(blob);
            });
            if (current !== session) return;

            const turnResult = await onTurn(
              { audio: { mimeType: blob.type.split(";")[0], data } },
              session.controller.signal,
            );
            if (current !== session) return;

            const speechPayload =
              typeof turnResult === "string"
                ? { text: turnResult }
                : {
                    text: turnResult?.reply || "",
                    voiceId: turnResult?.voiceId,
                    style: turnResult?.voiceStyle,
                    coach: turnResult?.coachName || turnResult?.coachId,
                  };

            if (speechPayload.text) {
              await voicePlayer.speak({
                ...speechPayload,
                signal: session.controller.signal,
              });
            }
            if (current === session) {
              listen();
            }
          } catch (error) {
            if (current === session) {
              stop();
              onError?.(error.message || "Voice connection interrupted.");
            }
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
          if (rms > 0.019) lastSpeech = now;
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
      if (current !== session) return;
      stop();
      onError?.(
        error.name === "NotAllowedError"
          ? "Allow microphone access to talk, or type a message."
          : "Could not open the microphone. Tap to try again.",
      );
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  window.addEventListener("pagehide", stop);

  return { start, stop, player: voicePlayer };
}
