class VoicePCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Int16Array(1920);
    this.used = 0;
  }
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (samples)
      for (const v of samples) {
        this.buffer[this.used++] = Math.max(-32768, Math.min(32767, v * 32768));
        if (this.used === this.buffer.length) {
          this.port.postMessage(this.buffer);
          this.used = 0;
        }
      }
    return true;
  }
}
registerProcessor("voice-pcm", VoicePCM);
