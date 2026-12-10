type T = { id: number; title: string; due: string | null; priority: string };
type R = { id: number; text: string; due_at: number };
const at = (t: number) => new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(t);

export function TasksCard({ tasks, reminders, onClose }: { tasks?: T[]; reminders?: R[]; onClose: () => void }) {
  return (
    <section className="card tasks">
      <div className="card-h"><span className="tag">المهام والتذكيرات</span><button className="x" onClick={onClose} aria-label="اقفل">✕</button></div>
      {tasks && (tasks.length ? <ul>{tasks.map(t => <li key={t.id} className={t.priority}><span className="box" />{t.title}{t.due && <small>{t.due.replace('T', ' ')}</small>}</li>)}</ul> : <p className="muted">مفيش tasks مفتوحة.</p>)}
      {reminders && reminders.length > 0 && <ul className="rem">{reminders.map(r => <li key={r.id}>⏰ {r.text}<small>{at(r.due_at)}</small></li>)}</ul>}
    </section>
  );
}
