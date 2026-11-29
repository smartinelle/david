// Microphone tap for live recognition. Runs at whatever rate the AudioContext
// runs (44.1 kHz or 48 kHz on phones, sometimes 16 kHz on headsets) and posts
// 80 ms frames of 16-bit mono PCM at the recognizer's rate (24 kHz), plus the
// frame's level for the voice meter.
class VoicePCM extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const target = Number(options?.processorOptions?.targetRate) || 24000;
    // Input samples consumed per output sample (sampleRate is the worklet global).
    this.step = sampleRate / target;
    this.frameLength = Math.round(target * 0.08);
    this.frame = new Int16Array(this.frameLength);
    this.used = 0;
    this.sumSq = 0;
    // Read position, in input samples, relative to the start of the next block.
    // -1 means "between the last sample of the previous block and the first of this one".
    this.position = -1;
    this.previous = 0;
    // One-pole low-pass before decimating so 48 kHz input does not alias into 24 kHz.
    this.alpha = this.step > 1 ? 1 - Math.exp((-2 * Math.PI * (target * 0.45)) / sampleRate) : 1;
    this.filtered = 0;
    this.scratch = new Float32Array(128);
  }

  push(value) {
    const v = value > 1 ? 1 : value < -1 ? -1 : value;
    this.frame[this.used++] = v < 0 ? v * 32768 : v * 32767;
    this.sumSq += v * v;
    if (this.used === this.frameLength) {
      const level = Math.sqrt(this.sumSq / this.frameLength);
      this.port.postMessage({ pcm: this.frame, level }, [this.frame.buffer]);
      this.frame = new Int16Array(this.frameLength);
      this.used = 0;
      this.sumSq = 0;
    }
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input || !input.length) return true;
    const n = input.length;
    if (this.step === 1) {
      for (let i = 0; i < n; i++) this.push(input[i]);
      return true;
    }
    if (this.scratch.length < n) this.scratch = new Float32Array(n);
    const x = this.scratch;
    let y = this.filtered;
    for (let i = 0; i < n; i++) {
      y += this.alpha * (input[i] - y);
      x[i] = y;
    }
    this.filtered = y;
    // Linear interpolation over [previous, x[0], ..., x[n-1]].
    let t = this.position;
    while (t < n - 1) {
      const i = Math.floor(t);
      const f = t - i;
      const a = i < 0 ? this.previous : x[i];
      const b = x[i + 1];
      this.push(a + (b - a) * f);
      t += this.step;
    }
    this.position = t - n;
    this.previous = x[n - 1];
    return true;
  }
}
registerProcessor("voice-pcm", VoicePCM);
