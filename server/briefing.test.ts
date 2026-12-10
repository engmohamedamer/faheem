import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import { migrateTasks } from './tools/tasks.ts';
import { buildBriefing, shouldGreet, dueMeetingAlerts, recommend } from './tools/briefing.ts';
import { fakeGoogle } from './testing/fakeGoogle.ts';
import { toLocalIso } from './time.ts';

const NOW = Date.parse('2030-03-12T08:00:00+02:00'); // 8 am Cairo
const iso = (h: number) => toLocalIso(new Date(Date.parse('2030-03-12T00:00:00+02:00') + h * 3600e3), 'Africa/Cairo');

test('briefing: conflict, people email with a question, overdue task, no newsletters', async () => {
  const g = fakeGoogle();
  const db = openDb(':memory:'); migrateTasks(db);
  g.addEvent('Client review', iso(14), iso(15));
  g.addEvent('Dentist', iso(14.5), iso(15.5));
  g.addMessage('Ahmed <ahmed@example.com>', 'الـ deadline', 'إمتى يناسبك نتكلم؟', { date: new Date(NOW - 3600e3).toUTCString() });
  g.addMessage('Weekly <newsletter@news.example.com>', 'digest', 'can you read this?');
  db.prepare("INSERT INTO tasks (title, due, created_at) VALUES ('Invoice', '2030-03-10', 0), ('Slides', '2030-03-12', 0), ('Later', '2030-04-01', 0)").run();
  const b = await buildBriefing(g.auth, db, NOW);
  assert.equal(b.conflicts.length, 1);
  assert.deepEqual(b.emails_waiting.map(e => e.subject), ['الـ deadline']);
  assert.deepEqual(b.tasks_due.map(t => t.title), ['Invoice', 'Slides']);
  const kinds = b.recommendations.map(r => r.kind);
  assert.ok(kinds.includes('conflict') && kinds.includes('reply') && kinds.includes('overdue') && kinds.includes('focus'));
  assert.ok(b.recommendations.every(r => r.evidence.length > 0), 'every recommendation cites its evidence');
  assert.equal(b.free_windows[0].from, '09:00');
});

test('briefing without Google says so instead of inventing a day', async () => {
  const db = openDb(':memory:'); migrateTasks(db);
  const g = fakeGoogle(); g.auth.disconnect();
  const b = await buildBriefing(g.auth, db, NOW);
  assert.equal(b.events.length, 0);
  assert.match(b.errors[0], /مش متوصل/);
});

test('greets once per local day', () => {
  const db = openDb(':memory:');
  assert.equal(shouldGreet(db, new Date(NOW)), true);
  assert.equal(shouldGreet(db, new Date(NOW + 3600e3)), false);
  assert.equal(shouldGreet(db, new Date(NOW + 24 * 3600e3)), true);
});

test('meeting alert fires once, within the lead time only', async () => {
  const g = fakeGoogle(); const db = openDb(':memory:');
  g.addEvent('Standup', iso(10), iso(10.25));
  assert.equal((await dueMeetingAlerts(g.auth, db, Date.parse('2030-03-12T09:40:00+02:00'))).length, 0);
  const a = await dueMeetingAlerts(g.auth, db, Date.parse('2030-03-12T09:52:00+02:00'));
  assert.equal(a.length, 1); assert.equal(a[0].inMin, 8);
  assert.equal((await dueMeetingAlerts(g.auth, db, Date.parse('2030-03-12T09:55:00+02:00'))).length, 0);
});

test('recommend never fabricates: empty data gives no recommendations', () => {
  assert.deepEqual(recommend({ events: [], conflicts: [], free: [], emails: [], tasksDue: [], now: NOW }), []);
});
