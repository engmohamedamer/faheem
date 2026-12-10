import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LiveBridge } from './live/session.ts';

test('typed text and notices sent while connecting are kept and delivered in order once setup is confirmed', () => {
  const sent: string[] = [];
  const ws = { readyState: 1, send: () => {} } as any;
  const deps = { registry: { declarations: () => [] }, approvals: { heard: () => {} }, prompt: () => '' } as any;
  const b = new LiveBridge(ws, deps) as any;
  b.text('أول كلمة');
  b.notify('الموافقة اتسجلت');
  b.markReady();                                   // setup confirmed before connect() returned the session
  assert.equal(sent.length, 0);
  b.session = { sendClientContent: (c: any) => sent.push(c.turns[0].parts[0].text) };
  b.flush();                                       // what start() does right after connect() resolves
  assert.deepEqual(sent, ['أول كلمة', '[تحديث من النظام، مش كلام المستخدم] الموافقة اتسجلت']);
  b.text('تاني');                                   // once ready, text goes straight out
  assert.equal(sent.at(-1), 'تاني');
  b.ready = false;                                 // reconnecting
  b.text('أثناء إعادة الاتصال');
  assert.equal(sent.length, 3);
});

test('after confirm_action is refused for lack of a yes, Faheem stays quiet until the user speaks', async () => {
  const out: any[] = []; let audio = 0; const responses: any[] = [];
  const ws = { readyState: 1, send: (x: any) => typeof x === 'string' ? out.push(JSON.parse(x)) : audio++ } as any;
  let reply: any = { results: [{ id: 'A-1', ok: false, code: 'awaiting_user' }], await_user: true };
  const registry = { declarations: () => [], isSilent: () => false, call: async () => reply } as any;
  const b = new LiveBridge(ws, { registry, approvals: { heard: () => {} }, prompt: () => '' } as any) as any;
  b.session = { sendToolResponse: (r: any) => responses.push(r) }; b.ready = true;
  const speak = (t: string) => b.onMessage({ serverContent: { outputTranscription: { text: t }, modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
  const faheemSaid = () => out.filter(o => o.type === 'transcript' && o.who === 'faheem').map(o => o.text);
  await speak('أأكد نقل المعاد؟');                        // the question, heard once
  await b.onMessage({ toolCall: { functionCalls: [{ id: '1', name: 'confirm_action', args: { action_ids: ['A-1'] } }] } });
  assert.equal(responses.length, 1, 'the model still gets its tool response');
  assert.equal(out.filter(o => o.type === 'ui').at(-1).data.steps.at(-1).status, 'waiting');
  await b.onMessage({ serverContent: { turnComplete: true } });
  await speak('جهزت مسودة الإيميل… أأكد نقل المعاد؟'); // the repeat: muted
  await speak('أأكد نقل المعاد؟');
  assert.equal(audio, 1);
  assert.ok(!faheemSaid().some(t => t.includes('جهزت')), 'the repeated proposal never reaches the page');
  assert.equal(new Set(faheemSaid()).size, 1);
  await b.onMessage({ serverContent: { inputTranscription: { text: 'أيوه أكد' } } }); // the user answers
  reply = { results: [{ id: 'A-1', ok: true }] };
  await b.onMessage({ toolCall: { functionCalls: [{ id: '2', name: 'confirm_action', args: { action_ids: ['A-1'] } }] } });
  await speak('تم نقل المعاد');
  assert.equal(audio, 2);
  assert.ok(faheemSaid().includes('تم نقل المعاد'));
});

test('a tap on the approval sheet or typed text also ends the wait', async () => {
  const b = new LiveBridge({ readyState: 1, send: () => {} } as any, { registry: {}, approvals: { heard: () => {} }, prompt: () => '' } as any) as any;
  b.holdUntilUser = true; b.notify('المستخدم وافق من الشاشة'); assert.equal(b.holdUntilUser, false);
  b.holdUntilUser = true; b.text('أكد'); assert.equal(b.holdUntilUser, false);
});
