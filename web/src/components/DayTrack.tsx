import { useEffect, useState } from 'react';
import type { ActionCard } from '../useFaheem';

type E = { id: string; title: string; start: number; end: number; allDay?: boolean; transparent?: boolean; start_local: string; end_local: string; attendees: string[] };
export type Day = { date: string; weekday?: string; connected?: boolean; events: E[]; conflicts: { a_id: string; b_id: string; from: string; to: string }[]; error?: string };
type Slots = { date: string; slots: { from: string; until: string }[] } | undefined;

const TZ = 'Africa/Cairo';
const hourOf = (t: number) => { const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t).split(':').map(Number); return h + m / 60; };
const dateOf = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(t);
const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return h + m / 60; };
const label = (h: number) => { const x = Math.floor(h) % 24; return `${x % 12 || 12}${x < 12 ? 'ص' : 'م'}`; };

// شريط اليوم: the whole day as one track. Conflicts glow red, free time is outlined in teal,
// a proposed meeting is dashed amber until approved, then it turns solid teal. A line marks now.
export function DayTrack({ day, slots, actions }: { day: Day | null; slots: Slots; actions: ActionCard[] }) {
  const [now, setNow] = useState(Date.now());
  const [lane, setLane] = useState(() => (innerHeight < 860 ? 70 : 108));
  useEffect(() => { const r = () => setLane(innerHeight < 860 ? 70 : 108); addEventListener('resize', r); return () => removeEventListener('resize', r); }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  if (!day) return <div className="track-wrap empty"><p>اربط Google عشان يومك يظهر هنا.</p></div>;

  const proposed = actions
    .filter(a => (a.kind === 'create_event' || a.kind === 'move_event') && ['pending', 'executed', 'running'].includes(a.status) && dateOf(Date.parse(a.payload.start)) === day.date)
    .map(a => ({ id: a.id, title: a.payload.title, start: Date.parse(a.payload.start), end: Date.parse(a.payload.end), state: a.status === 'executed' ? 'solid' : 'sugg', moves: a.kind === 'move_event' ? a.payload.event_id : null }));
  const bookedIds = new Set(proposed.filter(p => p.state === 'solid').map(p => p.moves).filter(Boolean));
  const timed = day.events.filter(e => !e.allDay && !bookedIds.has(e.id));
  // newly booked events show from the action until the next refresh brings them from the calendar
  const known = new Set(timed.map(e => `${e.title}|${e.start}`));
  const extra = proposed.filter(p => !known.has(`${p.title}|${p.start}`));

  const allStarts = [...timed.map(e => hourOf(e.start)), ...extra.map(p => hourOf(p.start)), 9];
  const allEnds = [...timed.map(e => hourOf(e.end) || 24), ...extra.map(p => hourOf(p.end) || 24), 18];
  const H0 = Math.max(0, Math.floor(Math.min(...allStarts)) - 1), H1 = Math.min(24, Math.ceil(Math.max(...allEnds)) + 1);
  const pct = (h: number) => `${((Math.min(H1, Math.max(H0, h)) - H0) / (H1 - H0)) * 100}%`;
  const span = (a: number, b: number) => ({ insetInlineStart: pct(a), width: `calc(${pct(b)} - ${pct(a)})` });

  const clashing = new Set(day.conflicts.flatMap(c => [c.a_id, c.b_id]));
  const lanes: { start: number; end: number }[][] = [];
  const laneOf = (s: number, e: number) => { let i = lanes.findIndex(l => l[l.length - 1].end <= s); if (i < 0) { lanes.push([]); i = lanes.length - 1; } lanes[i].push({ start: s, end: e }); return i; };
  const placed = [...timed.map(e => ({ kind: 'ev' as const, e })), ...extra.map(p => ({ kind: 'p' as const, p }))]
    .sort((x, y) => (x.kind === 'ev' ? x.e.start : x.p.start) - (y.kind === 'ev' ? y.e.start : y.p.start))
    .map(x => ({ ...x, lane: x.kind === 'ev' ? laneOf(x.e.start, x.e.end) : laneOf(x.p.start, x.p.end) }));
  const isToday = dateOf(now) === day.date;
  const nh = hourOf(now);

  return (
    <div className="track-wrap">
      <div className="daylabel"><b>{day.weekday ?? ''}</b>{day.date}{day.events.filter(e => e.allDay).map(e => <span key={e.id} className="allday">{e.title}</span>)}</div>
      <div className="track" style={{ height: 30 + Math.max(1, lanes.length) * lane }}>
        {Array.from({ length: H1 - H0 + 1 }, (_, i) => <div key={i} className="hour" style={{ insetInlineStart: pct(H0 + i) }}><span>{label(H0 + i)}</span></div>)}
        {slots?.date === day.date && slots.slots.map((s, i) => <div key={i} className="free" style={span(hm(s.from), hm(s.until))} />)}
        {day.conflicts.map((c, i) => <div key={i} className="overlap" style={span(hm(c.from), hm(c.to))}><b>تعارض</b></div>)}
        {placed.map(x => x.kind === 'ev'
          ? <div key={x.e.id} className={`blk ${clashing.has(x.e.id) ? 'clash' : ''} ${x.e.end < now ? 'past' : ''} ${(x.e.end - x.e.start) / 3600e3 < (H1 - H0) / 28 ? 'tiny' : ''}`} style={{ ...span(hourOf(x.e.start), hourOf(x.e.end) || 24), top: 10 + x.lane * lane, height: lane - 12 }} title={`${x.e.title} ${x.e.start_local}–${x.e.end_local}`}>
              <b dir="auto">{x.e.title}</b><small>{x.e.start_local}–{x.e.end_local}</small>
            </div>
          : <div key={x.p.id} className={`blk ${x.p.state}`} style={{ ...span(hourOf(x.p.start), hourOf(x.p.end)), top: 10 + x.lane * lane, height: lane - 12 }}>
              <b dir="auto">{x.p.title}</b><small>{x.p.state === 'sugg' ? 'مقترح' : 'اتحجز ✓'}</small>
            </div>)}
        {isToday && nh > H0 && nh < H1 && <div className="nowline" style={{ insetInlineStart: pct(nh) }} />}
      </div>
      {!timed.length && !extra.length && <p className="track-empty">{day.connected === false ? 'Google مش متوصل.' : day.error ?? 'اليوم فاضي.'}</p>}
    </div>
  );
}
