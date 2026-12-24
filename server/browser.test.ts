import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.ts';
import { Approvals } from './approvals.ts';
import { Registry } from './tools/registry.ts';
import { coreTools } from './tools/core.ts';
import { browserTools, classifyUrl, openCommand, Sources } from './tools/browser.ts';

function setup() {
  const opened: string[] = [];
  const ap = new Approvals(openDb(':memory:'));
  const sources = new Sources();
  const reg = new Registry().add(...coreTools(ap), ...browserTools(ap, sources, async u => { opened.push(u); }));
  const call = (name: string, args: any) => reg.call(name, args, { ui: () => {} }) as Promise<any>;
  return { opened, ap, sources, call };
}

test('home pages open straight away, with or without https://', async () => {
  const { opened, ap, call } = setup();
  assert.equal((await call('open_tab', { url: 'youtube.com' })).opened, true);
  assert.equal((await call('open_tab', { url: 'https://www.bbc.co.uk/' })).opened, true);
  assert.deepEqual(opened, ['https://youtube.com/', 'https://www.bbc.co.uk/']);
  assert.equal(ap.pending().length, 0);
});

test('Google and YouTube searches open straight away, with the query encoded', async () => {
  const { opened, call } = setup();
  await call('open_tab', { search: 'مطاعم المعادي & كافيهات' });
  await call('open_tab', { search: 'node js', search_on: 'youtube' });
  assert.equal(new URL(opened[0]).origin + new URL(opened[0]).pathname, 'https://www.google.com/search');
  assert.equal(new URL(opened[0]).searchParams.get('q'), 'مطاعم المعادي & كافيهات');
  assert.equal(new URL(opened[1]).hostname, 'www.youtube.com');
});

test('a source of the last search opens by its number; a wrong number opens nothing', async () => {
  const { opened, sources, call } = setup();
  assert.match((await call('open_tab', { source: 1 })).error, /مفيش/);
  sources.set([{ title: 'A', url: 'https://a.example/x?y=1' }, { title: 'bad', url: 'file:///C:/x' }, { title: 'B', url: 'https://b.example/z' }]);
  await call('open_tab', { source: 2 });
  assert.deepEqual(opened, ['https://b.example/z'], 'only web links are kept as sources');
  assert.ok((await call('open_tab', { source: 3 })).error);
  assert.equal((await call('open_tab', { url: 'https://a.example/x?y=1' })).opened, true, 'the same link given as a url');
  assert.equal(opened.length, 2);
});

test('any other link waits for approval: a tap or the user saying so', async () => {
  const { opened, ap, call } = setup();
  const r = await call('open_tab', { url: 'https://example.com/login?token=abc' });
  assert.equal(r.opened, false);
  assert.equal(opened.length, 0);
  assert.equal(ap.get(r.action_id)!.payload.preview, 'https://example.com/login?token=abc', 'the full link is shown');
  assert.equal((await call('confirm_action', { action_ids: [r.action_id] })).results[0].ok, false);
  assert.equal(opened.length, 0);
  ap.heard('افتحه');
  assert.equal((await call('confirm_action', { action_ids: [r.action_id] })).results[0].ok, true);
  assert.deepEqual(opened, ['https://example.com/login?token=abc']);
});

test('«افتح» approves only a tab, never an email', async () => {
  const { ap } = setup();
  ap.register('send_email', async () => ({ summary: 'sent' }));
  const a = ap.propose('send_email', 'x', {});
  ap.heard('افتح الإيميل');
  assert.equal((await ap.approveByVoice(a.id)).ok, false);
});

test('anything that is not a plain web link is refused and never proposed', async () => {
  const { opened, ap, call } = setup();
  for (const url of ['file:///C:/Windows/System32/calc.exe', 'javascript:alert(1)', 'C:\\Windows\\notepad.exe', '\\\\server\\share', 'ms-settings:', 'data:text/html,x', 'mailto:a@b.co', 'https://google.com@evil.com/', 'not a url', '', '--help'])
    assert.ok((await call('open_tab', { url })).error, url);
  assert.equal(opened.length, 0);
  assert.equal(ap.pending().length, 0);
});

test('home pages that could carry data or point inside the network need approval', () => {
  for (const u of ['https://my.secret.words.evil.com/', 'https://averyveryverylongsubdomainwithstolendatainside.evil.com/', 'http://192.168.1.1/', 'http://localhost:4700/', 'http://[::1]/', 'http://router/', 'https://example.com:8443/', 'https://example.com/#x', 'https://example.com/?q=1'])
    assert.equal(classifyUrl(u)?.direct, false, u);
});

test('the system command gets the link as one argument, without a shell', () => {
  const u = 'https://example.com/?a=1&b=2';
  assert.deepEqual(openCommand(u, 'win32'), ['rundll32.exe', ['url.dll,FileProtocolHandler', u]]);
  assert.deepEqual(openCommand(u, 'darwin'), ['open', [u]]);
  assert.deepEqual(openCommand(u, 'linux'), ['xdg-open', [u]]);
});

test('a browser that fails to start is reported, not claimed as opened', async () => {
  const reg = new Registry().add(...browserTools(new Approvals(openDb(':memory:')), new Sources(), async () => { throw new Error('no browser'); }));
  const r = await reg.call('open_tab', { url: 'youtube.com' }, { ui: () => {} }) as any;
  assert.match(r.error, /no browser/);
});
