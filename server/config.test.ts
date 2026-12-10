import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadEnvFile, pick, setting } from './config.ts';

test('env files: KEY=value lines, quotes, export prefix, comments; empty values are skipped', () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'faheem-env-')), '.env');
  writeFileSync(file, '# comment\n\nFAHEEM_VOICE=Kore\nexport FAHEEM_TZ="Europe/Berlin"\r\nGEMINI_API_KEY=\nFAHEEM_USER_NAME=\'Sara\'  \n');
  assert.deepEqual(loadEnvFile(file), { FAHEEM_VOICE: 'Kore', FAHEEM_TZ: 'Europe/Berlin', FAHEEM_USER_NAME: 'Sara' });
  assert.deepEqual(loadEnvFile(path.join(tmpdir(), 'does-not-exist.env')), {});
});

test('precedence: environment > project .env > home secrets.env > default', () => {
  const env = { A: 'env' }, project = { A: 'project', B: 'project' }, home = { A: 'home', B: 'home', C: 'home' };
  assert.equal(pick('A', 'd', [env, project, home]), 'env');
  assert.equal(pick('B', 'd', [env, project, home]), 'project');
  assert.equal(pick('C', 'd', [env, project, home]), 'home');
  assert.equal(pick('D', 'd', [env, project, home]), 'd');
  // an empty environment variable still wins (npm test clears settings this way)
  assert.equal(pick('B', 'd', [{ B: '' }, project]), '');
});

test('setting() reads the environment live', () => {
  process.env.FAHEEM_TEST_SETTING = 'x';
  try { assert.equal(setting('FAHEEM_TEST_SETTING'), 'x'); } finally { delete process.env.FAHEEM_TEST_SETTING; }
  assert.equal(setting('FAHEEM_TEST_SETTING', 'fallback'), 'fallback');
});
