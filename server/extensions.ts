import type http from 'node:http';
import type { DB } from './db.ts';
import type { Approvals } from './approvals.ts';
import type { Registry } from './tools/registry.ts';
import { MemoryStore, memoryTools } from './tools/memory.ts';
import { yallaflowTools } from './tools/yallaflow.ts';
import { config, setting } from './config.ts';
import { GoogleAuth } from './google/oauth.ts';
import { calendarTools, listDay } from './tools/calendar.ts';
import { findConflicts } from './calendarLogic.ts';
import { todayStr, hhmm, arabicWeekday, fromLocal } from './time.ts';
import { gmailTools } from './tools/gmail.ts';
import { proposeTool } from './tools/propose.ts';
import { browserTools, Sources } from './tools/browser.ts';
import { searchTools, liveSearch } from './tools/search.ts';
import { Reminders, Telegram, taskTools } from './tools/tasks.ts';
import { briefingTools, shouldGreet, dueMeetingAlerts } from './tools/briefing.ts';
import { loadPersona, savePersona } from './personaSettings.ts';
import { VoiceSamples, UnknownVoiceError, fakeSampleGenerator, liveSampleGenerator, samplesDir } from './voiceSamples.ts';

// Capabilities (Google, memory, reminders, YallaFlow...) plug in here so main.ts stays small.
export interface ExtDeps { db: DB; approvals: Approvals; registry: Registry; broadcast: (o: unknown) => void }
type Json = (res: http.ServerResponse, code: number, obj: unknown) => void;
type Body = (r: http.IncomingMessage) => Promise<any>;
export type Route = (req: http.IncomingMessage, res: http.ServerResponse, url: URL, body: Body, json: Json) => Promise<boolean>;

/** «استوديو الشخصية»: read and save the persona, and serve each voice's sample (generated once, on demand). */
export function personaRoute(db: DB, samples: VoiceSamples): Route {
  return async (req, res, url, body, json) => {
    if (url.pathname === '/api/persona' && req.method === 'GET') { json(res, 200, loadPersona(db)); return true; }
    if (url.pathname === '/api/persona' && req.method === 'PUT') {
      const r = savePersona(db, await body(req));
      json(res, r.ok ? 200 : 400, r.ok ? r.value : { errors: r.errors });
      return true;
    }
    const m = url.pathname.match(/^\/api\/voices\/([^/]+)\/sample$/);
    if (m && req.method === 'GET') {
      const voice = decodeURIComponent(m[1]);
      try {
        const wav = await samples.get(voice);
        res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'no-cache' });
        res.end(wav);
      } catch (e: any) {
        if (e instanceof UnknownVoiceError) json(res, 404, { error: 'الصوت ده مش من أصوات فهيم.' });
        else json(res, 503, { error: 'معرفتش أجهز عينة للصوت ده: ' + String(e?.message ?? e) });
      }
      return true;
    }
    return false;
  };
}

