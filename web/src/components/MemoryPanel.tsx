import { useEffect, useState } from 'react';

type M = { id: number; fact: string; category: string };

// What Faheem knows about you: visible, and deletable with one tap.
export function MemoryPanel({ live, onClose }: { live: { event: string; data: any }[]; onClose: () => void }) {
  const [items, setItems] = useState<M[]>([]);
  const [fact, setFact] = useState('');
  const load = () => fetch('/api/memory').then(r => r.json()).then(setItems);
  useEffect(() => { load(); }, []);
  useEffect(() => { const l = live.find(c => c.event === 'memory.list'); if (l) setItems(l.data); }, [live]);
  const del = async (id: number) => { await fetch(`/api/memory/${id}`, { method: 'DELETE' }); load(); };
  const add = async (e: React.FormEvent) => { e.preventDefault(); if (!fact.trim()) return; await fetch('/api/memory', { method: 'POST', body: JSON.stringify({ fact }) }); setFact(''); load(); };
  return (
    <aside className="drawer" aria-label="الذاكرة">
      <div className="drawer-h"><h2>فهيم فاكر إيه عنك</h2><button className="x" onClick={onClose} aria-label="اقفل">✕</button></div>
      <form onSubmit={add} className="mem-add"><input value={fact} onChange={e => setFact(e.target.value)} placeholder="ضيف حاجة يفتكرها…" /></form>
      {!items.length && <p className="muted">لسه مفيش. قوله «افتكر إن…»</p>}
      <ul className="mem">{items.map(m => (
        <li key={m.id}><span>{m.fact}</span>{m.category !== 'general' && <em>{m.category}</em>}<button onClick={() => del(m.id)} aria-label="انسى">انسى</button></li>
      ))}</ul>
    </aside>
  );
}
