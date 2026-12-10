// Plays 24 kHz PCM16 chunks queued from the server; 'flush' drops everything at once (barge-in).
class Player extends AudioWorkletProcessor {
  constructor() {
    super(); this.q = []; this.cur = null; this.pos = 0; this.step = 24000 / sampleRate; this.frac = 0; this.lvl = 0; this.was = false;
    this.port.onmessage = (e) => { if (e.data === 'flush') { this.q = []; this.cur = null; this.pos = 0; } else this.q.push(new Int16Array(e.data)); };
  }
  process(_i, outputs) {
    const out = outputs[0][0]; let peak = 0;
    for (let i = 0; i < out.length; i++) {
      if (!this.cur || this.pos >= this.cur.length) { this.cur = this.q.shift() ?? null; this.pos = 0; this.frac = 0; }
      if (!this.cur) { out[i] = 0; continue; }
      const v = this.cur[this.pos] / 0x8000; out[i] = v; if (Math.abs(v) > peak) peak = Math.abs(v);
      this.frac += this.step; while (this.frac >= 1) { this.frac -= 1; this.pos++; }
    }
    this.lvl = Math.max(peak, this.lvl * 0.88);
    const playing = Boolean(this.cur) || this.q.length > 0;
    this.port.postMessage({ level: this.lvl, playing });
    return true;
  }
}
registerProcessor('faheem-player', Player);
