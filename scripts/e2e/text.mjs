// Typed-turn check against a running server: sends each argument as a user turn (in ONE session),
// waits for Faheem's spoken answer, and prints transcripts + tool calls as JSON.
// usage: node scripts/e2e/text.mjs "turn 1" "turn 2" ...
import WebSocket from 'ws';
const turns = process.argv.slice(2);
const ws = new WebSocket('ws://127.0.0.1:4700/live', { headers: { origin: 'http://127.0.0.1:4700' } });
const log = { opening: [], turns: [], tools: [], ui: [], errors: [] };
const silence = setInterval(() => ws.readyState === 1 && ws.send(Buffer.alloc(1280)), 40);
let audioSince = 0, resolveTurn = null, cur = null, lastActivity = Date.now(), lastState = '';
ws.on('message', (d, bin) => {
  lastActivity = Date.now();
  if (bin) { audioSince += d.length; return; }
  const m = JSON.parse(String(d));
  if (m.type === 'tool') log.tools.push({ name: m.name, args: m.args });
  if (m.type === 'ui') log.ui.push({ event: m.event, data: m.data });
  if (m.type === 'error') log.errors.push(m.message);
  if (m.type === 'transcript' && m.who === 'faheem' && m.final && !cur) log.opening.push(m.text);
  if (m.type === 'transcript' && m.who === 'faheem' && m.final && cur) { cur.faheem.push(m.text); (cur.audioSec ??= []).push(+(audioSince / 48000).toFixed(1)); audioSince = 0; }
  if (m.type === 'state') lastState = m.state;
});
ws.on('open', async () => {
  ws.send(JSON.stringify({ type: 'start' }));
  // give Faheem time to open on his own (first session of the day), then wait for quiet
  await new Promise(r => setTimeout(r, 2500));
  for (let i = 0; i < 100 && (Date.now() - lastActivity < 3000 || lastState === 'speaking' || lastState === 'thinking'); i++) await new Promise(r => setTimeout(r, 300));
  for (const t of turns) {
    cur = { user: t, faheem: [] }; log.turns.push(cur);
    // a turn is over when Faheem has spoken, is listening, and nothing arrived for 3 s
    const done = new Promise(r => { const t0 = Date.now(); const iv = setInterval(() => {
      if ((cur.faheem.length && lastState === 'listening' && Date.now() - lastActivity > 3000) || Date.now() - t0 > 45000) { clearInterval(iv); r(); }
    }, 200); });
    ws.send(JSON.stringify({ type: 'text', text: t }));
    await done;
  }
  clearInterval(silence); ws.close();
  console.log(JSON.stringify(log, null, 1));
  process.exit(log.errors.length ? 1 : 0);
});
