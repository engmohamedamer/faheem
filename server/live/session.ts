import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai';
import type { WebSocket } from 'ws';
import { config, setting } from '../config.ts';

const debug = () => Boolean(setting('FAHEEM_DEBUG'));
import type { Registry } from '../tools/registry.ts';
import type { Approvals } from '../approvals.ts';

// One browser connection <-> one Gemini Live session.
// Browser -> server: binary = 16 kHz mono PCM16 mic audio; JSON = control messages.
// Server -> browser: binary = 24 kHz mono PCM16 voice; JSON = transcripts, state and UI events.

// What the user sees while Faheem works: one line per real tool call, in Egyptian Arabic.
export const STEP_LABEL: Record<string, string> = {
  calendar_day: 'بشوف الـ calendar', find_free_slots: 'بدوّر على وقت فاضي', email_search: 'بدوّر في الإيميلات', email_read: 'بقرا الإيميل',
  propose_actions: 'بجهّز اللي محتاج موافقتك', confirm_action: 'بنفّذ', cancel_action: 'بلغي', save_draft: 'بحفظ draft',
  remember: 'بحفظ في الذاكرة', recall: 'بفتكر', forget: 'بمسح من الذاكرة', development_status: 'بقرا حالة المشروع من YallaFlow',
  add_task: 'بضيف task', list_tasks: 'بشوف الـ tasks', complete_task: 'بقفل task', set_reminder: 'بظبط تذكير', briefing: 'بجهّز ملخص اليوم', open_tab: 'بفتح tab في المتصفح', web_search: 'بدوّر على النت',
};

export interface BridgeDeps {
  registry: Registry;
  approvals: Approvals;
  prompt: () => string;
  onUi?: (event: string, data: unknown) => void;
}

export class LiveBridge {
  private session?: Session;
  private handle?: string;
  private closed = false;
  private userBuf = '';
  private faheemBuf = '';
  private speaking = false;
  private voice: string;
  private reconnecting = false;
  private steps: { text: string; status: string }[] = [];
  /** Client content waits here until the server confirms setup; anything sent earlier would be dropped. */
  private ready = false;
  private queue: string[] = [];
  /** After a confirm_action refused because the user has not answered, Faheem stays quiet until the user speaks, types, or taps. */
  private holdUntilUser = false;

  constructor(private ws: WebSocket, private deps: BridgeDeps, opts: { voice?: string } = {}) {
    this.voice = opts.voice || config.voice;
  }

  private send(obj: unknown) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  ui = (event: string, data: unknown) => { this.send({ type: 'ui', event, data }); this.deps.onUi?.(event, data); };

