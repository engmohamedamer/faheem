import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { GoogleAuth } from '../google/oauth.ts';

// An in-memory stand-in for the Google token, Calendar and Gmail endpoints, for tests only.
export function fakeGoogle() {
  const events = new Map<string, any>();
  const messages = new Map<string, any>();
  const sent: any[] = [];
  const drafts: any[] = [];
  const calls: string[] = [];
  let n = 0;
  const res = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const f = (async (input: any, init: any = {}) => {
    const url = new URL(String(input));
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push(`${method} ${url.pathname}`);
    if (url.host === 'oauth2.googleapis.com') return res(200, { access_token: 'tok', expires_in: 3600 });
    const cal = url.pathname.match(/\/calendar\/v3\/calendars\/primary\/events(?:\/([^/]+))?$/);
    if (cal) {
      const id = cal[1] && decodeURIComponent(cal[1]);
      if (!id && method === 'GET') {
        const a = Date.parse(url.searchParams.get('timeMin')!), b = Date.parse(url.searchParams.get('timeMax')!);
        const items = [...events.values()].filter(e => Date.parse(e.start.dateTime) < b && Date.parse(e.end.dateTime) > a).sort((x, y) => Date.parse(x.start.dateTime) - Date.parse(y.start.dateTime));
        return res(200, { items });
      }
      if (!id && method === 'POST') { const e = { id: `ev${++n}`, htmlLink: `https://calendar.google.com/e/ev${n}`, ...JSON.parse(init.body) }; events.set(e.id, e); return res(200, e); }
      if (id && method === 'GET') return events.has(id) ? res(200, events.get(id)) : res(404, { error: { message: 'Not Found' } });
      if (id && method === 'PATCH') { const e = { ...events.get(id), ...JSON.parse(init.body) }; events.set(id, e); return res(200, e); }
      if (id && method === 'DELETE') { events.delete(id); return res(204, null); }
    }
    const gm = url.pathname.match(/\/gmail\/v1\/users\/me\/(messages|drafts|threads)(?:\/([^/]+))?(?:\/(send))?$/);
    if (gm) {
      const [, kind, id, send] = gm;
      if (kind === 'messages' && !id && method === 'GET') {
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        const words = q.split(/\s+/).filter(w => w && !w.includes(':'));
        const list = [...messages.values()].filter(m => (!q.includes('is:unread') || m.labelIds.includes('UNREAD')) && words.every(w => JSON.stringify(m).toLowerCase().includes(w)));
        return res(200, { messages: list.map(m => ({ id: m.id, threadId: m.threadId })) });
      }
      if (kind === 'messages' && id === 'send' && method === 'POST') { const b = JSON.parse(init.body); sent.push(b); return res(200, { id: `sent${++n}`, threadId: b.threadId ?? `t${n}` }); }
      if (kind === 'messages' && id && method === 'GET') return messages.has(id) ? res(200, messages.get(id)) : res(404, { error: { message: 'Not Found' } });
      if (kind === 'drafts' && method === 'POST') { const b = JSON.parse(init.body); drafts.push(b); return res(200, { id: `d${++n}`, message: { id: `m${n}` } }); }
    }
    return res(404, { error: { message: `fake: no route ${method} ${url.pathname}` } });
  }) as typeof fetch;

  const dir = mkdtempSync(path.join(tmpdir(), 'faheem-test-'));
  const file = path.join(dir, 'google-token.json');
  writeFileSync(file, JSON.stringify({ access_token: '', refresh_token: 'r', expires_at: 0, email: 'faheem.demo@example.com' }));
  const auth = new GoogleAuth(f, file);

  const addEvent = (title: string, start: string, end: string, attendees: string[] = []) => {
    const e = { id: `ev${++n}`, summary: title, start: { dateTime: start }, end: { dateTime: end }, attendees: attendees.map(email => ({ email })), status: 'confirmed' };
    events.set(e.id, e); return e;
  };
  const b64 = (s: string) => Buffer.from(s).toString('base64url');
  const addMessage = (from: string, subject: string, body: string, opts: { unread?: boolean; date?: string; threadId?: string } = {}) => {
    const id = `msg${++n}`;
    const m = {
      id, threadId: opts.threadId ?? `t${id}`, labelIds: opts.unread === false ? ['INBOX'] : ['INBOX', 'UNREAD'], snippet: body.slice(0, 80),
      internalDate: String(Date.parse(opts.date ?? '2026-12-10T08:00:00Z')),
      payload: { mimeType: 'multipart/alternative', headers: [{ name: 'From', value: from }, { name: 'Subject', value: subject }, { name: 'Date', value: opts.date ?? 'Thu, 10 Dec 2026 10:00:00 +0200' }, { name: 'Message-ID', value: `<${id}@mail.example.com>` }],
        parts: [{ mimeType: 'text/plain', body: { data: b64(body) } }, { mimeType: 'text/html', body: { data: b64(`<p>${body}</p>`) } }] },
    };
    messages.set(id, m); return m;
  };

  return { fetch: f, auth, events, messages, sent, drafts, calls, addEvent, addMessage };
}
