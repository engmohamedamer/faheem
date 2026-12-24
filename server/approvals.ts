import { randomBytes } from 'node:crypto';
import { audit, type DB } from './db.ts';

// Every consequential external action (send email, create / move / cancel an event) is first PROPOSED.
// It runs only after the user approves it: a tap on the approval sheet, or the user's OWN spoken words
// after the proposal. The model can ask to confirm, but it cannot approve by itself: the server checks
// what the user actually said (input transcription) since the proposal was shown.

export interface Action { id: string; kind: string; summary: string; payload: any; status: string; created_at: number; decided_by?: string; evidence?: string; result?: string }
/** approveByVoice refusal: the user has not answered the proposal yet, so Faheem must wait in silence. */
export const AWAITING_USER = 'awaiting_user';

export type Executor = (payload: any) => Promise<{ summary: string; link?: string; data?: any }>;

const YES = ['ابعت', 'ابعته', 'ابعتها', 'ابعتهم', 'احجز', 'احجزه', 'احجزها', 'اعمل', 'اعمله', 'اعملها', 'نفذ', 'نفّذ', 'أيوه', 'ايوه', 'أيوة', 'ايوة', 'آه', 'اه', 'تمام', 'ماشي', 'موافق', 'اكيد', 'أكيد', 'يلا', 'ياله', 'اوكي', 'أوكي', 'ok', 'okay', 'yes', 'send', 'go', 'confirm', 'الغيه', 'الغيها', 'الغي', 'إلغي', 'أجله', 'أجلها', 'اجله', 'اجلها', 'انقله', 'انقلها', 'زي ما قلت', 'تمام كده', 'خلاص'];
const NO = ['لا', 'لأ', 'مش', 'متبعتش', 'ماتبعتش', 'استنى', 'استني', 'بلاش', 'الغي الإيميل', 'no', 'stop', 'wait', 'cancel that', 'عدل', 'عدّل', 'غير', 'غيّر'];

const norm = (s: string) => s.toLowerCase().replace(/[ًٌٍَُِّْـ]/g, '').replace(/[.,،!؟?]/g, ' ').replace(/\s+/g, ' ').trim();
const hasWord = (text: string, words: string[]) => { const t = ` ${norm(text)} `; return words.some(w => t.includes(` ${norm(w)} `)); };

/** Did the user clearly say yes (and not no) in the given utterance(s)? */
export function spokenApproval(utterances: string[], extraYes: string[] = []): { ok: boolean; evidence: string } {
  const text = utterances.join(' ').trim();
  if (!text) return { ok: false, evidence: '' };
  if (hasWord(text, NO) && !hasWord(text, ['تمام', 'ابعت', 'ابعته', 'احجز', 'احجزه', 'أيوه', 'ايوه', 'موافق'])) return { ok: false, evidence: text };
  return { ok: hasWord(text, [...YES, ...extraYes]), evidence: text };
}

export class Approvals {
  private executors = new Map<string, Executor>();
  private yesWords = new Map<string, string[]>();
  private userSpeech: { at: number; text: string }[] = [];
  constructor(private db: DB, private onChange: (a: Action) => void = () => {}) {}

  /** yes: extra words that approve this kind only («افتحه» opens a tab but must never send an email) */
  register(kind: string, ex: Executor, yes: string[] = []) { this.executors.set(kind, ex); this.yesWords.set(kind, yes); }

  /** Called with every finished user utterance (from the Live input transcription). */
  heard(text: string, at = Date.now()) {
    if (text.trim()) this.userSpeech.push({ at, text: text.trim() });
    if (this.userSpeech.length > 50) this.userSpeech.shift();
  }

  propose(kind: string, summary: string, payload: any): Action {
    if (!this.executors.has(kind)) throw new Error(`unknown action kind ${kind}`);
    const a: Action = { id: 'A-' + randomBytes(3).toString('hex'), kind, summary, payload, status: 'pending', created_at: Date.now() };
    this.db.prepare('INSERT INTO actions (id, kind, summary, payload, status, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(a.id, kind, summary, JSON.stringify(payload), 'pending', a.created_at);
    audit(this.db, 'action.proposed', { id: a.id, kind, summary });
    this.onChange(a);
    return a;
  }

  get(id: string): Action | undefined {
    const r = this.db.prepare('SELECT * FROM actions WHERE id = ?').get(id) as any;
    return r ? { ...r, payload: JSON.parse(r.payload) } : undefined;
  }

  pending(): Action[] {
    return (this.db.prepare("SELECT * FROM actions WHERE status = 'pending' ORDER BY created_at").all() as any[]).map(r => ({ ...r, payload: JSON.parse(r.payload) }));
  }

  /** Voice path: approve only if the user's own words after the proposal say yes. */
  async approveByVoice(id: string) {
    const a = this.get(id);
    if (!a) return { ok: false, error: 'مفيش action بالرقم ده.' };
    if (a.status !== 'pending') return { ok: false, error: `الـ action ده حالته ${a.status}.` };
    const said = this.userSpeech.filter(u => u.at >= a.created_at).map(u => u.text);
    const v = spokenApproval(said.slice(-2), this.yesWords.get(a.kind));
    // The question was already asked with the proposal: telling the model to ask again made it repeat the
    // proposal in a loop. The refusal tells it to stay quiet, and the Live bridge mutes it until the user speaks.
    if (!v.ok) return { ok: false, code: AWAITING_USER, error: 'المستخدم لسه ما وافقش بصوته بعد الاقتراح. إنت سألته خلاص: متكررش الاقتراح ولا السؤال ومتقولش حاجة، استنى رده.', heard: v.evidence };
    return this.execute(a, 'voice', v.evidence);
  }

  async approveByUi(id: string) {
    const a = this.get(id);
    if (!a || a.status !== 'pending') return { ok: false, error: 'not pending' };
    return this.execute(a, 'ui', 'tap');
  }

  reject(id: string, by = 'ui') {
    const a = this.get(id);
    if (!a || a.status !== 'pending') return false;
    this.db.prepare("UPDATE actions SET status = 'rejected', decided_by = ? WHERE id = ?").run(by, id);
    audit(this.db, 'action.rejected', { id, by });
    this.onChange({ ...a, status: 'rejected', decided_by: by });
    return true;
  }

  private async execute(a: Action, by: string, evidence: string) {
    // claim it first so a double tap or a repeated tool call can never run it twice
    const claimed = this.db.prepare("UPDATE actions SET status = 'running', decided_by = ?, evidence = ? WHERE id = ? AND status = 'pending'").run(by, evidence, a.id);
    if (claimed.changes !== 1) return { ok: false, error: 'already handled' };
    try {
      const r = await this.executors.get(a.kind)!(a.payload);
      this.db.prepare("UPDATE actions SET status = 'executed', result = ? WHERE id = ?").run(JSON.stringify(r), a.id);
      audit(this.db, 'action.executed', { id: a.id, by, evidence, result: r.summary });
      const done = { ...a, status: 'executed', decided_by: by, evidence, result: JSON.stringify(r) };
      this.onChange(done);
      return { ok: true, result: r };
    } catch (e: any) {
      this.db.prepare("UPDATE actions SET status = 'failed', result = ? WHERE id = ?").run(String(e?.message ?? e), a.id);
      audit(this.db, 'action.failed', { id: a.id, error: String(e?.message ?? e) });
      this.onChange({ ...a, status: 'failed', result: String(e?.message ?? e) });
      return { ok: false, error: String(e?.message ?? e) };
    }
  }
}
