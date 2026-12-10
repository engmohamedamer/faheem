import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config, ensureDirs } from '../config.ts';

// Installed-app OAuth (loopback redirect + PKCE). The refresh token is stored only on this machine,
// in <FAHEEM_CONFIG_DIR>/google-token.json (default ~/.config/faheem, mode 600). Nothing about it ever reaches the browser.

export const SCOPES = [
  'openid', 'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
];

export type Fetch = typeof fetch;
interface Token { access_token: string; refresh_token?: string; expires_at: number; scope?: string; email?: string }

export class GoogleAuth {
  private pending = new Map<string, string>(); // state -> PKCE verifier
  private token?: Token;
  constructor(private f: Fetch = fetch, private file = path.join(config.configDir, 'google-token.json'), private redirect = `http://127.0.0.1:${config.port}/auth/google/callback`) {
    if (existsSync(file)) { try { this.token = JSON.parse(readFileSync(file, 'utf8')); } catch {} }
  }

  get configured() { return Boolean(config.googleClientId && config.googleClientSecret); }
  get connected() { return Boolean(this.token?.refresh_token); }
  get email() { return this.token?.email; }

  startUrl() {
    if (!this.configured) throw new Error('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing (set them in .env or ~/.config/faheem/secrets.env)');
    const state = randomBytes(16).toString('hex');
    const verifier = randomBytes(32).toString('base64url');
    this.pending.set(state, verifier);
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const q = new URLSearchParams({
      client_id: config.googleClientId, redirect_uri: this.redirect, response_type: 'code', scope: SCOPES.join(' '),
      access_type: 'offline', prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }

  async callback(code: string, state: string) {
    const verifier = this.pending.get(state);
    if (!verifier) throw new Error('unknown or expired OAuth state');
    this.pending.delete(state);
    const r = await this.f('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: config.googleClientId, client_secret: config.googleClientSecret, redirect_uri: this.redirect, grant_type: 'authorization_code', code_verifier: verifier }),
    });
    const j: any = await r.json();
    if (!r.ok) throw new Error(`token exchange failed: ${j.error_description ?? j.error ?? r.status}`);
    const email = j.id_token ? JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString()).email : undefined;
    this.save({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in - 60) * 1000, scope: j.scope, email });
    return email;
  }

  async accessToken(): Promise<string> {
    if (!this.token?.refresh_token) throw new NotConnected();
    if (this.token.access_token && Date.now() < this.token.expires_at) return this.token.access_token;
    const r = await this.f('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: config.googleClientId, client_secret: config.googleClientSecret, refresh_token: this.token.refresh_token, grant_type: 'refresh_token' }),
    });
    const j: any = await r.json();
    if (!r.ok) {
      if (j.error === 'invalid_grant') { this.disconnect(); throw new NotConnected('Google انتهت صلاحية الربط؛ محتاج يتوصل تاني من الصفحة.'); }
      throw new Error(`token refresh failed: ${j.error ?? r.status}`);
    }
    this.save({ ...this.token, access_token: j.access_token, expires_at: Date.now() + (j.expires_in - 60) * 1000 });
    return j.access_token;
  }

  /** Authorized JSON call to a Google API. */
  async api(url: string, init: RequestInit = {}): Promise<any> {
    const token = await this.accessToken();
    const r = await this.f(url, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });
    if (r.status === 204) return {};
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Google API ${r.status}: ${j.error?.message ?? r.statusText}`);
    return j;
  }

  disconnect() { this.token = undefined; if (existsSync(this.file)) rmSync(this.file); }

  private save(t: Token) {
    ensureDirs();
    this.token = t;
    writeFileSync(this.file, JSON.stringify(t), { mode: 0o600 });
    chmodSync(this.file, 0o600);
  }
}

export class NotConnected extends Error {
  constructor(msg = 'Google مش متوصل لسه. اربطه من زرار «اربط Google» في الصفحة.') { super(msg); }
}
