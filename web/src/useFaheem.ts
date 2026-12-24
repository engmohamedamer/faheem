import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioEngine } from './audio/engine';

export type Turn = { id: number; who: 'user' | 'faheem'; text: string; final: boolean };
export type Plan = { title?: string; steps: { text: string; status: string }[] };
export type ActionCard = { id: string; kind: string; summary: string; payload: any; status: string; decided_by?: string; result?: string };
export type State = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'reconnecting';

export function useFaheem() {
  const [state, setState] = useState<State>('idle');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [actions, setActions] = useState<Record<string, ActionCard>>({});
  const [cards, setCards] = useState<{ event: string; data: any; at: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tool, setTool] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const ws = useRef<WebSocket | null>(null);
  const audio = useRef<AudioEngine | null>(null);
  const nextId = useRef(1);

  const upsertTurn = (who: Turn['who'], text: string, final: boolean) => setTurns(ts => {
    const last = ts[ts.length - 1];
    if (last && last.who === who && !last.final) return [...ts.slice(0, -1), { ...last, text, final }];
    return [...ts.slice(-30), { id: nextId.current++, who, text, final }];
  });

  /** The only way a mic is let go: whenever the page shows it closed, it must really be closed. */
  const release = useCallback(() => {
    const open = Boolean(audio.current);
    audio.current?.stop(); audio.current = null;
    setMuted(false); setState('idle');
    return open;
  }, []);

  const connect = useCallback(() => {
    if (ws.current && ws.current.readyState <= 1) return ws.current;
    const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`);
    s.binaryType = 'arraybuffer';
    s.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) { audio.current?.play(e.data); return; }
      const m = JSON.parse(e.data);
      if (m.type === 'state') { setState(m.state); if (m.state === 'listening') setTool(null); }
      else if (m.type === 'transcript') upsertTurn(m.who, m.text, m.final);
      else if (m.type === 'interrupted') audio.current?.flush();
      else if (m.type === 'tool') setTool(m.name);
      else if (m.type === 'error') { setError(m.message); if (m.ended) release(); }
      else if (m.type === 'ui') {
        if (m.event === 'plan') setPlan(m.data);
        else if (m.event === 'action') setActions(a => ({ ...a, [m.data.id]: m.data }));
        else setCards(c => [...c.filter(x => x.event !== m.event), { event: m.event, data: m.data, at: Date.now() }].slice(-8));
      }
    };
    s.onclose = () => { if (ws.current === s && release()) setError('الاتصال بالسيرفر اتقطع، فقفلت المايك. دوس «كلّم فهيم» تاني.'); };
    ws.current = s;
    return s;
  }, [release]);

  useEffect(() => { connect(); return () => { const s = ws.current; ws.current = null; s?.close(); release(); }; }, [connect, release]);

  const start = useCallback(async () => {
    if (audio.current) return; // already open or opening: a second mic would escape mute and stop
    setError(null);
    const a = new AudioEngine();
    audio.current = a;
    setMuted(false); setState('connecting');
    const s = connect();
    if (s.readyState !== 1) await new Promise(r => s.addEventListener('open', r, { once: true }));
    a.onChunk = (pcm) => { if (s.readyState === 1) s.send(pcm); };
    if (audio.current !== a) return; // stopped while connecting
    try { if (!await a.start()) return; }
    catch (e: any) { a.stop(); if (audio.current === a) { release(); setError('مفيش إذن للمايك: ' + (e?.message ?? e)); } return; }
    s.send(JSON.stringify({ type: 'start' })); // the voice comes from «استوديو الشخصية» on the server
  }, [connect, release]);

  const stop = useCallback(() => { release(); if (ws.current?.readyState === 1) ws.current.send(JSON.stringify({ type: 'stop' })); }, [release]);
  const say = useCallback((text: string) => ws.current?.send(JSON.stringify({ type: 'text', text })), []);
  const toggleMute = useCallback(() => setMuted(m => { const v = !m; if (audio.current) audio.current.muted = v; return v; }), []);
  const decide = useCallback(async (id: string, verb: 'approve' | 'reject') => {
    const r = await fetch(`/api/actions/${id}/${verb}`, { method: 'POST' }).then(r => r.json());
    if (!r.ok && r.error) setError(r.error);
  }, []);

  return { state, turns, plan, actions, cards, error, tool, muted, audio, start, stop, say, toggleMute, decide, setError };
}
