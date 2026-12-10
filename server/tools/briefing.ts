import type { GoogleAuth } from '../google/oauth.ts';
import type { DB } from '../db.ts';
import { getSetting, setSetting } from '../db.ts';
import { config } from '../config.ts';
import { findConflicts, freeWindows, ceilQuarter } from '../calendarLogic.ts';
import { todayStr, fromLocal, hhmm, arabicWeekday } from '../time.ts';
import { listDay, type DayEvent } from './calendar.ts';
import { obj, str, type Tool } from './registry.ts';

const GM = 'https://gmail.googleapis.com/gmail/v1/users/me';
const tz = () => config.timeZone;
const AUTOMATED = /no-?reply|newsletter|notifications?@|mailer|digest|marketing|updates@|news@/i;

export interface Rec { kind: string; text: string; evidence: string }

/** Deterministic recommendations, each tied to the data that justifies it. The model only phrases them. */
export function recommend(d: { events: DayEvent[]; conflicts: { a: string; b: string; a_id: string; b_id: string; from: string; to: string }[]; free: { from: string; until: string }[]; emails: { from: string; subject: string; snippet: string; id: string }[]; tasksDue: { id: number; title: string; due: string | null }[]; now: number }): Rec[] {
  const out: Rec[] = [];
  for (const c of d.conflicts) out.push({ kind: 'conflict', text: `«${c.a}» و«${c.b}» متداخلين من ${c.from} لـ ${c.to}؛ واحد فيهم محتاج يتنقل.`, evidence: `calendar:${c.a_id},${c.b_id}` });
  for (const e of d.emails) {
    const asks = /\?|؟|إمتى|امتى|ممكن|محتاج|please|can you|could you/i.test(`${e.subject} ${e.snippet}`);
    if (asks) out.push({ kind: 'reply', text: `إيميل من ${e.from.replace(/<.*>/, '').trim()} («${e.subject}») فيه سؤال مستني رد.`, evidence: `gmail:${e.id}` });
  }
  const overdue = d.tasksDue.filter(t => t.due && t.due.slice(0, 10) < todayStr(tz(), new Date(d.now)));
  for (const t of overdue) out.push({ kind: 'overdue', text: `الـ task «${t.title}» عدّى ميعادها (${t.due}).`, evidence: `task:${t.id}` });
  const dueToday = d.tasksDue.filter(t => !overdue.includes(t));
  if (dueToday.length && d.free.length) out.push({ kind: 'focus', text: `عندك ${dueToday.length} task النهارده؛ أول وقت فاضي من ${d.free[0].from} لـ ${d.free[0].until} ينفع تخلصهم فيه.`, evidence: dueToday.map(t => `task:${t.id}`).join(',') });
  const next = d.events.find(e => !e.allDay && e.start > d.now);
  if (next && next.start - d.now < 2 * 3600e3) out.push({ kind: 'next', text: `أقرب meeting «${next.title}» الساعة ${next.start_local}.`, evidence: `calendar:${next.id}` });
  return out;
}

