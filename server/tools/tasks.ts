import { audit, getSetting, setSetting, type DB } from '../db.ts';
import { config } from '../config.ts';
import { fromLocal, hhmm, arabicWeekday, toLocalIso } from '../time.ts';
import { obj, str, num, type Tool } from './registry.ts';

export type Fetch = typeof fetch;

export function migrateTasks(db: DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, due TEXT, priority TEXT NOT NULL DEFAULT 'normal',
    done INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, done_at INTEGER)`);
}

export const REMINDER_RETRIES = 3, REMINDER_RETRY_MS = 30_000;

// ---------- Telegram ----------
export class Telegram {
  constructor(private f: Fetch = fetch, private db: DB, private token = config.telegramToken) {}
  get configured() { return Boolean(this.token); }
  get chatId() { return config.telegramChatId || getSetting(this.db, 'telegram.chat_id') || ''; }
  get linked() { return this.configured && Boolean(this.chatId); }
  private async call(method: string, body: unknown) {
    const r = await this.f(`https://api.telegram.org/bot${this.token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j: any = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(`Telegram ${method}: ${j.description ?? r.status}`);
    return j.result;
  }
  /** Link the chat of whoever sent /start to the bot most recently. */
  async link(): Promise<{ linked: boolean; name?: string }> {
    if (!this.configured) throw new Error('TELEGRAM_BOT_TOKEN مش موجود في .env أو secrets.env');
    const updates: any[] = await this.call('getUpdates', { timeout: 0, allowed_updates: ['message'] });
    const start = [...updates].reverse().find(u => u.message?.text?.startsWith('/start'));
    if (!start) return { linked: false };
    setSetting(this.db, 'telegram.chat_id', String(start.message.chat.id));
    await this.send('تمام! أنا فهيم، وهبعتلك التذكيرات هنا. 👋');
    return { linked: true, name: start.message.chat.first_name };
  }
  async send(text: string) {
    if (!this.linked) throw new Error('Telegram مش متربط');
    return this.call('sendMessage', { chat_id: this.chatId, text });
  }
}

// ---------- Reminders ----------
export class Reminders {
  private timer?: NodeJS.Timeout;
  constructor(private db: DB, private tg: Telegram, private onFire: (r: { id: number; text: string; via: string[] }) => void = () => {}) {}

  add(text: string, dueAt: number) {
    const r = this.db.prepare("INSERT INTO reminders (text, due_at, status, created_at) VALUES (?, ?, 'scheduled', ?)").run(text, dueAt, Date.now());
    audit(this.db, 'reminder.add', { id: r.lastInsertRowid, dueAt });
    return Number(r.lastInsertRowid);
  }
  upcoming() { return this.db.prepare("SELECT * FROM reminders WHERE status = 'scheduled' ORDER BY due_at").all() as any[]; }
  cancel(id: number) { return this.db.prepare("UPDATE reminders SET status = 'cancelled' WHERE id = ? AND status = 'scheduled'").run(id).changes === 1; }

  /** Deliver everything due. Each row is claimed first, so it is sent at most once even if ticks overlap. */
  async tick(now = Date.now()) {
    const due = this.db.prepare("SELECT * FROM reminders WHERE status = 'scheduled' AND due_at <= ?").all(now) as any[];
    for (const r of due) {
      if (this.db.prepare("UPDATE reminders SET status = 'sending' WHERE id = ? AND status = 'scheduled'").run(r.id).changes !== 1) continue;
      const attempt = (r.attempts ?? 0) + 1;
      const via = ['page'];
      let error: string | null = null;
      if (this.tg.linked) { try { await this.tg.send(`⏰ ${r.text}`); via.push('telegram'); } catch (e: any) { error = String(e?.cause?.code ?? e?.message ?? e); } }
      if (error && attempt < REMINDER_RETRIES) {
        // a network hiccup must not lose the reminder: try Telegram again shortly
        this.db.prepare("UPDATE reminders SET status = 'scheduled', due_at = ?, attempts = ?, error = ? WHERE id = ?").run(now + REMINDER_RETRY_MS, attempt, error, r.id);
      } else {
        this.db.prepare('UPDATE reminders SET status = ?, sent_at = ?, error = ?, attempts = ? WHERE id = ?').run(error ? 'failed' : 'sent', Date.now(), error, attempt, r.id);
      }
      if (attempt === 1) this.onFire({ id: r.id, text: r.text, via });   // the page shows it once, on time
    }
  }
  start(everyMs = 15000) { this.timer = setInterval(() => this.tick().catch(() => {}), everyMs); this.tick().catch(() => {}); }
  stop() { clearInterval(this.timer); }
}

