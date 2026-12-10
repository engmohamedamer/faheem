// Time helpers that respect the user's zone (default Africa/Cairo, which has DST) without extra libraries.

export function offsetMinutes(at: Date, tz: string): number {
  const s = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(at)
    .find(p => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = s.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  if (!m) return 0;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

export function parts(at: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'long', hourCycle: 'h23',
  }).formatToParts(at).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute), weekday: p.weekday as string };
}

export const todayStr = (tz: string, now = new Date()) => parts(now, tz).date;

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "2026-12-10T16:30" (local wall time in tz) -> Date */
export function fromLocal(local: string, tz: string): Date {
  const [date, time = '00:00'] = local.replace(' ', 'T').split('T');
  const guess = new Date(`${date}T${time.slice(0, 5)}:00Z`);
  const off = offsetMinutes(guess, tz);
  const d = new Date(guess.getTime() - off * 60000);
  const off2 = offsetMinutes(d, tz); // re-check across a DST edge
  return off2 === off ? d : new Date(guess.getTime() - off2 * 60000);
}

/** Date -> "2026-12-10T16:30:00+02:00" in tz */
export function toLocalIso(at: Date, tz: string): string {
  const off = offsetMinutes(at, tz);
  const local = new Date(at.getTime() + off * 60000).toISOString().slice(0, 19);
  const sign = off < 0 ? '-' : '+';
  const a = Math.abs(off);
  return `${local}${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

export function dayRange(date: string, tz: string) {
  return { start: fromLocal(`${date}T00:00`, tz), end: fromLocal(`${addDays(date, 1)}T00:00`, tz) };
}

export const hhmm = (at: Date, tz: string) => { const p = parts(at, tz); return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`; };

const AR_DAYS: Record<string, string> = { Saturday: 'السبت', Sunday: 'الأحد', Monday: 'الاتنين', Tuesday: 'التلات', Wednesday: 'الأربع', Thursday: 'الخميس', Friday: 'الجمعة' };
export const arabicWeekday = (at: Date, tz: string) => AR_DAYS[parts(at, tz).weekday] ?? '';

/** A short line the model can rely on for "today", "tomorrow", weekdays. */
export function nowContext(tz: string, now = new Date()) {
  const p = parts(now, tz);
  const next = Array.from({ length: 7 }, (_, i) => { const d = addDays(p.date, i); return `${AR_DAYS[parts(fromLocal(`${d}T12:00`, tz), tz).weekday]} ${d}`; });
  return `النهارده ${AR_DAYS[p.weekday]} ${p.date}، والساعة ${hhmm(now, tz)} بتوقيت ${tz}. الأيام الجاية: ${next.join('، ')}.`;
}
