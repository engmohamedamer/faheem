// End-to-end voice check against a running server: streams recorded 16 kHz speech as the "mic",
// interrupts Faheem mid-answer, and reports transcripts, first-audio latency and the interruption.
// usage: node scripts/e2e/voice.mjs <first.pcm16k> [<interrupt.pcm16k>] [out.json]
import { readFileSync, writeFileSync } from 'node:fs';
import WebSocket from 'ws';

const [first, second, out] = process.argv.slice(2);
const ws = new WebSocket('ws://127.0.0.1:4700/live', { headers: { origin: 'http://127.0.0.1:4700' } });
const log = { transcripts: [], events: [], audioBytes: 0, firstAudioMs: null, interrupted: false, afterInterruptAudio: 0, voice: null };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let t0 = 0, speaking = false, phase = 1;
const CH = 1280; // 40 ms
let stream = Buffer.alloc(0);
const pump = setInterval(() => {
  if (ws.readyState !== 1 || !t0) return;
  const take = stream.subarray(0, CH); stream = stream.subarray(take.length);
  ws.send(take.length === CH ? take : Buffer.alloc(CH));
}, 40);

ws.on('message', (d, bin) => {
  const now = Date.now() - t0;
  if (bin) {
    log.audioBytes += d.length;
    if (phase === 2) log.afterInterruptAudio += d.length;
    if (log.firstAudioMs === null) log.firstAudioMs = now - log.userEnd;
    return;
  }
  const m = JSON.parse(String(d));
  if (m.type === 'transcript' && m.final) log.transcripts.push({ at: now, who: m.who, text: m.text });
  else if (m.type === 'state') { log.events.push({ at: now, state: m.state }); if (m.voice) log.voice = m.voice; speaking = m.state === 'speaking'; }
  else if (m.type === 'interrupted') { log.interrupted = true; log.events.push({ at: now, interrupted: true }); }
  else if (m.type === 'error') log.events.push({ at: now, error: m.message });
});

ws.on('open', async () => {
  ws.send(JSON.stringify({ type: 'start' }));
  await new Promise(r => { const h = (d, bin) => { if (!bin && JSON.parse(String(d)).state === 'listening') { ws.off('message', h); r(); } }; ws.on('message', h); });
  t0 = Date.now();
  await sleep(500);
  const a = readFileSync(first); stream = Buffer.concat([stream, a]);
  log.userEnd = 500 + Math.round(a.length / 32);
  if (second) {
    // wait until Faheem has been talking ~1.5 s, then talk over him
    for (let i = 0; i < 300 && !(speaking && log.audioBytes > 48000 * 1.5); i++) await sleep(50);
    phase = 2; stream = Buffer.concat([stream, readFileSync(second)]);
    log.interruptAt = Date.now() - t0;
  }
  await sleep(14000);
  clearInterval(pump); ws.close();
  console.log(JSON.stringify(log, null, 1));
  if (out) writeFileSync(out, JSON.stringify(log, null, 1));
  const ok = log.audioBytes > 0 && log.transcripts.some(t => t.who === 'faheem') && (!second || log.interrupted);
  process.exit(ok ? 0 : 1);
});