const tz = () => config.timeZone;
const say = (t: number) => `${arabicWeekday(new Date(t), tz())} الساعة ${hhmm(new Date(t), tz())}`;

export function taskTools(db: DB, reminders: Reminders, tg: Telegram): Tool[] {
  migrateTasks(db);
  const open = () => db.prepare('SELECT id, title, due, priority FROM tasks WHERE done = 0 ORDER BY (due IS NULL), due, id').all() as any[];
  return [
    {
      name: 'add_task',
      description: 'ضيف task لقايمة المستخدم.',
      parameters: obj({ title: str('الـ task'), due: str('YYYY-MM-DD أو YYYY-MM-DDTHH:MM (اختياري)'), priority: str('high | normal | low') }, ['title']),
      handler: async (a, ctx) => {
        const r = db.prepare('INSERT INTO tasks (title, due, priority, created_at) VALUES (?, ?, ?, ?)').run(a.title, a.due ?? null, a.priority ?? 'normal', Date.now());
        ctx.ui('tasks', open());
        return { added: true, id: Number(r.lastInsertRowid) };
      },
    },
    {
      name: 'list_tasks',
      description: 'الـ tasks المفتوحة.',
      parameters: obj({}),
      handler: async (_a, ctx) => { const t = open(); ctx.ui('tasks', t); return t.length ? t : { open: 0 }; },
    },
    {
      name: 'complete_task',
      description: 'علّم task إنها خلصت.',
      parameters: obj({ id: num('رقم الـ task') }, ['id']),
      handler: async (a, ctx) => {
        const ok = db.prepare('UPDATE tasks SET done = 1, done_at = ? WHERE id = ? AND done = 0').run(Date.now(), a.id).changes === 1;
        ctx.ui('tasks', open());
        return { done: ok };
      },
    },
    {
      name: 'set_reminder',
      description: 'ظبط تذكير يوصل للمستخدم على Telegram (والصفحة). إمّا at (YYYY-MM-DDTHH:MM بالتوقيت المحلي) أو in_minutes.',
      parameters: obj({ text: str('نص التذكير'), at: str('YYYY-MM-DDTHH:MM'), in_minutes: num('بعد كام دقيقة') }, ['text']),
      handler: async (a, ctx) => {
        const due = a.in_minutes ? Date.now() + Number(a.in_minutes) * 60000 : a.at ? fromLocal(a.at, tz()).getTime() : NaN;
        if (!Number.isFinite(due)) return { error: 'محتاج at أو in_minutes' };
        if (due < Date.now() - 60000) return { error: `الوقت ده عدّى (${toLocalIso(new Date(due), tz())})` };
        const id = reminders.add(a.text, due);
        ctx.ui('reminders', reminders.upcoming());
        return { scheduled: true, id, when: say(due), delivery: tg.linked ? 'Telegram + الصفحة' : 'الصفحة بس (Telegram مش متربط لسه)' };
      },
    },
    {
      name: 'list_reminders',
      description: 'التذكيرات الجاية.',
      parameters: obj({}),
      handler: async (_a, ctx) => { const u = reminders.upcoming(); ctx.ui('reminders', u); return u.map(r => ({ id: r.id, text: r.text, when: say(r.due_at) })); },
    },
    {
      name: 'cancel_reminder',
      description: 'الغي تذكير.',
      parameters: obj({ id: num('رقم التذكير') }, ['id']),
      handler: async (a, ctx) => { const ok = reminders.cancel(Number(a.id)); ctx.ui('reminders', reminders.upcoming()); return { cancelled: ok }; },
    },
  ];
}
