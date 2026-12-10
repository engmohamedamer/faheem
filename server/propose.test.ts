import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import { Approvals } from './approvals.ts';
import { Registry } from './tools/registry.ts';
import { calendarTools } from './tools/calendar.ts';
import { gmailTools } from './tools/gmail.ts';
import { proposeTool } from './tools/propose.ts';
import { coreTools } from './tools/core.ts';
import { fakeGoogle } from './testing/fakeGoogle.ts';

test('one propose_actions call yields two pending actions; one confirm_action runs both after a spoken yes', async () => {
  const g = fakeGoogle();
  const ap = new Approvals(openDb(':memory:'));
  const reg = new Registry().add(...coreTools(ap), ...calendarTools(g.auth, ap), ...gmailTools(g.auth, ap));
  reg.add(proposeTool(reg));
  const names = reg.declarations().map(d => d.name);
  assert.ok(names.includes('propose_actions'));
  assert.ok(!names.includes('propose_email'), 'single proposals are hidden from the model');
  const ctx = { ui: () => {} };
  const r = await reg.call('propose_actions', { actions: [
    { kind: 'email', to: 'ahmed@example.com', subject: 'بكرة', body: '5:30 تمام' },
    { kind: 'event', title: 'Sync', start: '2030-03-12T17:30', duration_minutes: 30, attendees: ['ahmed@example.com'] },
  ] }, ctx) as any;
  const ids = r.proposals.map((p: any) => p.action_id);
  assert.equal(ids.length, 2);
  assert.equal(ap.pending().length, 2);
  const early = await reg.call('confirm_action', { action_ids: ids }, ctx) as any;
  assert.ok(early.results.every((x: any) => !x.ok), 'no spoken yes yet');
  ap.heard('تمام ابعته واحجزه');
  const done = await reg.call('confirm_action', { action_ids: ids }, ctx) as any;
  assert.ok(done.results.every((x: any) => x.ok));
  assert.equal(g.sent.length, 1);
  assert.equal(g.events.size, 1);
});

test('a made-up action id is refused', async () => {
  const ap = new Approvals(openDb(':memory:'));
  const reg = new Registry().add(...coreTools(ap));
  ap.heard('تمام');
  const r = await reg.call('confirm_action', { action_ids: ['A-123456'] }, { ui: () => {} }) as any;
  assert.equal(r.results[0].ok, false);
});

test('an early confirm_action is refused with await_user and does not tell Faheem to ask again', async () => {
  const g = fakeGoogle();
  const ap = new Approvals(openDb(':memory:'));
  const reg = new Registry().add(...coreTools(ap), ...calendarTools(g.auth, ap), ...gmailTools(g.auth, ap));
  reg.add(proposeTool(reg));
  const ctx = { ui: () => {} };
  ap.heard('آه يلا نحلها', Date.now() - 1000); // a yes to an earlier question, before the proposal existed
  const r = await reg.call('propose_actions', { actions: [{ kind: 'email', to: 'ahmed@example.com', subject: 's', body: 'b' }] }, ctx) as any;
  assert.match(r.next, /متناديش confirm_action في نفس الدور/);
  const early = await reg.call('confirm_action', { action_ids: [r.proposals[0].action_id] }, ctx) as any;
  assert.equal(early.await_user, true);
  assert.equal(early.results[0].ok, false);
  assert.doesNotMatch(early.results[0].error, /اسأله/);
  assert.match(early.results[0].error, /متكررش الاقتراح ولا السؤال/);
  assert.equal(g.sent.length, 0);
  const unknown = await reg.call('confirm_action', { action_ids: ['A-000000'] }, ctx) as any;
  assert.equal(unknown.await_user, undefined, 'a wrong id is a plain failure, not a wait');
});
