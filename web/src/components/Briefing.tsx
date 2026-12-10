type Rec = { kind: string; text: string };
const ICON: Record<string, string> = { conflict: '⚠', reply: '✉', overdue: '⏳', focus: '◎', next: '→' };

// The morning: what matters today, in order, each line backed by real data.
export function BriefingCard({ b, onClose }: { b: { weekday: string; date: string; recommendations: Rec[]; errors: string[] }; onClose: () => void }) {
  return (
    <section className="card briefing">
      <div className="card-h"><span className="tag">صباحك · {b.weekday} {b.date}</span><button className="x" onClick={onClose} aria-label="اقفل">✕</button></div>
      {b.recommendations.length ? <ol>{b.recommendations.map((r, i) => <li key={i} className={r.kind}><i>{ICON[r.kind] ?? '•'}</i>{r.text}</li>)}</ol> : <p className="muted">يومك رايق، مفيش حاجة مستعجلة.</p>}
      {b.errors.map((e, i) => <p key={i} className="tiny">{e}</p>)}
    </section>
  );
}
