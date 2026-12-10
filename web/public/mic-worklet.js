// Captures mic audio, downsamples to 16 kHz mono PCM16 and posts ~40 ms chunks. Also reports input level.
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.ratio = sampleRate / 16000; this.acc = 0; this.buf = new Int16Array(640); this.n = 0; this.lvl = 0; }
  process(inputs) {
    const ch = inputs[0][0];
    if (!ch) return true;
    let peak = 0;
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i]; if (Math.abs(v) > peak) peak = Math.abs(v);
      this.acc += 1;
      if (this.acc >= this.ratio) {
        this.acc -= this.ratio;
        this.buf[this.n++] = Math.max(-1, Math.min(1, v)) * 0x7fff;
        if (this.n === this.buf.length) { this.port.postMessage({ pcm: this.buf.buffer, level: this.lvl }, [this.buf.buffer]); this.buf = new Int16Array(640); this.n = 0; }
      }
    }
    this.lvl = Math.max(peak, this.lvl * 0.9);
    return true;
  }
}
registerProcessor('faheem-mic', Mic);
