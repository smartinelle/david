// Record one utterance at a time. Pause the microphone while the coach speaks.
function voiceSession({ onTurn, onState, onError }) {
  let current = null;
  function stop() {
    const session = current;
    if (!session) return;
    current = null;
    session.controller.abort();
    clearInterval(session.timer);
    if (session.recorder?.state === "recording") session.recorder.stop();
    session.stream?.getTracks().forEach((track) => track.stop());
    session.context.close().catch(() => {});
    speechSynthesis.cancel();
    onState("off");
  }
  async function start() {
    if (current) return;
    if (
      !navigator.mediaDevices?.getUserMedia ||
      !window.MediaRecorder ||
      !window.AudioContext
    ) {
      onError("Use the David iPhone app or a browser with microphone support.");
      return;
    }
    const session = {
      controller: new AbortController(),
      context: new AudioContext(),
    };
    current = session;
    onState("connecting");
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
            onError("The microphone stopped. Tap the orb to reconnect.");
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
            onState("reply");
            const blob = new Blob(chunks, { type: recorder.mimeType });
            const data = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onerror = reject;
              reader.onload = () => resolve(reader.result.split(",")[1]);
              reader.readAsDataURL(blob);
            });
            if (current !== session) return;
            const reply = await onTurn(
              { audio: { mimeType: blob.type.split(";")[0], data } },
              session.controller.signal,
            );
            if (current !== session) return;
            const speech = new SpeechSynthesisUtterance(reply);
            speech.onend = listen;
            speech.onerror = () => {
              if (current === session) {
                stop();
                onError("Audio output was interrupted. Tap the orb to resume.");
              }
            };
            speechSynthesis.speak(speech);
          } catch (error) {
            if (current === session) {
              stop();
              onError(error.message || "Voice connection interrupted.");
            }
          }
        };
        recorder.start();
        onState("listen");
        session.timer = setInterval(() => {
          analyser.getFloatTimeDomainData(waveform);
          const rms = Math.sqrt(
            waveform.reduce((sum, x) => sum + x * x, 0) / waveform.length,
          );
          const now = performance.now();
          if (rms > 0.019) lastSpeech = now;
          if (
            (lastSpeech && now - lastSpeech > 850) ||
            now - startTime > 18000
          ) {
            clearInterval(session.timer);
            if (recorder.state === "recording") recorder.stop();
          }
        }, 80);
      };
      listen();
    } catch (error) {
      if (current !== session) return;
      stop();
      onError(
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
  return { start, stop };
}
