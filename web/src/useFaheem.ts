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
      else if (m.type === 'error') setError(m.message);
      else if (m.type === 'ui') {
        if (m.event === 'plan') setPlan(m.data);
        else if (m.event === 'action') setActions(a => ({ ...a, [m.data.id]: m.data }));
        else setCards(c => [...c.filter(x => x.event !== m.event), { event: m.event, data: m.data, at: Date.now() }].slice(-8));
      }
    };
    s.onclose = () => { setState('idle'); };
    ws.current = s;
    return s;
  }, []);

  useEffect(() => { connect(); return () => ws.current?.close(); }, [connect]);

  const start = useCallback(async () => {
    setError(null);
    const s = connect();
    if (s.readyState !== 1) await new Promise(r => s.addEventListener('open', r, { once: true }));
    const a = new AudioEngine();
    a.onChunk = (pcm) => { if (s.readyState === 1) s.send(pcm); };
    try { await a.start(); } catch (e: any) { setError('مفيش إذن للمايك: ' + (e?.message ?? e)); return; }
    audio.current = a;
    s.send(JSON.stringify({ type: 'start' })); // the voice comes from «استوديو الشخصية» on the server
  }, [connect]);

  const stop = useCallback(() => { ws.current?.send(JSON.stringify({ type: 'stop' })); audio.current?.stop(); audio.current = null; setState('idle'); }, []);
  const say = useCallback((text: string) => ws.current?.send(JSON.stringify({ type: 'text', text })), []);
  const toggleMute = useCallback(() => setMuted(m => { const v = !m; if (audio.current) audio.current.muted = v; return v; }), []);
  const decide = useCallback(async (id: string, verb: 'approve' | 'reject') => {
    const r = await fetch(`/api/actions/${id}/${verb}`, { method: 'POST' }).then(r => r.json());
    if (!r.ok && r.error) setError(r.error);
  }, []);

  return { state, turns, plan, actions, cards, error, tool, muted, audio, start, stop, say, toggleMute, decide, setError };
}
