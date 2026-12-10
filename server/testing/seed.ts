import { fakeGoogle } from './fakeGoogle.ts';
import { config } from '../config.ts';
import { addDays, todayStr, toLocalIso, fromLocal } from '../time.ts';

// FAHEEM_FAKE_GOOGLE=1: a local, clearly labelled test mode with seeded data, for development and e2e only.
export function seededFakeGoogle() {
  const g = fakeGoogle();
  const tz = config.timeZone;
  const d0 = todayStr(tz), d1 = addDays(d0, 1);
  const at = (d: string, t: string) => toLocalIso(fromLocal(`${d}T${t}`, tz), tz);
  g.addEvent('Client review — شركة النور', at(d0, '14:00'), at(d0, '15:00'), ['ahmed.demo@example.com']);
  g.addEvent('دكتور الأسنان', at(d0, '14:30'), at(d0, '15:30'));
  g.addEvent('Standup', at(d0, '10:00'), at(d0, '10:15'));
  g.addEvent('Gym', at(d0, '19:00'), at(d0, '20:00'));
  g.addEvent('Deep work', at(d1, '09:00'), at(d1, '16:00'));
  g.addEvent('مكالمة مع ماما', at(d1, '17:00'), at(d1, '17:30'));
  g.addMessage('Ahmed Demo <ahmed.demo@example.com>', 'النور: الـ deadline اتغير',
    'أهلاً، العميل طلب نقدم تسليم الـ dashboard ليوم الخميس بدل الأحد. محتاجين نتكلم بكرة نص ساعة نتفق على الأولويات. إمتى يناسبك؟', { date: new Date(Date.now() - 3600e3).toUTCString() });
  g.addMessage('Newsletter <news@example.com>', 'Weekly AI digest', 'This week in AI...', { unread: false, date: new Date(Date.now() - 86400e3).toUTCString() });
  g.addMessage('Bank <noreply@bank.example.com>', 'كشف حساب نوفمبر', 'كشف حسابك جاهز.', { date: new Date(Date.now() - 7200e3).toUTCString() });
  return g;
}
