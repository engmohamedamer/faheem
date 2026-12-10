import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openDb } from './db.ts';
import { personaRoute } from './extensions.ts';
import { VoiceSamples, fakeSampleGenerator } from './voiceSamples.ts';
import { loadPersona } from './personaSettings.ts';

function call(route: ReturnType<typeof personaRoute>, method: string, url: string, payload?: unknown) {
  const out: { code?: number; json?: any; headers?: any; raw?: Buffer } = {};
  const res = { writeHead: (c: number, h: any) => { out.code = c; out.headers = h; }, end: (b: Buffer) => { out.raw = b; } } as any;
  const json = (_r: any, code: number, obj: unknown) => { out.code = code; out.json = obj; };
  const handled = route({ method } as any, res, new URL(url, 'http://127.0.0.1'), async () => payload ?? {}, json);
  return handled.then(h => ({ handled: h, ...out }));
}

test('persona routes: read, save, refuse invalid input, serve a sample (fake generator)', async () => {
  const db = openDb(':memory:'); let gens = 0;
  const route = personaRoute(db, new VoiceSamples(mkdtempSync(path.join(tmpdir(), 'faheem-route-')), async v => { gens++; return fakeSampleGenerator(v); }));
  const get = await call(route, 'GET', '/api/persona');
  assert.equal(get.code, 200); assert.equal(get.json.style, 'calm');
  const put = await call(route, 'PUT', '/api/persona', { voice: 'Aoede', style: 'playful', userName: 'سارة', never: ['متكلمنيش عن الشغل بعد 10 بالليل'] });
  assert.equal(put.code, 200);
  assert.deepEqual(loadPersona(db), { voice: 'Aoede', style: 'playful', userName: 'سارة', never: ['متكلمنيش عن الشغل بعد 10 بالليل'] });
  const bad = await call(route, 'PUT', '/api/persona', { voice: 'Robot', style: 'calm' });
  assert.equal(bad.code, 400); assert.ok(bad.json.errors.length);
  assert.equal(loadPersona(db).voice, 'Aoede', 'an invalid save changes nothing');
  const wav = await call(route, 'GET', '/api/voices/Aoede/sample');
  assert.equal(wav.code, 200); assert.equal(wav.headers['content-type'], 'audio/wav'); assert.equal(wav.raw!.subarray(0, 4).toString(), 'RIFF');
  await call(route, 'GET', '/api/voices/Aoede/sample');
  assert.equal(gens, 1, 'the second listen is served from disk');
  const unknown = await call(route, 'GET', '/api/voices/Robot/sample');
  assert.equal(unknown.code, 404); assert.equal(gens, 1);
  assert.equal((await call(route, 'GET', '/api/other')).handled, false);
});

test('a sample that cannot be generated gives a clear 503, not a broken file', async () => {
  const route = personaRoute(openDb(':memory:'), new VoiceSamples(mkdtempSync(path.join(tmpdir(), 'faheem-route-')), async () => { throw new Error('GEMINI_API_KEY مش موجود'); }));
  const r = await call(route, 'GET', '/api/voices/Puck/sample');
  assert.equal(r.code, 503); assert.match(r.json.error, /GEMINI_API_KEY/);
});