export async function extensions({ db, approvals, registry, broadcast }: ExtDeps) {
  const routes: Route[] = [];
  const connected: (() => string | null)[] = [];
  const services: Record<string, () => Promise<unknown>> = {};

  // memory
  const memory = new MemoryStore(db);
  const memoryChanged = () => broadcast({ type: 'ui', event: 'memory.list', data: memory.all() });
  registry.add(...memoryTools(memory, memoryChanged));
  services.memory = async () => ({ count: memory.all().length });
  routes.push(async (req, res, url, body, json) => {
    if (url.pathname === '/api/memory' && req.method === 'GET') { json(res, 200, memory.all()); return true; }
    if (url.pathname === '/api/memory' && req.method === 'POST') { const b = await body(req); json(res, 200, memory.add(String(b.fact ?? ''), b.category)); memoryChanged(); return true; }
    const m = url.pathname.match(/^\/api\/memory\/(\d+)$/);
    if (m && req.method === 'DELETE') { json(res, 200, { ok: memory.remove(Number(m[1])) }); memoryChanged(); return true; }
    return false;
  });

  // Google: one consent for Calendar + Gmail; tokens stay in ~/.config/faheem
  const fake = setting('FAHEEM_FAKE_GOOGLE') === '1' ? (await import('./testing/seed.ts')).seededFakeGoogle() : null;
  const google = fake ? fake.auth : new GoogleAuth();
  registry.add(...calendarTools(google, approvals), ...gmailTools(google, approvals));
  registry.add(proposeTool(registry));
  connected.push(() => (google.connected ? 'Google Calendar' : null), () => (google.connected ? 'Gmail' : null));
  services.google = async () => ({ configured: fake ? true : google.configured, connected: google.connected, email: google.email ?? null, testData: Boolean(fake) });
  routes.push(async (req, res, url, _body, json) => {
    if (url.pathname === '/auth/google/start') {
      try { res.writeHead(302, { location: google.startUrl() }); res.end(); }
      catch (e: any) { json(res, 400, { error: e.message }); }
      return true;
    }
    if (url.pathname === '/auth/google/callback') {
      const err = url.searchParams.get('error');
      try {
        if (err) throw new Error(err);
        const email = await google.callback(url.searchParams.get('code') ?? '', url.searchParams.get('state') ?? '');
        broadcast({ type: 'ui', event: 'services', data: { google: { connected: true, email } } });
        res.writeHead(302, { location: '/?google=connected' }); res.end();
      } catch (e: any) { res.writeHead(302, { location: `/?google=error&reason=${encodeURIComponent(e.message)}` }); res.end(); }
      return true;
    }
    if (url.pathname === '/api/day') {
      // today's track at page open (or ?date=YYYY-MM-DD)
      const date = url.searchParams.get('date') || todayStr(config.timeZone);
      if (!google.connected) { json(res, 200, { date, connected: false, events: [], conflicts: [] }); return true; }
      try {
        const events = await listDay(google, date);
        const conflicts = findConflicts(events).map(c => ({ a: c.a.title, b: c.b.title, a_id: c.a.id, b_id: c.b.id, from: hhmm(new Date(c.overlapStart), config.timeZone), to: hhmm(new Date(c.overlapEnd), config.timeZone) }));
        json(res, 200, { date, weekday: arabicWeekday(fromLocal(`${date}T12:00`, config.timeZone), config.timeZone), connected: true, events, conflicts });
      } catch (e: any) { json(res, 200, { date, connected: true, error: e.message, events: [], conflicts: [] }); }
      return true;
    }
    if (url.pathname === '/api/google/disconnect' && req.method === 'POST') { google.disconnect(); json(res, 200, { ok: true }); return true; }
    return false;
  });

  // internet search, and tabs in the user's own browser
  const sources = new Sources();
  registry.add(...searchTools(db, sources, liveSearch({ apiKey: config.geminiKey, model: config.searchModel })), ...browserTools(approvals, sources));

  // tasks, reminders, Telegram
  const telegram = new Telegram(fetch, db);
  const reminders = new Reminders(db, telegram, (r) => broadcast({ type: 'ui', event: 'reminder.fired', data: r }));
  registry.add(...taskTools(db, reminders, telegram));
  if (process.env.NODE_ENV !== 'test') reminders.start();
  connected.push(() => (telegram.linked ? 'Telegram' : null));
  services.telegram = async () => ({ configured: telegram.configured, linked: telegram.linked });
  routes.push(async (req, res, url, _body, json) => {
    if (url.pathname === '/api/telegram/link' && req.method === 'POST') { try { json(res, 200, await telegram.link()); } catch (e: any) { json(res, 400, { error: e.message }); } return true; }
    if (url.pathname === '/api/reminders') { json(res, 200, reminders.upcoming()); return true; }
    return false;
  });

  // briefing, proactive greeting and meeting alerts
  registry.add(...briefingTools(google, db));
  const alerts = async () => {
    for (const a of await dueMeetingAlerts(google, db)) {
      broadcast({ type: 'ui', event: 'reminder.fired', data: { id: a.id, text: `«${a.title}» كمان ${a.inMin} دقايق (${a.at})`, via: telegram.linked ? ['page', 'telegram'] : ['page'] } });
      if (telegram.linked) await telegram.send(`📅 «${a.title}» كمان ${a.inMin} دقايق (${a.at})`).catch(() => {});
    }
  };
  if (process.env.NODE_ENV !== 'test') setInterval(() => alerts().catch(() => {}), 60000);

  // persona studio: voice samples are fake in test mode and never touch Gemini there
  const fakeSamples = Boolean(fake);
  const samples = new VoiceSamples(samplesDir(fakeSamples), fakeSamples ? fakeSampleGenerator : liveSampleGenerator({ apiKey: config.geminiKey, model: config.liveModel }));
  routes.push(personaRoute(db, samples));

  // YallaFlow (read-only)
  registry.add(...yallaflowTools(config.yallaflowProject));

  return {
    services: async () => Object.fromEntries(await Promise.all(Object.entries(services).map(async ([k, f]) => [k, await f().catch(e => ({ error: String(e?.message ?? e) }))]))),
    connected: () => connected.map(f => f()).filter(Boolean) as string[],
    memoryText: () => memory.promptText(),
    persona: () => loadPersona(db),
    /** first session of the day: Faheem opens with the briefing on his own */
    greeting: () => (setting('FAHEEM_AUTO_BRIEFING') !== '0' && shouldGreet(db)
      ? 'ده أول كلام مع المستخدم النهارده. ابدأ إنت: نادي briefing، وبعدين حيّيه بجملة قصيرة وقول أهم حاجتين في يومه واسأله لو يحب تبدأ بالأهم.' : null),
    http: async (req: http.IncomingMessage, res: http.ServerResponse, url: URL, body: Body, json: Json) => {
      for (const r of routes) if (await r(req, res, url, body, json)) return true;
      return false;
    },
    // used by later capabilities
    _add: { routes, connected, services, memory, google, fake },
  };
}
