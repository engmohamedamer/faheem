import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import { Approvals } from './approvals.ts';
import { calendarTools } from './tools/calendar.ts';
import { fakeGoogle } from './testing/fakeGoogle.ts';

const DAY = '2030-03-12'; // a future winter day (Cairo UTC+2) so "now" never cuts the window
function setup() {
  const g = fakeGoogle();
  const ap = new Approvals(openDb(':memory:'));
  const tools = Object.fromEntries(calendarTools(g.auth, ap).map(t => [t.name, t]));
  const ui: [string, any][] = [];
  const ctx = { ui: (e: string, d: any) => ui.push([e, d]) };
  return { g, ap, tools, ui, ctx };
}

test('calendar_day returns local times and detects the conflict', async () => {
  const { g, tools, ui, ctx } = setup();
  g.addEvent('Client review — النور', `${DAY}T14:00:00+02:00`, `${DAY}T15:00:00+02:00`, ['ahmed@example.com']);
  g.addEvent('Dentist', `${DAY}T14:30:00+02:00`, `${DAY}T15:30:00+02:00`);
  g.addEvent('Gym', `${DAY}T19:00:00+02:00`, `${DAY}T20:00:00+02:00`);
  const r = await tools.calendar_day.handler({ date: DAY }, ctx) as any;
  assert.equal(r.events.length, 3);
  assert.equal(r.events[0].from, '14:00');
  assert.deepEqual(r.events[0].with, ['ahmed@example.com']);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].from, '14:30');
  assert.equal(r.conflicts[0].to, '15:00');
  assert.equal(ui[0][0], 'day');
});

test('find_free_slots respects working hours and busy blocks', async () => {
  const { g, tools, ctx } = setup();
  g.addEvent('Deep work', `${DAY}T09:00:00+02:00`, `${DAY}T16:00:00+02:00`);
  g.addEvent('Call', `${DAY}T17:00:00+02:00`, `${DAY}T17:30:00+02:00`);
  const r = await tools.find_free_slots.handler({ date: DAY, duration_minutes: 60, latest: '20:00' }, ctx) as any;
  const r90 = await tools.find_free_slots.handler({ date: DAY, duration_minutes: 90, latest: '20:00' }, ctx) as any;
  assert.deepEqual(r90.free_windows.map((s: any) => s.from), ['17:30']);
  assert.deepEqual(r.free_windows.map((s: any) => [s.from, s.until]), [['16:00', '17:00'], ['17:30', '20:00']]);
});

test('propose_event only books after approval, and warns about a clash', async () => {
  const { g, ap, tools, ctx } = setup();
  g.addEvent('Dentist', `${DAY}T16:00:00+02:00`, `${DAY}T17:00:00+02:00`);
  const r = await tools.propose_event.handler({ title: 'Sync مع أحمد', start: `${DAY}T16:30`, duration_minutes: 30, attendees: ['ahmed@example.com'] }, ctx) as any;
  assert.deepEqual(r.conflicts_with, ['Dentist']);
  assert.equal(g.events.size, 1, 'nothing booked before approval');
  const done = await ap.approveByUi(r.action_id) as any;
  assert.equal(done.ok, true);
  assert.equal(g.events.size, 2);
  const created = [...g.events.values()].find(e => e.summary === 'Sync مع أحمد');
  assert.equal(created.start.dateTime, `${DAY}T16:30:00+02:00`);
  assert.equal(created.end.dateTime, `${DAY}T17:00:00+02:00`);
  assert.deepEqual(created.attendees, [{ email: 'ahmed@example.com' }]);
  assert.ok(g.calls.includes('POST /calendar/v3/calendars/primary/events'));
});

test('move and cancel go through approval too', async () => {
  const { g, ap, tools, ctx } = setup();
  const e = g.addEvent('Standup', `${DAY}T10:00:00+02:00`, `${DAY}T10:15:00+02:00`);
  const mv = await tools.propose_move_event.handler({ event_id: e.id, new_start: `${DAY}T11:00` }, ctx) as any;
  assert.equal(g.events.get(e.id).start.dateTime, `${DAY}T10:00:00+02:00`);
  await ap.approveByUi(mv.action_id);
  assert.equal(g.events.get(e.id).start.dateTime, `${DAY}T11:00:00+02:00`);
  assert.equal(g.events.get(e.id).end.dateTime, `${DAY}T11:15:00+02:00`, 'keeps the original length');
  const cx = await tools.propose_cancel_event.handler({ event_id: e.id }, ctx) as any;
  assert.equal(g.events.size, 1);
  ap.reject(cx.action_id);
  assert.equal(g.events.size, 1, 'rejected cancel leaves the event');
});