export async function buildBriefing(g: GoogleAuth, db: DB, now = Date.now()) {
  const date = todayStr(tz(), new Date(now));
  const errors: string[] = [];
  let events: DayEvent[] = [];
  let emails: any[] = [];
  if (g.connected) {
    try { events = await listDay(g, date); } catch (e: any) { errors.push(`calendar: ${e.message}`); }
    try {
      const list = await g.api(`${GM}/messages?${new URLSearchParams({ q: 'in:inbox is:unread newer_than:1d', maxResults: '15' })}`);
      const msgs = await Promise.all((list.messages ?? []).map((m: any) => g.api(`${GM}/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)));
      const h = (m: any, n: string) => m.payload?.headers?.find((x: any) => x.name === n)?.value ?? '';
      emails = msgs.map(m => ({ id: m.id, from: h(m, 'From'), subject: h(m, 'Subject'), snippet: m.snippet ?? '' })).filter(m => !AUTOMATED.test(m.from));
    } catch (e: any) { errors.push(`gmail: ${e.message}`); }
  } else errors.push('Google مش متوصل: مفيش calendar ولا إيميلات في الملخص.');

  const conflicts = findConflicts(events).map(c => ({ a: c.a.title, b: c.b.title, a_id: c.a.id, b_id: c.b.id, from: hhmm(new Date(c.overlapStart), tz()), to: hhmm(new Date(c.overlapEnd), tz()) }));
  const from = Math.max(fromLocal(`${date}T09:00`, tz()).getTime(), ceilQuarter(now));
  const free = freeWindows(events.filter(e => !e.allDay && !e.transparent), from, fromLocal(`${date}T21:00`, tz()).getTime(), 30 * 60000)
    .map(w => ({ from: hhmm(new Date(ceilQuarter(w.start)), tz()), until: hhmm(new Date(w.end), tz()) }));
  const tasksDue = (db.prepare("SELECT id, title, due FROM tasks WHERE done = 0 AND due IS NOT NULL AND substr(due, 1, 10) <= ? ORDER BY due").all(date) as any[]);
  const reminders = (db.prepare("SELECT text, due_at FROM reminders WHERE status = 'scheduled' AND due_at <= ? ORDER BY due_at").all(now + 24 * 3600e3) as any[]).map(r => ({ text: r.text, at: hhmm(new Date(r.due_at), tz()) }));
  const recommendations = recommend({ events, conflicts, free, emails, tasksDue, now });
  return {
    date, weekday: arabicWeekday(new Date(now), tz()), now: hhmm(new Date(now), tz()),
    events: events.map(e => ({ id: e.id, title: e.title, from: e.start_local, to: e.end_local, with: e.attendees, past: e.end < now })),
    conflicts, free_windows: free, emails_waiting: emails.map(e => ({ id: e.id, from: e.from, subject: e.subject })), tasks_due: tasksDue, reminders,
    recommendations, errors,
    _ui: { events, emails },
  };
}

export function briefingTools(g: GoogleAuth, db: DB): Tool[] {
  return [{
    name: 'briefing',
    description: 'ملخص ذكي لليوم من البيانات الحقيقية: المواعيد والتعارض، الإيميلات اللي مستنية رد، الـ tasks، التذكيرات، وتوصيات. قول أهم 2-3 حاجات بس، وابدأ بالتوصية الأهم واسأل لو يحب تنفذها.',
    parameters: obj({ focus: str('اختياري: حاجة معينة يركز عليها') }),
    handler: async (_a, ctx) => {
      const b = await buildBriefing(g, db);
      const { _ui, ...forModel } = b;
      ctx.ui('briefing', { date: b.date, weekday: b.weekday, recommendations: b.recommendations, emails: b.emails_waiting, tasks: b.tasks_due, errors: b.errors });
      ctx.ui('day', { date: b.date, weekday: b.weekday, events: _ui.events, conflicts: b.conflicts });
      return forModel;
    },
  }];
}

/** True once per local day: the first session of the day opens with a briefing. */
export function shouldGreet(db: DB, now = new Date()) {
  const today = todayStr(tz(), now);
  if (getSetting(db, 'briefing.lastDay') === today) return false;
  setSetting(db, 'briefing.lastDay', today);
  return true;
}

/** Events starting within `leadMin` minutes that were not alerted yet (each alerted once). */
export async function dueMeetingAlerts(g: GoogleAuth, db: DB, now = Date.now(), leadMin = 10) {
  if (!g.connected) return [];
  const events = await listDay(g, todayStr(tz(), new Date(now)));
  const out = [];
  for (const e of events) {
    if (e.allDay || e.start <= now || e.start - now > leadMin * 60000) continue;
    const key = `alert.${e.id}.${e.start}`;
    if (getSetting(db, key)) continue;
    setSetting(db, key, String(now));
    out.push({ id: e.id, title: e.title, at: e.start_local, inMin: Math.round((e.start - now) / 60000) });
  }
  return out;
}
