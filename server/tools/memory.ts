import type { DB } from '../db.ts';
import { audit } from '../db.ts';
import { obj, str, type Tool } from './registry.ts';

export interface Memory { id: number; fact: string; category: string; created_at: string }

/** Fold common Arabic spelling variants so «القهوة» finds «قهوه» and «إيميل» finds «ايميل». */
export function foldAr(s: string) {
  return s.toLowerCase()
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s@.]/gu, ' ').replace(/\s+/g, ' ').trim();
}
const STOP = new Set(['ال', 'في', 'من', 'على', 'عن', 'انا', 'هو', 'هي', 'اللي', 'ايه', 'the', 'a', 'of', 'to', 'و', 'يا', 'بتاع', 'بتاعي']);
const words = (s: string) => foldAr(s).split(' ').map(w => w.replace(/^ال(?=\S{2,})/, '')).filter(w => w.length > 1 && !STOP.has(w));

export class MemoryStore {
  constructor(private db: DB) {}
  all(): Memory[] { return this.db.prepare('SELECT * FROM memory ORDER BY id DESC').all() as unknown as Memory[]; }
  add(fact: string, category = 'general'): Memory {
    const f = fact.trim();
    const dup = this.all().find(m => foldAr(m.fact) === foldAr(f));
    if (dup) return dup;
    const r = this.db.prepare('INSERT INTO memory (fact, category) VALUES (?, ?)').run(f, category || 'general');
    audit(this.db, 'memory.add', { id: r.lastInsertRowid });
    return this.db.prepare('SELECT * FROM memory WHERE id = ?').get(r.lastInsertRowid) as unknown as Memory;
  }
  remove(id: number) { const r = this.db.prepare('DELETE FROM memory WHERE id = ?').run(id); audit(this.db, 'memory.forget', { id }); return r.changes === 1; }
  search(q: string, limit = 8): Memory[] {
    const qs = words(q);
    if (!qs.length) return this.all().slice(0, limit);
    return this.all()
      .map(m => { const mw = words(m.fact + ' ' + m.category); const score = qs.filter(w => mw.some(x => x.includes(w) || w.includes(x))).length; return { m, score }; })
      .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map(x => x.m);
  }
  /** Compact text for the system prompt (most recent first, bounded). */
  promptText(max = 40) { return this.all().slice(0, max).map(m => `- ${m.fact}${m.category !== 'general' ? ` (${m.category})` : ''}`).join('\n'); }
}

export function memoryTools(store: MemoryStore, notify: () => void): Tool[] {
  return [
    {
      name: 'remember',
      description: 'احفظ معلومة أو تفضيل عن المستخدم عشان تفتكرها بعدين. استخدمها لما يقول «افتكر» أو يذكر تفضيل واضح ودائم.',
      parameters: obj({ fact: str('المعلومة بصيغة جملة واضحة، مثلًا: «بيحب الـ meetings بعد الضهر»'), category: str('preference | person | work | health | other') }, ['fact']),
      handler: async (a, ctx) => { const m = store.add(a.fact, a.category); notify(); ctx.ui('memory', { saved: m }); return { saved: true, id: m.id }; },
    },
    {
      name: 'recall',
      description: 'دوّر في ذاكرة المستخدم على حاجة (تفضيلات، ناس، معلومات).',
      parameters: obj({ query: str('كلمات البحث') }, ['query']),
      handler: async (a) => { const r = store.search(a.query); return r.length ? r.map(m => ({ id: m.id, fact: m.fact })) : { found: 0 }; },
    },
    {
      name: 'forget',
      description: 'امسح معلومة من الذاكرة لما المستخدم يطلب. لو مش عارف الرقم، استخدم recall الأول.',
      parameters: obj({ id: { type: 'number', description: 'رقم المعلومة' } }, ['id']),
      handler: async (a, ctx) => { const ok = store.remove(Number(a.id)); notify(); ctx.ui('memory', { forgot: a.id }); return { forgotten: ok }; },
    },
  ];
}
