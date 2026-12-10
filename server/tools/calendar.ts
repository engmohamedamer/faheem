import type { GoogleAuth } from '../google/oauth.ts';
import type { Approvals } from '../approvals.ts';
import { config } from '../config.ts';
import { findConflicts, freeWindows, ceilQuarter, type Ev } from '../calendarLogic.ts';
import { dayRange, fromLocal, toLocalIso, todayStr, hhmm, addDays, arabicWeekday } from '../time.ts';
import { obj, str, num, type Tool } from './registry.ts';

const CAL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const tz = () => config.timeZone;

export interface DayEvent extends Ev { start_local: string; end_local: string; attendees: string[]; location?: string; link?: string }

export async function listDay(g: GoogleAuth, date: string): Promise<DayEvent[]> {
  const { start, end } = dayRange(date, tz());
  const q = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '100' });
  const j = await g.api(`${CAL}?${q}`);
  return (j.items ?? []).filter((e: any) => e.status !== 'cancelled').map((e: any) => {
    const allDay = Boolean(e.start?.date);
    const s = allDay ? fromLocal(`${e.start.date}T00:00`, tz()).getTime() : Date.parse(e.start.dateTime);
    const en = allDay ? fromLocal(`${e.end.date}T00:00`, tz()).getTime() : Date.parse(e.end.dateTime);
    return {
      id: e.id, title: e.summary ?? '(بدون عنوان)', start: s, end: en, allDay, transparent: e.transparency === 'transparent',
      start_local: allDay ? 'طول اليوم' : hhmm(new Date(s), tz()), end_local: allDay ? '' : hhmm(new Date(en), tz()),
      attendees: (e.attendees ?? []).filter((a: any) => !a.self).map((a: any) => a.email), location: e.location, link: e.htmlLink,
    };
  });
}

const parseWhen = (s: string) => { const d = fromLocal(s, tz()); if (Number.isNaN(d.getTime())) throw new Error(`وقت مش مفهوم: ${s} (استخدم YYYY-MM-DDTHH:MM)`); return d; };
const say = (t: number) => `${arabicWeekday(new Date(t), tz())} ${toLocalIso(new Date(t), tz()).slice(0, 10)} الساعة ${hhmm(new Date(t), tz())}`;

