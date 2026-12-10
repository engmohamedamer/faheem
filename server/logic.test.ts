import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findConflicts, freeWindows, ceilQuarter } from './calendarLogic.ts';
import { fromLocal, toLocalIso, dayRange, addDays, offsetMinutes } from './time.ts';

const H = 3600000;
const at = (h: number) => Date.UTC(2026, 11, 10) + h * H;

test('conflicts: overlapping meetings are reported once with the overlap window', () => {
  const ev = [
    { id: 'client', title: 'Client', start: at(14), end: at(15) },
    { id: 'doctor', title: 'Doctor', start: at(14.5), end: at(15.5) },
    { id: 'call', title: 'Call', start: at(18), end: at(18.5) },
  ];
  const c = findConflicts(ev);
  assert.equal(c.length, 1);
  assert.equal(c[0].a.id, 'client');
  assert.equal(c[0].overlapStart, at(14.5));
  assert.equal(c[0].overlapEnd, at(15));
});

test('conflicts: back-to-back, all-day and free (transparent) events do not conflict', () => {
  const ev = [
    { id: 'a', title: 'A', start: at(10), end: at(11) },
    { id: 'b', title: 'B', start: at(11), end: at(12) },
    { id: 'c', title: 'Holiday', start: at(0), end: at(24), allDay: true },
    { id: 'd', title: 'Focus', start: at(10), end: at(12), transparent: true },
  ];
  assert.equal(findConflicts(ev).length, 0);
});

test('free windows: finds the gap after 4 pm when busy 9-16', () => {
  const w = freeWindows([{ start: at(9), end: at(16) }], at(16.5), at(19), H);
  assert.deepEqual(w, [{ start: at(16.5), end: at(19) }]);
});

test('free windows: skips gaps shorter than the duration and merges overlaps', () => {
  const busy = [{ start: at(9), end: at(10) }, { start: at(9.5), end: at(11) }, { start: at(11.25), end: at(13) }];
  const w = freeWindows(busy, at(9), at(14), H);
  assert.deepEqual(w, [{ start: at(13), end: at(14) }]);
});

test('ceilQuarter rounds up to 15 minutes', () => {
  assert.equal(ceilQuarter(at(16) + 60000), at(16.25));
  assert.equal(ceilQuarter(at(16)), at(16));
});

test('Cairo local time converts both ways (winter, UTC+2)', () => {
  const d = fromLocal('2026-12-10T16:30', 'Africa/Cairo');
  assert.equal(d.toISOString(), '2026-12-10T14:30:00.000Z');
  assert.equal(toLocalIso(d, 'Africa/Cairo'), '2026-12-10T16:30:00+02:00');
});

test('Cairo summer time is UTC+3', () => {
  assert.equal(offsetMinutes(new Date('2026-07-10T12:00:00Z'), 'Africa/Cairo'), 180);
});

test('dayRange spans local midnight to midnight', () => {
  const r = dayRange('2026-12-10', 'Africa/Cairo');
  assert.equal(r.start.toISOString(), '2026-12-09T22:00:00.000Z');
  assert.equal(r.end.toISOString(), '2026-12-10T22:00:00.000Z');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

import { dbFile } from './db.ts';
test('test mode uses its own database file', () => {
  assert.match(dbFile(true), /faheem-test\.sqlite$/);
  assert.match(dbFile(false), /faheem\.sqlite$/);
  assert.notEqual(dbFile(true), dbFile(false));
});
