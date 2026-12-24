// Browser side of the voice link: mic -> 16 kHz PCM16 -> server; server 24 kHz PCM16 -> speaker.

export type Level = { mic: number; voice: number; playing: boolean };

export class AudioEngine {
  ctx?: AudioContext;
  private mic?: AudioWorkletNode;
  private player?: AudioWorkletNode;
  private stream?: MediaStream;
  level: Level = { mic: 0, voice: 0, playing: false };
  onChunk: (pcm: ArrayBuffer) => void = () => {};
  muted = false;
  private stopped = false;

  /** false: stop() was called while the mic was still opening, and everything is released. */
  async start(): Promise<boolean> {
    const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule('/mic-worklet.js');
    if (this.stopped) return false;
    await ctx.audioWorklet.addModule('/player-worklet.js');
    if (this.stopped) return false; // do not even ask for the mic
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (this.stopped) { this.stop(); return false; }
    const src = ctx.createMediaStreamSource(this.stream);
    this.mic = new AudioWorkletNode(ctx, 'faheem-mic');
    this.mic.port.onmessage = (e) => {
      if (this.stopped) return;
      this.level.mic = this.muted ? 0 : e.data.level;
      // keep streaming silence while muted: the Live session expects a continuous stream
      this.onChunk(this.muted ? new ArrayBuffer(e.data.pcm.byteLength) : e.data.pcm);
    };
    src.connect(this.mic);
    const sink = ctx.createGain(); sink.gain.value = 0; this.mic.connect(sink); sink.connect(ctx.destination);
    this.player = new AudioWorkletNode(ctx, 'faheem-player', { outputChannelCount: [1] });
    this.player.port.onmessage = (e) => { this.level.voice = e.data.level; this.level.playing = e.data.playing; };
    this.player.connect(ctx.destination);
    return true;
  }

  play(pcm24k: ArrayBuffer) { this.player?.port.postMessage(pcm24k, [pcm24k]); }
  flush() { this.player?.port.postMessage('flush'); }

  stop() {
    this.stopped = true;
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = undefined;
    this.ctx?.close();
    this.ctx = undefined; this.mic = undefined; this.player = undefined;
    this.level = { mic: 0, voice: 0, playing: false };
  }
}
