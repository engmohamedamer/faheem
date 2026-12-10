import { config, VOICES } from './config.ts';
import { getSetting, setSetting, audit, type DB } from './db.ts';

// «استوديو الشخصية»: who Faheem is for this user. Saved locally (settings table, key `persona`) and read
// when each Live session starts, so a change applies from the next conversation.

export const STYLES = ['calm', 'playful', 'formal'] as const;
export type Style = typeof STYLES[number];
export const MAX_RULES = 20;
export const MAX_RULE_CHARS = 200;
export const MAX_NAME_CHARS = 40;

export interface PersonaSettings {
  voice: string;
  style: Style;
  /** what Faheem calls the user; empty = fall back to FAHEEM_USER_NAME */
  userName: string;
  /** things Faheem must never do, one rule each, written by the user */
  never: string[];
}

export const defaultPersona = (): PersonaSettings => ({
  voice: (VOICES as readonly string[]).includes(config.voice) ? config.voice : VOICES[0],
  style: 'calm',
  userName: '',
  never: [],
});

const KEY = 'persona';

/** Clean and check user input. Returns the settings to store, or the reasons it was refused. */
export function validatePersona(input: any): { ok: true; value: PersonaSettings } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const voice = String(input?.voice ?? '');
  if (!(VOICES as readonly string[]).includes(voice)) errors.push('الصوت ده مش من أصوات فهيم.');
  const style = String(input?.style ?? '') as Style;
  if (!STYLES.includes(style)) errors.push('طريقة الكلام لازم تكون هادي أو مرح أو رسمي.');
  const userName = String(input?.userName ?? '').replace(/\s+/g, ' ').trim();
  if (userName.length > MAX_NAME_CHARS) errors.push(`الاسم لازم يبقى ${MAX_NAME_CHARS} حرف أو أقل.`);
  const raw: unknown[] = Array.isArray(input?.never) ? input.never : typeof input?.never === 'string' ? input.never.split(/\r?\n/) : [];
  const never = raw.map(r => String(r ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (never.length > MAX_RULES) errors.push(`الممنوعات لحد ${MAX_RULES} قاعدة بس.`);
  const long = never.findIndex(r => r.length > MAX_RULE_CHARS);
  if (long >= 0) errors.push(`القاعدة رقم ${long + 1} أطول من ${MAX_RULE_CHARS} حرف.`);
  return errors.length ? { ok: false, errors } : { ok: true, value: { voice, style, userName, never } };
}

/** The saved settings; anything missing or unreadable falls back to the defaults. */
export function loadPersona(db: DB): PersonaSettings {
  const d = defaultPersona();
  const raw = getSetting(db, KEY);
  if (!raw) return d;
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { return d; }
  const v = validatePersona({ ...d, ...parsed });
  return v.ok ? v.value : d;
}

export function savePersona(db: DB, input: any) {
  const v = validatePersona(input);
  if (!v.ok) return v;
  setSetting(db, KEY, JSON.stringify(v.value));
  audit(db, 'persona.saved', { voice: v.value.voice, style: v.value.style, rules: v.value.never.length });
  return v;
}

/** The name Faheem uses: the Studio's, else FAHEEM_USER_NAME, else none. */
export const effectiveUserName = (p: Pick<PersonaSettings, 'userName'>) => p.userName.trim() || config.userName;
