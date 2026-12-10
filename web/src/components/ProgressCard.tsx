type Item = { id: string; title: string; stage: string; completion: number };
type P = { project: string; completion: number; done: Item[]; inProgress: Item[]; waiting: Item[]; notStarted: Item[]; commits: { hash: string; subject: string; when: string }[] };

// «وصلنا لفين؟» — Faheem's own development, read live from YallaFlow.
export function ProgressCard({ p, onClose }: { p: P; onClose: () => void }) {
  const groups: [string, Item[], string][] = [['خلص', p.done, 'done'], ['شغالين فيه', p.inProgress, 'active'], ['مستني قرارك', p.waiting, 'wait'], ['لسه', p.notStarted, 'todo']];
  return (
    <section className="card progress">
      <div className="card-h"><span className="tag">YallaFlow · {p.project}</span><button className="x" onClick={onClose} aria-label="اقفل">✕</button></div>
      <div className="pct"><b>{p.completion}%</b><div className="bar"><i style={{ width: `${p.completion}%` }} /></div></div>
      {groups.filter(g => g[1].length).map(([label, items, cls]) => (
        <div key={cls} className={`grp ${cls}`}>
          <h4>{label} <small>{items.length}</small></h4>
          <ul>{items.map(i => <li key={i.id}><span className="ltr">{i.title}</span>{cls === 'active' && <em>{i.stage}</em>}</li>)}</ul>
        </div>
      ))}
      {p.commits.length > 0 && <div className="commits">{p.commits.slice(0, 3).map(c => <div key={c.hash} className="ltr"><code>{c.hash}</code> {c.subject} <small>{c.when}</small></div>)}</div>}
    </section>
  );
}