export function calendarTools(g: GoogleAuth, approvals: Approvals): Tool[] {
  approvals.register('create_event', async (p) => {
    const e = await g.api(`${CAL}?sendUpdates=all`, { method: 'POST', body: JSON.stringify({
      summary: p.title, description: p.description, location: p.location,
      start: { dateTime: p.start, timeZone: tz() }, end: { dateTime: p.end, timeZone: tz() },
      attendees: (p.attendees ?? []).map((email: string) => ({ email })),
    }) });
    return { summary: `اتحجز «${p.title}» ${say(Date.parse(p.start))}`, link: e.htmlLink, data: { id: e.id } };
  });
  approvals.register('move_event', async (p) => {
    const e = await g.api(`${CAL}/${encodeURIComponent(p.event_id)}?sendUpdates=all`, { method: 'PATCH', body: JSON.stringify({ start: { dateTime: p.start, timeZone: tz() }, end: { dateTime: p.end, timeZone: tz() } }) });
    return { summary: `اتنقل «${p.title}» لـ ${say(Date.parse(p.start))}`, link: e.htmlLink };
  });
  approvals.register('cancel_event', async (p) => {
    await g.api(`${CAL}/${encodeURIComponent(p.event_id)}?sendUpdates=all`, { method: 'DELETE' });
    return { summary: `اتلغى «${p.title}»` };
  });

  const getEvent = (id: string) => g.api(`${CAL}/${encodeURIComponent(id)}`);

  return [
    {
      name: 'calendar_day',
      description: 'مواعيد يوم معين من Google Calendar الحقيقي، مع التعارضات. التاريخ بصيغة YYYY-MM-DD (الافتراضي النهارده).',
      parameters: obj({ date: str('YYYY-MM-DD') }),
      handler: async (a, ctx) => {
        const date = a.date || todayStr(tz());
        const events = await listDay(g, date);
        const conflicts = findConflicts(events).map(c => ({ a: c.a.title, b: c.b.title, a_id: c.a.id, b_id: c.b.id, from: hhmm(new Date(c.overlapStart), tz()), to: hhmm(new Date(c.overlapEnd), tz()) }));
        ctx.ui('day', { date, weekday: arabicWeekday(fromLocal(`${date}T12:00`, tz()), tz()), events, conflicts });
        return { date, events: events.map(e => ({ id: e.id, title: e.title, from: e.start_local, to: e.end_local, with: e.attendees, location: e.location })), conflicts };
      },
    },
    {
      name: 'find_free_slots',
      description: 'دوّر على أوقات فاضية في يوم معين بطول معين، جوه ساعات الشغل (افتراضيًا 9 الصبح لـ 9 بالليل)، ومن غير ما تقترح وقت عدى.',
      parameters: obj({ date: str('YYYY-MM-DD'), duration_minutes: num('طول المعاد بالدقايق'), earliest: str('HH:MM أول وقت مسموح'), latest: str('HH:MM آخر وقت ينتهي فيه') }, ['date', 'duration_minutes']),
      handler: async (a, ctx) => {
        const events = await listDay(g, a.date);
        let from = fromLocal(`${a.date}T${a.earliest || '09:00'}`, tz()).getTime();
        const to = fromLocal(`${a.date}T${a.latest || '21:00'}`, tz()).getTime();
        from = Math.max(from, ceilQuarter(Date.now()));
        const dur = Number(a.duration_minutes || 30) * 60000;
        const w = freeWindows(events.filter(e => !e.allDay && !e.transparent), from, to, dur).map(x => ({ start: ceilQuarter(x.start), end: x.end })).filter(x => x.end - x.start >= dur);
        const slots = w.map(x => ({ from: hhmm(new Date(x.start), tz()), until: hhmm(new Date(x.end), tz()), start_iso: toLocalIso(new Date(x.start), tz()).slice(0, 16) }));
        ctx.ui('slots', { date: a.date, duration_minutes: a.duration_minutes, slots });
        return slots.length ? { date: a.date, free_windows: slots } : { date: a.date, free_windows: [], note: 'مفيش وقت فاضي بالطول ده في اليوم ده.' };
      },
    },
    {
      name: 'propose_event', hidden: true,
      description: 'اقترح معاد جديد (مش هيتحجز غير بعد موافقة المستخدم). start بصيغة YYYY-MM-DDTHH:MM بالتوقيت المحلي.',
      parameters: obj({ title: str('عنوان المعاد'), start: str('YYYY-MM-DDTHH:MM'), duration_minutes: num('المدة بالدقايق'), attendees: { type: 'array', items: { type: 'string' }, description: 'إيميلات المدعوين' }, description: str('تفاصيل'), location: str('المكان أو لينك') }, ['title', 'start']),
      handler: async (a) => {
        const s = parseWhen(a.start); const e = new Date(s.getTime() + Number(a.duration_minutes || 30) * 60000);
        const clash = findConflicts([...(await listDay(g, toLocalIso(s, tz()).slice(0, 10))), { id: 'new', title: a.title, start: s.getTime(), end: e.getTime() }]).filter(c => c.a.id === 'new' || c.b.id === 'new');
        const p = { title: a.title, start: toLocalIso(s, tz()), end: toLocalIso(e, tz()), attendees: a.attendees ?? [], description: a.description, location: a.location,
          preview: `${a.title}\n${say(s.getTime())} → ${hhmm(e, tz())}${a.attendees?.length ? `\nمع: ${a.attendees.join('، ')}` : ''}` };
        const act = approvals.propose('create_event', `حجز «${a.title}» ${say(s.getTime())}`, p);
        return { action_id: act.id, status: 'مستني موافقة المستخدم', conflicts_with: clash.map(c => (c.a.id === 'new' ? c.b : c.a).title) };
      },
    },
    {
      name: 'propose_move_event', hidden: true,
      description: 'اقترح نقل معاد موجود لوقت تاني (بعد موافقة). محتاج event_id من calendar_day.',
      parameters: obj({ event_id: str('id المعاد'), new_start: str('YYYY-MM-DDTHH:MM'), duration_minutes: num('لو عايز تغير المدة') }, ['event_id', 'new_start']),
      handler: async (a) => {
        const ev = await getEvent(a.event_id);
        const old = Date.parse(ev.end?.dateTime) - Date.parse(ev.start?.dateTime);
        const s = parseWhen(a.new_start); const e = new Date(s.getTime() + (a.duration_minutes ? a.duration_minutes * 60000 : old || 1800000));
        const act = approvals.propose('move_event', `نقل «${ev.summary}» لـ ${say(s.getTime())}`, { event_id: a.event_id, title: ev.summary, start: toLocalIso(s, tz()), end: toLocalIso(e, tz()),
          preview: `${ev.summary}\nمن: ${say(Date.parse(ev.start?.dateTime))}\nلـ: ${say(s.getTime())}` });
        return { action_id: act.id, status: 'مستني موافقة المستخدم' };
      },
    },
    {
      name: 'propose_cancel_event', hidden: true,
      description: 'اقترح إلغاء معاد (بعد موافقة).',
      parameters: obj({ event_id: str('id المعاد') }, ['event_id']),
      handler: async (a) => {
        const ev = await getEvent(a.event_id);
        const act = approvals.propose('cancel_event', `إلغاء «${ev.summary}»`, { event_id: a.event_id, title: ev.summary, preview: `${ev.summary}\n${say(Date.parse(ev.start?.dateTime ?? ev.start?.date))}` });
        return { action_id: act.id, status: 'مستني موافقة المستخدم' };
      },
    },
  ];
}

export { addDays };
