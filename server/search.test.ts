import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import { config } from './config.ts';
import { todayStr } from './time.ts';
import { Sources } from './tools/browser.ts';
import { DAILY_SEARCHES, liveSearch, searchesLeft, searchTools, type Search } from './tools/search.ts';

const found = (queries = ['node lts']) => ({ answer: 'الإصدار 26', queries, sources: [{ title: 'nodejs.org', url: 'https://nodejs.org/x' }], suggestions: '<div>chips</div>' });
function setup(search: Search, db = openDb(':memory:'), now = () => new Date('2030-03-12T10:00:00Z')) {
  const ui: any[] = []; const sources = new Sources();
  const [tool] = searchTools(db, sources, search, now);
  return { db, ui, sources, ask: (query: string) => tool.handler({ query }, { ui: (event, data) => ui.push({ event, data }) }) as Promise<any> };
}

test('a search returns the answer, shows a sources card, and lets the tab tool open a source by number', async () => {
  const { ui, sources, ask } = setup(async () => found());
  const r = await ask('آخر إصدار من Node');
  assert.equal(r.answer, 'الإصدار 26');
  assert.deepEqual(r.sources, [{ number: 1, title: 'nodejs.org' }]);
  assert.equal(ui[0].event, 'search');
  assert.equal(ui[0].data.sources[0].url, 'https://nodejs.org/x');
  assert.equal(sources.get(1).url, 'https://nodejs.org/x');
});

test('links that are not web links never reach the card or the tab tool; the Google results page stands in', async () => {
  const { ui, sources, ask } = setup(async () => ({ ...found(), sources: [{ title: 'x', url: 'javascript:alert(1)' }] }));
  await ask('x');
  assert.deepEqual(ui[0].data.sources, [{ title: 'نتايج Google', url: 'https://www.google.com/search?q=node+lts' }]);
  assert.deepEqual(sources.all(), ui[0].data.sources);
});

test('the daily limit counts every Google query, stops the search, and resets the next day', async () => {
  let calls = 0; const db = openDb(':memory:'); let day = '2030-03-12T10:00:00Z';
  const { ask } = setup(async () => { calls++; return found(['a', 'b']); }, db, () => new Date(day));
  for (let i = 0; i < DAILY_SEARCHES / 2; i++) assert.ok((await ask('x')).answer);
  assert.equal(searchesLeft(db, new Date(day)), 0);
  assert.match((await ask('x')).error, /50/);
  assert.equal(calls, DAILY_SEARCHES / 2, 'a refused search never reaches Google');
  day = '2030-03-13T10:00:00Z';
  assert.ok((await ask('x')).answer);
});

test('failures and answers that were not searched are reported, never passed off as results', async () => {
  const failed = setup(async () => { throw new Error('1011 You exceeded your current quota, please check'); });
  assert.match((await failed.ask('x')).error, /حد الاستخدام/);
  assert.equal(searchesLeft(failed.db, new Date('2030-03-12T10:00:00Z')), DAILY_SEARCHES - 1, 'a failed try still counts');
  const guess = setup(async () => found([]));
  assert.ok((await guess.ask('x')).error);
  assert.equal(guess.ui.length, 0);
  assert.ok((await guess.ask('  ')).error);
});

function fakeConnect(messages: any[], after?: (cb: any) => void) {
  const log = { closed: 0, asked: '', prompt: '' };
  const connect = async (p: any) => {
    log.prompt = p.config.systemInstruction;
    p.callbacks.onmessage({ setupComplete: {} });
    return { sendClientContent: (c: any) => { log.asked = c.turns[0].parts[0].text; for (const m of messages) p.callbacks.onmessage(m); after?.(p.callbacks); }, close: () => { log.closed++; } } as any;
  };
  return { connect, log };
}

test('the search session ends as soon as the answer is complete, without waiting for the voice', async () => {
  const { connect, log } = fakeConnect([
    { serverContent: { outputTranscription: { text: 'الإصدار ' } } }, { serverContent: { outputTranscription: { text: '26' } } },
    { serverContent: { groundingMetadata: { webSearchQueries: ['q'], groundingChunks: [{ web: { uri: 'https://nodejs.org/', title: 'nodejs.org' } }], searchEntryPoint: { renderedContent: '<b/>' } } } },
    { serverContent: { generationComplete: true } }]);
  const r = await liveSearch({ apiKey: 'k', model: 'm', connect })('node');
  assert.deepEqual(r, { answer: 'الإصدار 26', queries: ['q'], sources: [{ title: 'nodejs.org', url: 'https://nodejs.org/' }], suggestions: '<b/>' });
  assert.ok(log.prompt.includes(todayStr(config.timeZone)), 'the helper knows the local date, so «بكرة» is right');
  assert.equal(log.asked, 'node'); assert.equal(log.closed, 1);
});

test('a closed or silent search session fails instead of hanging', async () => {
  const closed = fakeConnect([], cb => cb.onclose({ code: 1011, reason: 'quota' }));
  await assert.rejects(liveSearch({ apiKey: 'k', model: 'm', connect: closed.connect })('x'), /quota/);
  const silent = fakeConnect([]);
  await assert.rejects(liveSearch({ apiKey: 'k', model: 'm', connect: silent.connect, timeoutMs: 20 })('x'), /timeout/);
  assert.equal(silent.log.closed, 1);
});
