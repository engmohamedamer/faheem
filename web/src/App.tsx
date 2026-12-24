import { useEffect, useMemo, useState } from 'react';
import { useFaheem, type ActionCard } from './useFaheem';
import { Voice } from './components/Voice';
import { MemoryPanel } from './components/MemoryPanel';
import { ProgressCard } from './components/ProgressCard';
import { DayTrack, type Day } from './components/DayTrack';
import { Inbox, EmailCard } from './components/Mail';
import { TasksCard } from './components/Tasks';
import { BriefingCard } from './components/Briefing';
import { SearchCard } from './components/Search';
import { PersonaStudio } from './components/PersonaStudio';

const STATE_AR: Record<string, string> = { idle: 'نايم', connecting: 'بيصحى…', listening: 'سامعك', thinking: 'بيفكر…', speaking: 'بيتكلم', reconnecting: 'بيرجع يتوصل…' };
const SERVICE_OF: Record<string, string> = {
  calendar_day: 'Calendar', find_free_slots: 'Calendar', propose_actions: 'Calendar', confirm_action: 'Calendar', briefing: 'Calendar',
  email_search: 'Gmail', email_read: 'Gmail', save_draft: 'Gmail',
  set_reminder: 'Telegram', add_task: 'Tasks', list_tasks: 'Tasks', complete_task: 'Tasks', list_reminders: 'Telegram',
  remember: 'Memory', recall: 'Memory', forget: 'Memory', development_status: 'YallaFlow',
};
const KIND_AR: Record<string, string> = { send_email: 'إيميل هيتبعت', create_event: 'معاد جديد في الـ calendar', move_event: 'نقل معاد', cancel_event: 'إلغاء معاد', open_tab: 'لينك هيتفتح في المتصفح' };

