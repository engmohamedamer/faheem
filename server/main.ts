import http from 'node:http';
import net from 'node:net';
// api.telegram.org's IPv6 is unreachable on some networks and IPv4 needs >250 ms (Node's default per-address window)
net.setDefaultAutoSelectFamilyAttemptTimeout(2000);
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { config, VOICES } from './config.ts';
import { openDb } from './db.ts';
import { Approvals } from './approvals.ts';
import { Registry } from './tools/registry.ts';
import { coreTools } from './tools/core.ts';
import { systemPrompt } from './live/persona.ts';
import { LiveBridge } from './live/session.ts';
import { extensions } from './extensions.ts';
import { effectiveUserName } from './personaSettings.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = openDb();
const clients = new Set<WebSocket>();
const bridges = new Set<LiveBridge>();
const broadcast = (obj: unknown) => { const s = JSON.stringify(obj); for (const c of clients) if (c.readyState === 1) c.send(s); };

const approvals = new Approvals(db, (a) => {
  broadcast({ type: 'ui', event: 'action', data: { id: a.id, kind: a.kind, summary: a.summary, payload: a.payload, status: a.status, decided_by: a.decided_by, result: a.result } });
  // a decision made on the screen: let Faheem know so he can confirm it out loud
  if (a.decided_by === 'ui' && a.status !== 'running') {
    const what = a.status === 'executed' ? `المستخدم وافق من الشاشة، واتنفذ: ${JSON.parse(a.result ?? '{}').summary ?? a.summary}` : a.status === 'rejected' ? `المستخدم رفض من الشاشة: ${a.summary}. متنفذوش.` : `التنفيذ فشل: ${a.summary} (${a.result})`;
    for (const b of bridges) b.notify(what);
  }
});
const registry = new Registry().add(...coreTools(approvals));
const ext = await extensions({ db, approvals, registry, broadcast });

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };

async function body(req: http.IncomingMessage) {
  let s = ''; for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}
const json = (res: http.ServerResponse, code: number, obj: unknown) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/status') return json(res, 200, { voice: ext.persona().voice, voices: VOICES, model: config.liveModel, user: effectiveUserName(ext.persona()), keyLoaded: Boolean(config.geminiKey), services: await ext.services(), pending: approvals.pending() });
    if (url.pathname.startsWith('/api/actions/') && req.method === 'POST') {
      const [, , , id, verb] = url.pathname.split('/');
      if (verb === 'approve') return json(res, 200, await approvals.approveByUi(id));
      if (verb === 'reject') return json(res, 200, { ok: approvals.reject(id) });
    }
    if (await ext.http(req, res, url, body, json)) return;
    // production: serve the built web app
    const dist = path.join(root, 'dist');
    let file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!file.startsWith(dist) || !existsSync(file)) file = path.join(dist, 'index.html');
    if (existsSync(file)) { res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' }); return res.end(readFileSync(file)); }
    res.writeHead(404); res.end('run npm run build, or use npm run dev');
  } catch (e: any) { json(res, 500, { error: String(e?.message ?? e) }); }
});

const wss = new WebSocketServer({ server, path: '/live' });
wss.on('connection', (ws, req) => {
  // local only: refuse connections whose Origin is not this machine
  const origin = req.headers.origin ?? '';
  if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) { ws.close(1008, 'origin'); return; }
  clients.add(ws);
  let bridge: LiveBridge | undefined;
  ws.on('message', async (data, isBinary) => {
    if (isBinary) { bridge?.audio(data as Buffer); return; }
    const m = JSON.parse(String(data));
    if (m.type === 'start') {
      if (bridge) { bridges.delete(bridge); bridge.close(); }
      // the voice and the persona come from «استوديو الشخصية» (saved on the server), read fresh for every session
      const persona = ext.persona();
      bridge = new LiveBridge(ws, { registry, approvals, prompt: () => systemPrompt({ memory: ext.memoryText(), connected: ext.connected(), persona: ext.persona() }) }, { voice: persona.voice });
      bridges.add(bridge);
      try { await bridge.start(); const g = ext.greeting(); if (g) setTimeout(() => bridge?.notify(g), 400); } catch (e: any) { ws.send(JSON.stringify({ type: 'error', message: String(e?.message ?? e), ended: true })); }
    } else if (m.type === 'stop') { if (bridge) bridges.delete(bridge); bridge?.close(); bridge = undefined; ws.send(JSON.stringify({ type: 'state', state: 'idle' })); }
    else if (m.type === 'text' && m.text) bridge?.text(String(m.text));
  });
  ws.on('close', () => { if (bridge) bridges.delete(bridge); bridge?.close(); clients.delete(ws); });
});

server.listen(config.port, '127.0.0.1', () => console.log(`Faheem server http://127.0.0.1:${config.port}  model=${config.liveModel} voice=${config.voice}`));
