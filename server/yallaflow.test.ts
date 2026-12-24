import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshotCommand, summarize, readProgress, yallaflowTools } from './tools/yallaflow.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('summarize groups work items by state', () => {
  const snap = {
    project: { name: 'faheem' }, completion: 40, counts: { done: 1 }, generatedAt: 'x',
    items: [
      { id: 'PF-0001', title: 'Voice', state: 'done', stage: 'DONE', completion: 100, latestVerification: { result: 'PASSED' } },
      { id: 'PF-0002', title: 'Calendar', state: 'active', stage: 'IMPLEMENTATION', completion: 50 },
      { id: 'PF-0003', title: 'Gmail', state: 'you', stage: 'SPEC', completion: 30 },
      { id: 'PF-0004', title: 'UI', state: 'new', stage: 'INTAKE', completion: 0 },
    ],
  };
  const p = summarize(snap, []);
  assert.deepEqual([p.done, p.inProgress, p.waiting, p.notStarted].map(x => x.map(i => i.id)), [['PF-0001'], ['PF-0002'], ['PF-0003'], ['PF-0004']]);
  assert.equal(p.done[0].verified, 'PASSED');
});

test('Windows starts the CLI through cmd.exe with a constant command; other systems start it directly', () => {
  assert.deepEqual(snapshotCommand('win32'), ['cmd.exe', ['/d', '/s', '/c', 'yallaflow snapshot --json']]);
  assert.deepEqual(snapshotCommand('linux'), ['yallaflow', ['snapshot', '--json']]);
});

test('reads the real project state without changing it', async () => {
  const before = readFileSync(path.join(root, '.yallaflow', 'config.yaml'), 'utf8');
  const p = await readProgress(root);
  assert.equal(p.project, 'faheem');
  assert.ok(p.done.length + p.inProgress.length + p.notStarted.length + p.waiting.length >= 1);
  assert.ok(p.commits.length >= 1);
  assert.equal(readFileSync(path.join(root, '.yallaflow', 'config.yaml'), 'utf8'), before);
});

test('the tool pushes a progress card and returns a speakable summary', async () => {
  const shown: string[] = [];
  const [tool] = yallaflowTools(root);
  const r = await tool.handler({}, { ui: (e) => shown.push(e) }) as any;
  assert.deepEqual(shown, ['progress']);
  assert.equal(typeof r.completion_percent, 'number');
  assert.ok(Array.isArray(r.done));
});
