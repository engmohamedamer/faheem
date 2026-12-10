import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import { Approvals, spokenApproval } from './approvals.ts';

test('spoken approval: Egyptian yes words approve, no words do not', () => {
  assert.equal(spokenApproval(['تمام، ابعته.']).ok, true);
  assert.equal(spokenApproval(['أيوه احجزه']).ok, true);
  assert.equal(spokenApproval(['لا استنى متبعتش']).ok, false);
  assert.equal(spokenApproval(['شوف لي معاد بكرة']).ok, false);
  assert.equal(spokenApproval([]).ok, false);
});

test('the model cannot approve without the user speaking after the proposal', async () => {
  const db = openDb(':memory:');
  let runs = 0;
  const ap = new Approvals(db);
  ap.register('send_email', async () => { runs++; return { summary: 'sent' }; });
  ap.heard('ابعت أي حاجة', Date.now() - 10000); // said BEFORE the proposal: must not count
  const a = ap.propose('send_email', 'email to Ahmed', { to: 'a@example.com' });
  const r1 = await ap.approveByVoice(a.id);
  assert.equal(r1.ok, false);
  assert.equal(runs, 0);
  ap.heard('تمام ابعته');
  const r2 = await ap.approveByVoice(a.id);
  assert.equal(r2.ok, true);
  assert.equal(runs, 1);
});

test('an action runs at most once, even with a repeated approval', async () => {
  const db = openDb(':memory:');
  let runs = 0;
  const ap = new Approvals(db);
  ap.register('create_event', async () => { runs++; return { summary: 'created' }; });
  const a = ap.propose('create_event', 'meeting', {});
  const [x, y] = await Promise.all([ap.approveByUi(a.id), ap.approveByUi(a.id)]);
  assert.equal([x.ok, y.ok].filter(Boolean).length, 1);
  assert.equal(runs, 1);
  assert.equal(ap.get(a.id)?.status, 'executed');
});

test('a rejected action cannot be approved later', async () => {
  const db = openDb(':memory:');
  const ap = new Approvals(db);
  ap.register('send_email', async () => ({ summary: 'sent' }));
  const a = ap.propose('send_email', 'x', {});
  assert.equal(ap.reject(a.id), true);
  ap.heard('ابعته');
  assert.equal((await ap.approveByVoice(a.id)).ok, false);
});
