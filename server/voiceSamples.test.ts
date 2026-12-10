import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { VoiceSamples, UnknownVoiceError, fakeSampleGenerator, pcmToWav, samplesDir } from './voiceSamples.ts';
import { config } from './config.ts';

// Every test injects a fake generator: no test can reach Gemini.
const tmp = () => mkdtempSync(path.join(tmpdir(), 'faheem-samples-'));
const counting = () => { const calls: string[] = []; return { calls, gen: async (v: string) => { calls.push(v); await new Promise(r => setTimeout(r, 20)); return fakeSampleGenerator(v); } }; };

test('a sample is generated once per voice, then served from disk', async () => {
  const dir = tmp(); const c = counting();
  const s = new VoiceSamples(dir, c.gen);
  assert.equal(s.has('Kore'), false);
  const a = await s.get('Kore');
  assert.equal(a.subarray(0, 4).toString(), 'RIFF');
  assert.equal(a.subarray(8, 12).toString(), 'WAVE');
  assert.equal(a.readUInt32LE(24), 24000);
  assert.ok(existsSync(path.join(dir, 'Kore.wav')));
  const b = await new VoiceSamples(dir, c.gen).get('Kore'); // even after a restart
  assert.deepEqual(b, a);
  assert.deepEqual(c.calls, ['Kore']);
});

test('concurrent requests for the same voice share one generation', async () => {
  const c = counting(); const s = new VoiceSamples(tmp(), c.gen);
  const all = await Promise.all([s.get('Puck'), s.get('Puck'), s.get('Puck'), s.get('Leda')]);
  assert.equal(all.length, 4);
  assert.deepEqual(c.calls.sort(), ['Leda', 'Puck']);
});

test('an unknown voice is refused before anything is generated or written', async () => {
  const dir = tmp(); const c = counting(); const s = new VoiceSamples(dir, c.gen);
  for (const v of ['Robot', '../../etc/passwd', 'Puck/../x']) await assert.rejects(s.get(v), UnknownVoiceError);
  assert.deepEqual(c.calls, []);
  assert.deepEqual(readdirSync(dir), []);
});

test('a failed generation leaves no file, and the next request tries again', async () => {
  const dir = tmp(); let n = 0;
  const s = new VoiceSamples(dir, async (v) => { if (n++ === 0) throw new Error('boom'); return fakeSampleGenerator(v); });
  await assert.rejects(s.get('Orus'), /boom/);
  assert.deepEqual(readdirSync(dir).filter(f => f.endsWith('.wav') || f.endsWith('.tmp')), []);
  assert.ok((await s.get('Orus')).length > 44);
  const empty = new VoiceSamples(dir, async () => Buffer.alloc(0));
  await assert.rejects(empty.get('Zephyr'), /فاضية/);
  assert.equal(existsSync(path.join(dir, 'Zephyr.wav')), false);
});

test('test mode keeps samples apart from real ones, under the data directory', () => {
  assert.notEqual(samplesDir(true), samplesDir(false));
  assert.ok(samplesDir(false).startsWith(config.dataDir));
  assert.equal(pcmToWav(Buffer.alloc(10)).readUInt32LE(40), 10);
});
