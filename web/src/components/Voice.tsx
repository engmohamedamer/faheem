import { useEffect, useRef } from 'react';
import type { AudioEngine } from '../audio/engine';
import type { State } from '../useFaheem';

// The drawn voice: a calm line that breathes while listening and moves with Faheem's real output level.
export function Voice({ audio, state }: { audio: React.RefObject<AudioEngine | null>; state: State }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const st = useRef(state); st.current = state;
  useEffect(() => {
    const c = ref.current!; const g = c.getContext('2d')!;
    let raf = 0; let t = 0; let lv = 0;
    const draw = () => {
      const dpr = devicePixelRatio || 1; const w = c.clientWidth, h = c.clientHeight;
      if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const a = audio.current?.level;
      const target = st.current === 'speaking' ? (a?.voice ?? 0) * 1.6 : st.current === 'listening' ? (a?.mic ?? 0) * 0.9 : st.current === 'thinking' ? 0.12 : 0.02;
      lv += (Math.min(1, target) - lv) * 0.18; t += st.current === 'thinking' ? 0.09 : 0.04;
      const color = st.current === 'speaking' ? '#ffb547' : st.current === 'listening' ? '#eef1f6' : '#3a4560';
      for (let k = 0; k < 3; k++) {
        g.beginPath(); g.lineWidth = k === 0 ? 2.4 : 1.2; g.strokeStyle = color; g.globalAlpha = k === 0 ? 1 : 0.35;
        for (let x = 0; x <= w; x += 3) {
          const p = x / w; const env = Math.sin(Math.PI * p) ** 2;
          const y = h / 2 + env * (6 + lv * h * 0.42) * Math.sin(p * (9 + k * 3) + t * (1.4 + k * 0.5) + k) * (k === 0 ? 1 : 0.6);
          x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
        }
        g.stroke();
      }
      g.globalAlpha = 1; raf = requestAnimationFrame(draw);
    };
    draw(); return () => cancelAnimationFrame(raf);
  }, [audio]);
  return <canvas ref={ref} className="voice" aria-hidden />;
}