  async start() {
    if (!config.geminiKey) { this.send({ type: 'error', message: 'GEMINI_API_KEY مش موجود (حطه في .env أو ~/.config/faheem/secrets.env)', ended: true }); return; }
    const ai = new GoogleGenAI({ apiKey: config.geminiKey, httpOptions: { apiVersion: 'v1beta' } });
    this.send({ type: 'state', state: 'connecting' });
    this.ready = false;
    this.session = await ai.live.connect({
      model: config.liveModel,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.voice } } },
        systemInstruction: this.deps.prompt(),
        tools: [{ functionDeclarations: this.deps.registry.declarations() as any }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        sessionResumption: this.handle ? { handle: this.handle } : {},
        contextWindowCompression: { slidingWindow: {} },
      },
      callbacks: {
        onopen: () => this.send({ type: 'state', state: 'listening', voice: this.voice, model: config.liveModel }),
        onmessage: (m) => { this.onMessage(m).catch(e => this.send({ type: 'error', message: String(e?.message ?? e) })); },
        onerror: (e: any) => this.send({ type: 'error', message: String(e?.message ?? 'live error') }),
        onclose: (e: any) => { if (debug()) console.log('[live] close', e?.code, e?.reason); if (!this.closed) this.reconnect(`closed ${e?.code ?? ''} ${e?.reason ?? ''}`); },
      },
    });
    this.flush();
  }

  private async reconnect(why: string) {
    if (this.reconnecting || this.closed) return;
    this.reconnecting = true;
    this.send({ type: 'state', state: 'reconnecting', why });
    try { this.session?.close(); } catch {}
    // a dropped Live socket is usually transient: retry with backoff before giving up
    for (let attempt = 1; attempt <= 4 && !this.closed; attempt++) {
      try { await this.start(); this.reconnecting = false; return; }
      catch (e: any) {
        if (attempt === 4) this.send({ type: 'error', message: 'إعادة الاتصال فشلت: ' + (e?.message ?? e), ended: true }); // ended: the page closes the mic
        else await new Promise(r => setTimeout(r, 500 * 2 ** attempt));
      }
    }
    this.reconnecting = false;
  }

  audio(pcm16k: Buffer) {
    this.session?.sendRealtimeInput({ audio: { data: pcm16k.toString('base64'), mimeType: 'audio/pcm;rate=16000' } });
  }

  text(t: string) {
    this.holdUntilUser = false;
    this.userBuf += t;
    this.flushUser();
    this.content(t);
  }

  /** Tell the model something that happened outside the conversation (e.g. a tap on the approval sheet). */
  notify(text: string) {
    this.holdUntilUser = false;
    this.content(`[تحديث من النظام، مش كلام المستخدم] ${text}`);
  }

  private content(text: string) {
    if (!this.ready || !this.session) { this.queue.push(text); if (debug()) console.log('[live] queued until setup', text.slice(0, 40)); return; }
    this.session.sendClientContent({ turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true });
  }

  /** The server confirms setup (often before connect() has even returned the session). */
  private markReady() {
    this.ready = true;
    this.flush();
  }

  /** Deliver what arrived while connecting, in order, once the session exists and setup is confirmed. */
  private flush() {
    if (!this.ready || !this.session || !this.queue.length) return;
    if (debug()) console.log('[live] setup complete, sending queued', this.queue.length);
    for (const t of this.queue.splice(0)) this.content(t);
  }

  private flushUser() {
    const t = this.userBuf.trim();
    if (t) { this.deps.approvals.heard(t); this.send({ type: 'transcript', who: 'user', text: t, final: true }); this.steps = []; }
    this.userBuf = '';
  }
  private flushFaheem() {
    const t = this.faheemBuf.trim();
    if (t) this.send({ type: 'transcript', who: 'faheem', text: t, final: true });
    this.faheemBuf = '';
  }

  private async onMessage(m: LiveServerMessage) {
    if (m.setupComplete) this.markReady();
    if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) this.handle = m.sessionResumptionUpdate.newHandle;
    if (m.goAway) { this.reconnect('goAway'); return; }
    const sc = m.serverContent;
    if (sc) {
      if (sc.inputTranscription?.text) {
        this.holdUntilUser = false;
        this.userBuf += sc.inputTranscription.text;
        this.send({ type: 'transcript', who: 'user', text: this.userBuf.trim(), final: false });
      }
      if (sc.interrupted) {
        this.flushFaheem();
        this.speaking = false;
        this.send({ type: 'interrupted' });
      }
      if (sc.outputTranscription?.text && !this.holdUntilUser) {
        if (this.userBuf) this.flushUser();
        this.faheemBuf += sc.outputTranscription.text;
        this.send({ type: 'transcript', who: 'faheem', text: this.faheemBuf.trim(), final: false });
      }
      for (const p of sc.modelTurn?.parts ?? []) {
        if (p.inlineData?.data && !this.holdUntilUser) {
          if (this.userBuf) this.flushUser();
          if (!this.speaking) { this.speaking = true; this.send({ type: 'state', state: 'speaking' }); }
          if (this.ws.readyState === 1) this.ws.send(Buffer.from(p.inlineData.data, 'base64'));
        }
      }
      if (sc.turnComplete) {
        this.flushUser();
        this.flushFaheem();
        this.speaking = false;
        this.send({ type: 'state', state: 'listening' });
      }
    }
    if (debug() && (m.toolCall || m.toolCallCancellation)) console.log('[live]', JSON.stringify(m.toolCall ?? m.toolCallCancellation).slice(0, 300));
    if (m.toolCall?.functionCalls?.length) {
      this.flushUser(); // the user's own words must be recorded before any confirm_action is checked
      this.send({ type: 'state', state: 'thinking' });
      const responses = [];
      for (const fc of m.toolCall.functionCalls) {
        this.send({ type: 'tool', name: fc.name, args: fc.args });
        const step = { text: STEP_LABEL[fc.name!] ?? fc.name!, status: 'active' };
        this.steps.push(step); this.ui('plan', { steps: this.steps });
        const result = await this.deps.registry.call(fc.name!, fc.args, { ui: this.ui });
        if (debug()) console.log('[tool]', fc.name, JSON.stringify(fc.args), '->', JSON.stringify(result).slice(0, 600));
        if ((result as any)?.await_user) this.holdUntilUser = true;
        step.status = (result as any)?.await_user ? 'waiting' : (result as any)?.error || (result as any)?.results?.some?.((x: any) => !x.ok) ? 'failed' : 'done';
        this.ui('plan', { steps: this.steps });
        this.send({ type: 'tool.done', name: fc.name, ok: step.status === 'done' });
        // silent (non-blocking) tools add their result quietly; a failure is still spoken once Faheem is idle
        const sched = this.deps.registry.isSilent(fc.name!) ? { scheduling: (result as any)?.error ? 'WHEN_IDLE' : 'SILENT' } : {};
        responses.push({ id: fc.id, name: fc.name, response: { output: result, ...sched } });
      }
      this.session?.sendToolResponse({ functionResponses: responses });
    }
  }

  close() { this.closed = true; try { this.session?.close(); } catch {} }
}