export function App() {
  const f = useFaheem();
  const [status, setStatus] = useState<any>(null);
  const [day, setDay] = useState<Day | null>(null);
  const [typed, setTyped] = useState('');
  const [drawer, setDrawer] = useState<null | 'memory' | 'settings' | 'studio'>(null);
  const [hidden, setHidden] = useState<Record<string, number>>({});
  const refresh = () => fetch('/api/status').then(r => r.json()).then(setStatus);
  const loadDay = () => fetch('/api/day').then(r => r.json()).then(d => setDay(d.connected === false && !d.events.length ? null : d));
  useEffect(() => { refresh(); loadDay(); const t = setInterval(loadDay, 5 * 60000); return () => clearInterval(t); }, []);
  useEffect(() => { const q = new URLSearchParams(location.search); if (q.get('google')) { refresh(); loadDay(); history.replaceState(null, '', '/'); if (q.get('google') === 'error') f.setError('ربط Google فشل: ' + (q.get('reason') ?? '')); } }, []);

  const card = (e: string) => { const c = f.cards.find(x => x.event === e); return c && (hidden[e] ?? 0) < c.at ? c : undefined; };
  const hide = (...e: string[]) => setHidden(h => ({ ...h, ...Object.fromEntries(e.map(x => [x, Date.now()])) }));
  // the day the conversation is about: the latest calendar card, else today from the page load
  const dayCard = card('day')?.data as Day | undefined;
  const actions = Object.values(f.actions);
  // a meeting proposed on another day: show that day's track so the proposal is visible in place
  const [otherDay, setOtherDay] = useState<Day | null>(null);
  const proposedDate = actions.filter(a => a.status === 'pending' && (a.kind === 'create_event' || a.kind === 'move_event')).map(a => String(a.payload.start).slice(0, 10)).pop();
  useEffect(() => {
    if (!proposedDate || proposedDate === (dayCard ?? day)?.date) return;
    fetch(`/api/day?date=${proposedDate}`).then(r => r.json()).then(d => setOtherDay({ ...d, at: Date.now() }));
  }, [proposedDate]);
  const candidates = [dayCard && { d: dayCard, at: card('day')!.at }, otherDay && { d: otherDay, at: (otherDay as any).at }].filter(Boolean) as { d: Day; at: number }[];
  const shownDay = candidates.sort((a, b) => b.at - a.at)[0]?.d ?? day;
  // after a booking, refresh today's track from the real calendar
  const executedCount = actions.filter(a => a.status === 'executed').length;
  useEffect(() => { if (executedCount) setTimeout(loadDay, 1500); }, [executedCount]);

  const live = f.state !== 'idle';
  const pending = actions.filter(a => a.status === 'pending');
  const receipts = actions.filter(a => ['executed', 'failed', 'rejected'].includes(a.status)).slice(-4);
  const busy = f.tool ? SERVICE_OF[f.tool] : null;
  const svc = status?.services ?? {};
  const pills = useMemo(() => [
    { k: 'Calendar', ok: svc.google?.connected }, { k: 'Gmail', ok: svc.google?.connected }, { k: 'Telegram', ok: svc.telegram?.linked },
    { k: 'Memory', ok: true }, { k: 'YallaFlow', ok: true },
  ], [status]);
  const last = f.turns[f.turns.length - 1];
  const cards = [
    card('search') && <SearchCard key="s" s={card('search')!.data} onClose={() => hide('search')} />,
    card('briefing') && <BriefingCard key="b" b={card('briefing')!.data} onClose={() => hide('briefing')} />,
    card('email') ? <EmailCard key="e" m={card('email')!.data} onClose={() => hide('email')} /> : card('inbox') && <Inbox key="i" data={card('inbox')!.data} onClose={() => hide('inbox')} />,
    (card('tasks') || card('reminders')) && <TasksCard key="t" tasks={card('tasks')?.data} reminders={card('reminders')?.data} onClose={() => hide('tasks', 'reminders')} />,
    card('progress') && <ProgressCard key="p" p={card('progress')!.data} onClose={() => hide('progress')} />,
  ].filter(Boolean);

  return (
    <div className={`app s-${f.state}`}>
      <header className="top">
        <div className="brand"><i />فهيم <span className="state">{STATE_AR[f.state] ?? f.state}</span></div>
        <div className="svcs">
          {pills.map(p => <span key={p.k} className={`svc ${busy === p.k ? 'busy' : p.ok ? 'ok' : ''}`}>{p.k}</span>)}
          <button className="svc btn" onClick={() => setDrawer(drawer === 'settings' ? null : 'settings')} aria-label="الإعدادات">⚙</button>
        </div>
      </header>

      <section className="cards">{cards}</section>

      <Voice audio={f.audio} state={f.state} />

      <DayTrack day={shownDay ?? null} slots={card('slots')?.data} actions={actions} />

      <section className="lower">
        <div className="steps">
          {f.plan?.steps.map((s, i) => <div key={i} className={`step ${s.status}`}><b>{s.status === 'done' ? '✓' : s.status === 'failed' ? '!' : i + 1}</b>{s.text}</div>)}
        </div>
        <div className="rcs">{receipts.map(a => <Receipt key={a.id} a={a} />)}</div>
      </section>

      <footer className="dock">
        <div className={`cap ${last?.who === 'user' ? 'user' : ''}`} dir="auto">
          {last ? last.text : live ? 'اتكلم عادي… قوله «صباح الخير يا فهيم»' : ''}
        </div>
        <div className="controls">
          {!live
            ? <button className="mic" onClick={() => f.start()}>كلّم فهيم</button>
            : <>
                <button className={`ghost ${f.muted ? 'on' : ''}`} onClick={f.toggleMute}>{f.muted ? 'المايك مقفول' : 'اقفل المايك'}</button>
                <button className="ghost" onClick={f.stop}>خلاص</button>
                <form onSubmit={e => { e.preventDefault(); if (typed.trim()) { f.say(typed.trim()); setTyped(''); } }}>
                  <input value={typed} onChange={e => setTyped(e.target.value)} placeholder="أو اكتب…" aria-label="اكتب لفهيم" />
                </form>
              </>}
        </div>
      </footer>

      {pending.length > 0 && (
        <div className="sheet" role="dialog" aria-label="موافقة">
          <div className="sheet-body">
            {pending.map(a => (
              <div key={a.id} className="approval">
                <div className="hd">{KIND_AR[a.kind] ?? 'فعل محتاج موافقتك'}</div>
                <div className="s">{a.summary}</div>
                {a.payload?.preview && <div className="b" dir="auto">{a.payload.preview}</div>}
              </div>
            ))}
          </div>
          <div className="acts">
            <button className="yes" onClick={() => pending.forEach(a => f.decide(a.id, 'approve'))}>{pending.length > 1 ? `موافق على الـ ${pending.length}` : 'موافق، نفّذ'}</button>
            <button onClick={() => pending.forEach(a => f.decide(a.id, 'reject'))}>لأ</button>
            <div className="ask">أو قول «تمام» بصوتك</div>
          </div>
        </div>
      )}

      {card('reminder.fired') && <div className="ring" onClick={() => hide('reminder.fired')}>⏰ {card('reminder.fired')!.data.text}<small>{card('reminder.fired')!.data.via.includes('telegram') ? 'اتبعت على Telegram كمان' : ''}</small></div>}
      {drawer === 'memory' && <MemoryPanel live={f.cards} onClose={() => setDrawer(null)} />}
      {drawer === 'studio' && <PersonaStudio voices={status?.voices ?? []} live={live} onSaved={refresh} onClose={() => setDrawer(null)} />}
      {drawer === 'settings' && <Settings status={status} onStudio={() => setDrawer('studio')} onMemory={() => setDrawer('memory')} onChange={() => { refresh(); loadDay(); }} onClose={() => setDrawer(null)} />}
      {f.error && <div className="toast" onClick={() => f.setError(null)}>{f.error}</div>}
      {status && !status.keyLoaded && <div className="toast">مفتاح Gemini مش موجود: حطه في .env أو ~/.config/faheem/secrets.env</div>}
      {svc.google?.testData && <div className="testbanner">وضع اختبار: بيانات Google دي تجريبية، مش حقيقية</div>}
    </div>
  );
}

