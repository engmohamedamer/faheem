import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import { Approvals } from './approvals.ts';
import { config } from './config.ts';
import { gmailTools, buildMime, bodyText, stripQuoted, htmlToText } from './tools/gmail.ts';
import { fakeGoogle } from './testing/fakeGoogle.ts';

function setup() {
  const g = fakeGoogle();
  const ap = new Approvals(openDb(':memory:'));
  const tools = Object.fromEntries(gmailTools(g.auth, ap).map(t => [t.name, t]));
  const ui: [string, any][] = [];
  return { g, ap, tools, ui, ctx: { ui: (e: string, d: any) => ui.push([e, d]) } };
}

test('MIME: Arabic subject is RFC 2047 encoded and the body round-trips', () => {
  const raw = Buffer.from(buildMime({ to: 'a@example.com', subject: 'الـ deadline', body: 'أهلاً يا أحمد\nتمام.' }), 'base64url').toString();
  assert.match(raw, /Subject: =\?UTF-8\?B\?/);
  const body = raw.split('\r\n\r\n')[1].replace(/\r\n/g, '');
  assert.equal(Buffer.from(body, 'base64').toString(), 'أهلاً يا أحمد\nتمام.');
});

test('body extraction prefers text/plain, falls back to stripped HTML, and drops quotes', () => {
  const b = (s: string) => Buffer.from(s).toString('base64url');
  assert.equal(bodyText({ mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/html', body: { data: b('<p>hi</p>') } }, { mimeType: 'text/plain', body: { data: b('plain') } }] }), 'plain');
  assert.equal(bodyText({ mimeType: 'text/html', body: { data: b('<div>a<br>b &amp; c</div>') } }), 'a\nb & c');
  assert.equal(stripQuoted('تمام\n\nOn Mon, Dec 7, 2026 Ahmed wrote:\n> old'), 'تمام');
  assert.equal(htmlToText('<style>x{}</style><p>x</p>'), 'x');
});

test('search and read real-shaped messages', async () => {
  const { g, tools, ui, ctx } = setup();
  const m = g.addMessage('Ahmed <ahmed@example.com>', 'deadline اتغير', 'العميل عايز التسليم الخميس.');
  g.addMessage('News <n@example.com>', 'digest', 'old', { unread: false });
  const list = await tools.email_search.handler({ query: 'is:unread' }, ctx) as any[];
  assert.equal(list.length, 1);
  assert.equal(list[0].subject, 'deadline اتغير');
  assert.equal(list[0].unread, true);
  const full = await tools.email_read.handler({ id: m.id }, ctx) as any;
  assert.equal(full.text, 'العميل عايز التسليم الخميس.');
  assert.deepEqual(ui.map(u => u[0]), ['inbox', 'email']);
});

test('a reply is only sent after approval, in the same thread with reply headers', async () => {
  const { g, ap, tools, ctx } = setup();
  const m = g.addMessage('Ahmed <ahmed@example.com>', 'deadline اتغير', 'إمتى يناسبك؟', { threadId: 'T1' });
  const r = await tools.propose_email.handler({ to: 'ahmed@example.com', subject: '', body: 'بكرة 5:30 تمام؟', reply_to_id: m.id }, ctx) as any;
  assert.equal(g.sent.length, 0, 'nothing sent before approval');
  const a = ap.get(r.action_id)!;
  assert.match(a.payload.preview, /بكرة 5:30 تمام؟/);
  assert.equal(a.payload.subject, 'Re: deadline اتغير');
  assert.equal((await ap.approveByUi(r.action_id) as any).ok, true);
  assert.equal(g.sent.length, 1);
  assert.equal(g.sent[0].threadId, 'T1');
  const raw = Buffer.from(g.sent[0].raw, 'base64url').toString();
  assert.match(raw, new RegExp(`In-Reply-To: <${m.id}@mail.example.com>`));
});

test('safe-recipient list blocks anyone else, and drafts never send', async () => {
  const { g, ap, tools, ctx } = setup();
  const prev = config.safeRecipients;
  config.safeRecipients = ['ahmed@example.com'];
  try {
    const r = await tools.propose_email.handler({ to: 'stranger@example.com', subject: 's', body: 'b' }, ctx) as any;
    const res = await ap.approveByUi(r.action_id) as any;
    assert.equal(res.ok, false);
    assert.equal(g.sent.length, 0);
    assert.equal(ap.get(r.action_id)!.status, 'failed');
  } finally { config.safeRecipients = prev; }
  await tools.save_draft.handler({ to: 'x@example.com', subject: 's', body: 'b' }, ctx);
  assert.equal(g.drafts.length, 1);
  assert.equal(g.sent.length, 0);
});
