type Msg = { id: string; from: string; subject: string; date: string; unread: boolean; snippet: string; text?: string };
const name = (from: string) => from.replace(/<.*>/, '').replace(/"/g, '').trim() || from;
const when = (d: string) => { const t = Date.parse(d); if (Number.isNaN(t)) return ''; return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }).format(t); };

// The inbox as Faheem sees it: who, what, and which ones are still unread.
export function Inbox({ data, onClose }: { data: { query: string; messages: Msg[] }; onClose: () => void }) {
  return (
    <section className="card inbox">
      <div className="card-h"><span className="tag">Gmail · {data.query}</span><button className="x" onClick={onClose} aria-label="اقفل">✕</button></div>
      {!data.messages.length && <p className="muted">مفيش إيميلات.</p>}
      <ul>{data.messages.map(m => (
        <li key={m.id} className={m.unread ? 'unread' : ''}>
          <div className="who"><b>{name(m.from)}</b><small>{when(m.date)}</small></div>
          <div className="subj">{m.subject}</div>
          <div className="snip">{m.snippet}</div>
        </li>
      ))}</ul>
    </section>
  );
}

export function EmailCard({ m, onClose }: { m: Msg; onClose: () => void }) {
  return (
    <section className="card email">
      <div className="card-h"><span className="tag">{name(m.from)} · {when(m.date)}</span><button className="x" onClick={onClose} aria-label="اقفل">✕</button></div>
      <h3>{m.subject}</h3>
      <p className="body">{m.text}</p>
    </section>
  );
}
