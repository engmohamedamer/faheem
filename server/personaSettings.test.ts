import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, setSetting } from './db.ts';
import { config } from './config.ts';
import { defaultPersona, effectiveUserName, loadPersona, savePersona, validatePersona } from './personaSettings.ts';

test('defaults: calm, no name, no rules, a known voice', () => {
  const d = loadPersona(openDb(':memory:'));
  assert.equal(d.style, 'calm');
  assert.equal(d.userName, '');
  assert.deepEqual(d.never, []);
  assert.equal(d.voice, defaultPersona().voice);
});

test('saved settings survive reopening the same database file and are cleaned', async () => {
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const path = await import('node:path');
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'faheem-persona-')), 'p.sqlite');
  const r = savePersona(openDb(file), { voice: 'Kore', style: 'formal', userName: '  سارة ', never: ['  متبعتش إيميل لمديري  ', '', '   '] });
  assert.equal(r.ok, true);
  const again = loadPersona(openDb(file));
  assert.deepEqual(again, { voice: 'Kore', style: 'formal', userName: 'سارة', never: ['متبعتش إيميل لمديري'] });
});

test('rules may come as text, one per line', () => {
  const v = validatePersona({ voice: 'Puck', style: 'calm', userName: '', never: 'أ\n\nب\r\nج' });
  assert.ok(v.ok && v.value.never.length === 3);
});

test('invalid input is refused and nothing is saved', () => {
  const db = openDb(':memory:');
  for (const bad of [
    { voice: 'Robot', style: 'calm' },
    { voice: 'Puck', style: 'angry' },
    { voice: 'Puck', style: 'calm', never: Array.from({ length: 21 }, (_, i) => `قاعدة ${i}`) },
    { voice: 'Puck', style: 'calm', never: ['x'.repeat(201)] },
    { voice: 'Puck', style: 'calm', userName: 'x'.repeat(41) },
  ]) {
    const r = savePersona(db, bad);
    assert.equal(r.ok, false, JSON.stringify(bad).slice(0, 60));
    assert.ok(!r.ok && r.errors.length > 0);
  }
  assert.deepEqual(loadPersona(db), defaultPersona());
  assert.equal(savePersona(db, { voice: 'Puck', style: 'calm', never: Array.from({ length: 20 }, () => 'x'.repeat(200)) }).ok, true, 'exactly at the limits is fine');
});

test('a corrupt stored value falls back to the defaults', () => {
  const db = openDb(':memory:');
  setSetting(db, 'persona', '{not json');
  assert.deepEqual(loadPersona(db), defaultPersona());
});

test('the Studio name wins over FAHEEM_USER_NAME; empty falls back to it', () => {
  const saved = config.userName;
  try {
    config.userName = 'EnvName';
    assert.equal(effectiveUserName({ userName: 'سارة' }), 'سارة');
    assert.equal(effectiveUserName({ userName: '' }), 'EnvName');
    config.userName = '';
    assert.equal(effectiveUserName({ userName: '' }), '');
  } finally { config.userName = saved; }
});
