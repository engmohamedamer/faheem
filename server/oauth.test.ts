import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { config } from './config.ts';
import { GoogleAuth, NotConnected } from './google/oauth.ts';

test('OAuth: PKCE start URL, code exchange, token saved with mode 600, refresh', async () => {
  Object.assign(config, { googleClientId: 'cid.apps.googleusercontent.com', googleClientSecret: 'shh' });
  const bodies: URLSearchParams[] = [];
  const idToken = `x.${Buffer.from(JSON.stringify({ email: 'faheem.user@example.com' })).toString('base64url')}.y`;
  const f = (async (_u: any, init: any) => {
    const b = new URLSearchParams(init.body); bodies.push(b);
    return new Response(JSON.stringify(b.get('grant_type') === 'authorization_code'
      ? { access_token: 'a1', refresh_token: 'r1', expires_in: 3600, id_token: idToken }
      : { access_token: 'a2', expires_in: 3600 }), { status: 200 });
  }) as typeof fetch;
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'faheem-oauth-')), 'google-token.json');
  const g = new GoogleAuth(f, file, 'http://127.0.0.1:4700/auth/google/callback');
  assert.equal(g.connected, false);
  await assert.rejects(g.accessToken(), NotConnected);

  const u = new URL(g.startUrl());
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.match(u.searchParams.get('scope')!, /calendar\.events/);
  const email = await g.callback('code123', u.searchParams.get('state')!);
  assert.equal(email, 'faheem.user@example.com');
  const verifier = bodies[0].get('code_verifier')!;
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), u.searchParams.get('code_challenge'));
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).refresh_token, 'r1');
  assert.equal(await g.accessToken(), 'a1');

  // a replayed or forged state is refused
  await assert.rejects(g.callback('code123', u.searchParams.get('state')!), /state/);
});
