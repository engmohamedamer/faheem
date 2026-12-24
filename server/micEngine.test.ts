import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioEngine } from '../web/src/audio/engine.ts';

// The page's mic engine with a stubbed browser: what matters is when the mic is released and what is sent.
function stubBrowser() {
  const tracks: { live: boolean; stop: () => void }[] = [];
  let allow!: () => void; const asked = new Promise<void>(r => { allow = r; });
  const nodes: any[] = [];
  const node = () => { const n = { port: { onmessage: null as any, postMessage() {} }, connect() {}, gain: { value: 1 } }; nodes.push(n); return n; };
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.assign(globalThis, {
    AudioContext: class { audioWorklet = { addModule: async () => {} }; destination = {}; createMediaStreamSource = node; createGain = node; close = async () => {}; },
    AudioWorkletNode: class { constructor() { return node(); } },
  });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => {
    await asked; const t = { live: true, stop() { t.live = false; } }; tracks.push(t); return { getTracks: () => [t] };
  } } } });
  return { tracks, allow, mic: () => nodes[1], restore: () => { if (saved) Object.defineProperty(globalThis, 'navigator', saved); } };
}

test('stopping while the browser is still asking for permission releases the mic once it is granted', async () => {
  const b = stubBrowser();
  try {
    const e = new AudioEngine();
    const starting = e.start();
    await new Promise(r => setTimeout(r, 5)); // now waiting for the permission answer
    e.stop();
    b.allow();
    assert.equal(await starting, false);
    assert.deepEqual(b.tracks.map(t => t.live), [false], 'the granted mic is released');
    const early = new AudioEngine(); const p = early.start(); early.stop();
    assert.equal(await p, false);
    assert.equal(b.tracks.length, 1, 'stopped before the question: the mic is never opened');
  } finally { b.restore(); }
});

test('while muted only silence is sent and the drawn voice does not move', async () => {
  const b = stubBrowser(); b.allow();
  try {
    const e = new AudioEngine(); const sent: ArrayBuffer[] = []; e.onChunk = p => sent.push(p);
    assert.equal(await e.start(), true);
    const speak = () => b.mic().port.onmessage({ data: { level: 0.8, pcm: new Int16Array([5, 6]).buffer } });
    speak(); assert.equal(e.level.mic, 0.8);
    e.muted = true; speak();
    assert.deepEqual([...new Int16Array(sent[1])], [0, 0]);
    assert.equal(e.level.mic, 0);
    e.stop(); speak();
    assert.equal(sent.length, 2, 'nothing is sent after stop');
    assert.ok(!b.tracks[0].live);
  } finally { b.restore(); }
});
