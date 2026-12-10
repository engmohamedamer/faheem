import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import { Reminders, Telegram, taskTools } from './tools/tasks.ts';

function fakeTelegram(updates: any[] = []) {
  const sent: any[] = [];
  const f = (async (url: any, init: any) => {
    const method = String(url).split('/').pop();
    const body = JSON.parse(init.body);
    if (method === 'getUpdates') return new Response(JSON.stringify({ ok: true, result: updates }));
    if (method === 'sendMessage') { sent.push(body); return new Response(JSON.stringify({ ok: true, result: { message_id: sent.length } })); }
    return new Response(JSON.stringify({ ok: false, description: 'nope' }));
  }) as typeof fetch;
  return { f, sent };
}

test('tasks: add, list in due order, complete', async () => {
  const db = openDb(':memory:');
  const { f } = fakeTelegram();
  const tg = new Telegram(f, db, '');
  const tools = Object.fromEntries(taskTools(db, new Reminders(db, tg), tg).map(t => [t.name, t]));
  const ctx = { ui: () => {} };
  await tools.add_task.handler({ title: 'Invoice النور' }, ctx);
  const b = await tools.add_task.handler({ title: 'Slides', due: '2030-01-02' }, ctx) as any;
  assert.deepEqual((await tools.list_tasks.handler({}, ctx) as any[]).map(t => t.title), ['Slides', 'Invoice النور']);
  await tools.complete_task.handler({ id: b.id }, ctx);
  assert.deepEqual((await tools.list_tasks.handler({}, ctx) as any[]).map(t => t.title), ['Invoice النور']);
});

test('Telegram: /start links the chat; a due reminder is sent once', async () => {
  const db = openDb(':memory:');
  const { f, sent } = fakeTelegram([{ update_id: 1, message: { text: '/start', chat: { id: 4242, first_name: 'Sara' } } }]);
  const tg = new Telegram(f, db, 'TOKEN');
  assert.equal(tg.linked, false);
  assert.deepEqual(await tg.link(), { linked: true, name: 'Sara' });
  assert.equal(tg.linked, true);
  const fired: any[] = [];
  const rem = new Reminders(db, tg, r => fired.push(r));
  const tools = Object.fromEntries(taskTools(db, rem, tg).map(t => [t.name, t]));
  const r = await tools.set_reminder.handler({ text: 'كلم أحمد', in_minutes: 1 }, { ui: () => {} }) as any;
  assert.equal(r.delivery, 'Telegram + الصفحة');
  await rem.tick(Date.now());             // not due yet
  assert.equal(fired.length, 0);
  await Promise.all([rem.tick(Date.now() + 61000), rem.tick(Date.now() + 61000)]); // overlapping ticks
  assert.equal(fired.length, 1);
  assert.deepEqual(fired[0].via, ['page', 'telegram']);
  assert.equal(sent.at(-1).chat_id, '4242');
  assert.match(sent.at(-1).text, /كلم أحمد/);
});

test('reminders survive a restart (they live in the database) and past times are refused', async () => {
  const db = openDb(':memory:');
  const tg = new Telegram(fakeTelegram().f, db, '');
  const a = new Reminders(db, tg);
  a.add('بعدين', Date.now() + 3600e3);
  const b = new Reminders(db, tg);  // "restarted"
  assert.equal(b.upcoming().length, 1);
  const tools = Object.fromEntries(taskTools(db, b, tg).map(t => [t.name, t]));
  const r = await tools.set_reminder.handler({ text: 'x', at: '2020-01-01T10:00' }, { ui: () => {} }) as any;
  assert.match(r.error, /عدّى/);
  const ok = await tools.set_reminder.handler({ text: 'x', in_minutes: 5 }, { ui: () => {} }) as any;
  assert.match(ok.delivery, /مش متربط/);
});

test('a failed Telegram send is retried, then marked failed; the page alert fires once', async () => {
  const db = openDb(':memory:');
  const { f } = fakeTelegram([{ update_id: 1, message: { text: '/start', chat: { id: 7, first_name: 'M' } } }]);
  const tg = new Telegram(f, db, 'TOKEN'); await tg.link();
  let fails = 2; const realSend = tg.send.bind(tg);
  tg.send = async (t: string) => { if (fails-- > 0) throw Object.assign(new Error('fetch failed'), { cause: { code: 'ETIMEDOUT' } }); return realSend(t); };
  const fired: any[] = [];
  const rem = new Reminders(db, tg, r => fired.push(r));
  const id = rem.add('مية', Date.now());
  let t = Date.now();
  await rem.tick(t); t += 31_000; await rem.tick(t); t += 31_000; await rem.tick(t);
  const row = db.prepare('SELECT status, attempts FROM reminders WHERE id = ?').get(id) as any;
  assert.equal(row.status, 'sent'); assert.equal(row.attempts, 3); assert.equal(fired.length, 1);
  fails = 99; const id2 = rem.add('تاني', t);
  for (let i = 0; i < 4; i++) { await rem.tick(t); t += 31_000; }
  assert.equal((db.prepare('SELECT status FROM reminders WHERE id = ?').get(id2) as any).status, 'failed');
});
