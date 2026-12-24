import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Settings come from three places. The first one that sets a key wins:
//   1. environment variables
//   2. .env in the project root (git-ignored)
//   3. ~/.config/faheem/secrets.env (mode 600), outside the repository
// The files are read here only; their values are never copied into process.env
// (so child processes do not inherit keys) and never sent to the browser.
export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadEnvFile(file: string): Record<string, string> {
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const v = m[2].replace(/^(["'])(.*)\1$/, '$2');
    // KEY= with no value means "not set here", so a copied .env.example never blanks the home file
    if (v !== '') out[m[1]] = v;
  }
  return out;
}

const projectEnv = loadEnvFile(path.join(PROJECT_ROOT, '.env'));
const early = (k: string) => process.env[k] ?? projectEnv[k];
const CONFIG_DIR = early('FAHEEM_CONFIG_DIR') || path.join(homedir(), '.config', 'faheem');
const DATA_DIR = early('FAHEEM_DATA_DIR') || path.join(homedir(), '.local', 'share', 'faheem');
const homeEnv = loadEnvFile(path.join(CONFIG_DIR, 'secrets.env'));

/** The first layer that defines k wins; an empty value still counts as set. */
export function pick(k: string, d: string, layers: Record<string, string | undefined>[]): string {
  for (const l of layers) if (l[k] !== undefined) return l[k]!;
  return d;
}

/** One setting, by precedence: environment > project .env > ~/.config/faheem/secrets.env > default. */
export function setting(k: string, d = ''): string {
  return pick(k, d, [process.env, projectEnv, homeEnv]);
}
const get = setting;

export const VOICES = ['Puck', 'Charon', 'Fenrir', 'Orus', 'Kore', 'Aoede', 'Leda', 'Zephyr'] as const;

export const config = {
  port: Number(get('FAHEEM_PORT', '4700')),
  configDir: CONFIG_DIR,
  dataDir: DATA_DIR,
  geminiKey: get('GEMINI_API_KEY'),
  liveModel: get('FAHEEM_LIVE_MODEL', 'gemini-4-live'),
  textModel: get('FAHEEM_TEXT_MODEL', 'gemini-3.5-flash'),
  searchModel: get('FAHEEM_SEARCH_MODEL') || 'gemini-2.5-flash-native-audio-latest',
  voice: get('FAHEEM_VOICE', 'Puck'),
  // Empty by default: Faheem then talks to you without a name (see live/persona.ts).
  userName: get('FAHEEM_USER_NAME').trim(),
  timeZone: get('FAHEEM_TZ', 'Africa/Cairo'),
  googleClientId: get('GOOGLE_CLIENT_ID'),
  googleClientSecret: get('GOOGLE_CLIENT_SECRET'),
  telegramToken: get('TELEGRAM_BOT_TOKEN'),
  telegramChatId: get('TELEGRAM_CHAT_ID'),
  // Optional safety net while filming: if set, email can only be sent to these addresses.
  safeRecipients: get('FAHEEM_SAFE_RECIPIENTS').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  // The project whose YallaFlow state the read-only development_status tool reports. Default: this repository.
  yallaflowProject: get('FAHEEM_YALLAFLOW_PROJECT', PROJECT_ROOT),
};

export function ensureDirs() {
  for (const d of [CONFIG_DIR, DATA_DIR]) if (!existsSync(d)) mkdirSync(d, { recursive: true, mode: 0o700 });
}
