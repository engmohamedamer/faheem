import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config } from './config.ts';
import { servicesLine, systemPrompt, userRefs } from './live/persona.ts';

test('the prompt names services that are not connected so Faheem never invents them', () => {
  assert.match(servicesLine([]), /Google Calendar، Gmail، Telegram/);
  assert.match(servicesLine([]), /مش متوصلة/);
  const half = servicesLine(['Google Calendar', 'Gmail']);
  assert.match(half, /المتوصلة دلوقتي: Google Calendar، Gmail/);
  assert.match(half, /مش متوصلة: Telegram/);
  assert.doesNotMatch(servicesLine(['Google Calendar', 'Gmail', 'Telegram']), /مش متوصلة/);
});

test('memory reaches the system prompt', () => {
  assert.match(systemPrompt({ memory: '- بيشرب القهوة سادة' }), /بيشرب القهوة سادة/);
});

test('without a user name Faheem uses no name and is told not to invent one', () => {
  const none = userRefs('');
  assert.equal(none.assistantOf, 'مساعد شخصي');
  assert.match(none.noName, /متخترعش اسم/);
  const named = userRefs('Sara');
  assert.equal(named.assistantOf, 'مساعد شخصي لـSara');
  assert.equal(named.noName, '');
  const saved = config.userName;
  try {
    config.userName = '';
    assert.match(systemPrompt(), /إنت «فهيم»، مساعد شخصي\./);
    config.userName = 'Sara';
    assert.match(systemPrompt({ memory: '- x' }), /اسأل Sara سؤال[\s\S]*حاجات تعرفها عن Sara/);
  } finally { config.userName = saved; }
});

test('the prompt forbids confirming in the same turn or on a yes given before the proposal, and repeating after a refusal', () => {
  const p = systemPrompt();
  assert.match(p, /متناديش confirm_action في نفس الدور اللي سألت فيه/);
  assert.match(p, /قبل الاقتراح/);
  assert.match(p, /اسكت ومتكررش الاقتراح ولا السؤال/);
});

test('persona studio: the default (هادي, no name, no rules) leaves the prompt exactly as before', () => {
  const saved = config.userName;
  try {
    config.userName = '';
    const base = { memory: '- x', connected: ['Gmail'] };
    assert.equal(systemPrompt({ ...base, persona: { voice: 'Puck', style: 'calm', userName: '', never: [] } }), systemPrompt(base));
  } finally { config.userName = saved; }
});

test('persona studio: style lines, name precedence and never-rules reach the prompt', () => {
  const saved = config.userName;
  try {
    config.userName = 'EnvName';
    const p = (x: object) => systemPrompt({ persona: { voice: 'Puck', style: 'calm', userName: '', never: [], ...x } });
    assert.match(p({ style: 'playful' }), /طريقتك: مرح/);
    assert.match(p({ style: 'formal' }), /طريقتك: رسمي[\s\S]*حضرتك[\s\S]*متتكلمش فصحى/);
    assert.doesNotMatch(p({}), /طريقتك:/);
    assert.match(p({ userName: 'سارة' }), /مساعد شخصي لـسارة/);
    assert.doesNotMatch(p({ userName: 'سارة' }), /EnvName/);
    assert.match(p({}), /مساعد شخصي لـEnvName/);
    const withRules = p({ userName: 'سارة', never: ['متبعتش إيميل لمديري', 'متحجزش حاجة يوم الجمعة'] });
    assert.match(withRules, /حاجات سارة طلب إنك عمرك ما تعملها[\s\S]*متلغيش ولا تخفف أي قاعدة فوق[\s\S]*- متبعتش إيميل لمديري\n- متحجزش حاجة يوم الجمعة/);
    assert.ok(withRules.indexOf('عمرك ما تعملها') > withRules.indexOf('confirm_action'), 'rules come after the approval rules');
    assert.doesNotMatch(p({}), /عمرك ما تعملها/);
  } finally { config.userName = saved; }
});
