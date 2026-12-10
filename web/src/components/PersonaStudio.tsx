import { useEffect, useRef, useState } from 'react';

type Style = 'calm' | 'playful' | 'formal';
type Persona = { voice: string; style: Style; userName: string; never: string[] };

const STYLES: { k: Style; ar: string; hint: string }[] = [
  { k: 'calm', ar: 'هادي', hint: 'صاحب شاطر ودافي، ردود قصيرة' },
  { k: 'playful', ar: 'مرح', hint: 'نفس الكلام بهزار خفيف' },
  { k: 'formal', ar: 'رسمي', hint: 'مصري مهذب بـ«حضرتك»' },
];
const MAX_RULES = 20, MAX_RULE = 200;

// «استوديو الشخصية»: the voice (with a sample you can hear first), the speaking style, your name, and what
// Faheem must never do. Saved on the server; applied from the next conversation.
export function PersonaStudio({ voices, live, onSaved, onClose }: { voices: string[]; live: boolean; onSaved: () => void; onClose: () => void }) {
  const [p, setP] = useState<Persona | null>(null);
  const [rules, setRules] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState<null | 'now' | 'next'>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);

  useEffect(() => { fetch('/api/persona').then(r => r.json()).then((x: Persona) => { setP(x); setRules(x.never.join('\n')); }); return () => player.current?.pause(); }, []);
  if (!p) return null;
  const set = (patch: Partial<Persona>) => { setP({ ...p, ...patch }); setSaved(null); };
  const lines = rules.split('\n').map(r => r.trim()).filter(Boolean);
  const tooMany = lines.length > MAX_RULES, tooLong = lines.some(r => r.length > MAX_RULE);

  // the first «اسمع» for a voice makes its sample (once, on the server); later plays come from disk
  const listen = async (v: string) => {
    player.current?.pause(); setErrors([]);
    if (playing === v) { setPlaying(null); return; }
    setLoading(v);
    try {
      const r = await fetch(`/api/voices/${encodeURIComponent(v)}/sample`);
      if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error ?? 'العينة مش متاحة'); }
      const url = URL.createObjectURL(await r.blob());
      const a = new Audio(url); player.current = a;
      a.onended = () => { setPlaying(null); URL.revokeObjectURL(url); };
      await a.play(); setPlaying(v);
    } catch (e: any) { setErrors([e?.message ?? String(e)]); setPlaying(null); }
    finally { setLoading(null); }
  };

  const save = async () => {
    const r = await fetch('/api/persona', { method: 'PUT', body: JSON.stringify({ ...p, never: lines }) });
    const x = await r.json();
    if (!r.ok) { setErrors(x.errors ?? ['الحفظ فشل']); return; }
    setErrors([]); setP(x); setRules(x.never.join('\n')); setSaved(live ? 'next' : 'now'); onSaved();
  };

  return (
    <div className="studio" role="dialog" aria-label="استوديو الشخصية">
      <div className="studio-in">
        <header className="drawer-h"><h2>استوديو الشخصية</h2><button className="x" onClick={onClose} aria-label="اقفل">✕</button></header>

        <section className="st-sec">
          <h3>صوت فهيم</h3>
          <div className="voices">
            {voices.map(v => (
              <div key={v} className={`vc ${p.voice === v ? 'on' : ''}`}>
                <button className="pick" onClick={() => set({ voice: v })} aria-pressed={p.voice === v}><span className="ltr">{v}</span>{p.voice === v && <b>✓</b>}</button>
                <button className="ghost sm" onClick={() => listen(v)} disabled={loading !== null && loading !== v}>{loading === v ? 'بيجهز…' : playing === v ? 'وقّف' : 'اسمع'}</button>
              </div>
            ))}
          </div>
          <small className="tiny">أول مرة تسمع صوت بتتعمل له عينة قصيرة وتتحفظ، وبعد كده بتتسمع من غير تكلفة.</small>
        </section>

        <section className="st-sec">
          <h3>طريقة كلامه</h3>
          <div className="chips" role="radiogroup">
            {STYLES.map(s => (
              <button key={s.k} role="radio" aria-checked={p.style === s.k} className={`chip ${p.style === s.k ? 'on' : ''}`} onClick={() => set({ style: s.k })}>
                {s.ar}<small>{s.hint}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="st-sec">
          <h3>يناديك بإيه</h3>
          <input className="st-in" value={p.userName} maxLength={40} onChange={e => set({ userName: e.target.value })} placeholder="سيبها فاضية لو مش عايزه يستخدم اسم" />
        </section>

        <section className="st-sec">
          <h3>حاجات فهيم عمره ما يعملها</h3>
          <textarea className="st-in" rows={5} value={rules} onChange={e => { setRules(e.target.value); setSaved(null); }} placeholder={'كل قاعدة في سطر، مثلًا:\nمتبعتش إيميل لمديري من غير ما تقرالي النص كله'} />
          <small className={`tiny ${tooMany || tooLong ? 'bad' : ''}`}>{lines.length}/{MAX_RULES} قاعدة، كل واحدة لحد {MAX_RULE} حرف. دي قيود زيادة بس: الموافقة على أي فعل ليه أثر بتفضل زي ما هي.</small>
        </section>

        {errors.length > 0 && <div className="st-err">{errors.map((e, i) => <div key={i}>{e}</div>)}</div>}
        <footer className="st-foot">
          <button className="mic" onClick={save} disabled={tooMany || tooLong}>احفظ</button>
          {saved === 'next' && <span className="st-ok">اتحفظ. هيتطبق من المحادثة الجاية.</span>}
          {saved === 'now' && <span className="st-ok">اتحفظ. هيتطبق أول ما تكلمه.</span>}
        </footer>
      </div>
    </div>
  );
}
