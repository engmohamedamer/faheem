import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import { MemoryStore, foldAr, memoryTools } from './tools/memory.ts';

test('foldAr unifies common Arabic spellings', () => {
  assert.equal(foldAr('القهوة'), 'القهوه');
  assert.equal(foldAr('إيميل'), 'ايميل');
  assert.equal(foldAr('مستشفى'), 'مستشفي');
});

test('remember, recall by variant spelling, forget', async () => {
  const s = new MemoryStore(openDb(':memory:'));
  const ui: unknown[] = [];
  const [remember, recall, forget] = memoryTools(s, () => {});
  const ctx = { ui: (e: string, d: unknown) => ui.push([e, d]) };
  const r = await remember.handler({ fact: 'بيحب القهوة من غير سكر', category: 'preference' }, ctx) as any;
  await remember.handler({ fact: 'أحمد هو الـ client contact في شركة النور', category: 'person' }, ctx);
  const hit = await recall.handler({ query: 'قهوه' }, ctx) as any[];
  assert.equal(hit.length, 1);
  assert.match(hit[0].fact, /القهوة/);
  assert.equal((await recall.handler({ query: 'client' }, ctx) as any[])[0].fact.includes('أحمد'), true);
  await forget.handler({ id: r.id }, ctx);
  assert.deepEqual(await recall.handler({ query: 'قهوة' }, ctx), { found: 0 });
  assert.equal(ui.length, 3);
});

test('duplicates are not stored twice and memory reaches the prompt text', () => {
  const s = new MemoryStore(openDb(':memory:'));
  s.add('بيصحى الساعة 7');
  s.add('بيصحى الساعة 7 ');
  assert.equal(s.all().length, 1);
  assert.match(s.promptText(), /بيصحى الساعة 7/);
});