function Receipt({ a }: { a: ActionCard }) {
  let r: any = {}; try { r = JSON.parse(a.result ?? '{}'); } catch {}
  const text = a.status === 'executed' ? r.summary ?? a.summary : a.status === 'rejected' ? `اتلغى: ${a.summary}` : `فشل: ${a.summary}`;
  return <div className={`rc ${a.status}`}><b>{a.status === 'executed' ? '✓' : a.status === 'rejected' ? '✕' : '!'}</b><span dir="auto">{text}</span>{r.link && <a href={r.link} target="_blank" rel="noreferrer">افتح</a>}</div>;
}

function Settings({ status, onStudio, onMemory, onChange, onClose }: { status: any; onStudio: () => void; onMemory: () => void; onChange: () => void; onClose: () => void }) {
  const g = status?.services?.google; const t = status?.services?.telegram;
  return (
    <aside className="drawer" aria-label="الإعدادات">
      <div className="drawer-h"><h2>الإعدادات</h2><button className="x" onClick={onClose} aria-label="اقفل">✕</button></div>
      <div className="field">شخصية فهيم
        <div className="row"><span>الصوت: <span className="ltr">{status?.voice}</span></span><button className="mic sm" onClick={onStudio}>استوديو الشخصية</button></div>
      </div>
      <div className="field">Google
        {!g?.configured ? <small>GOOGLE_CLIENT_ID مش موجود في .env أو secrets.env</small>
          : g.connected ? <div className="row"><span className="ltr">{g.email}</span><button className="ghost sm" onClick={async () => { if (confirm('تفصل حساب Google؟')) { await fetch('/api/google/disconnect', { method: 'POST' }); onChange(); } }}>افصل</button></div>
          : <a className="mic sm" href="/auth/google/start">اربط Google</a>}
      </div>
      <div className="field">Telegram
        {!t?.configured ? <small>TELEGRAM_BOT_TOKEN مش موجود في .env أو secrets.env</small>
          : t.linked ? <span>متربط ✓</span>
          : <button className="mic sm" onClick={async () => { const r = await fetch('/api/telegram/link', { method: 'POST' }).then(r => r.json()); if (!r.linked) alert(r.error ?? 'ابعت /start للبوت على Telegram، وبعدين دوس تاني'); onChange(); }}>اربط Telegram</button>}
      </div>
      <button className="ghost" onClick={onMemory}>فهيم فاكر إيه عني؟</button>
      <p className="tiny">الموديل: <span className="ltr">{status?.model}</span></p>
    </aside>
  );
}
