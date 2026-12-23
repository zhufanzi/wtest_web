import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toNumberedText, toPlatformPriority, toPlatformCase, toPlatformCases,
  platformCasesToCsv, validateCases, buildNote, normalizeNumberedText,
  DEFAULT_TYPE, DEFAULT_PHASE, DEFAULT_STATUS,
} from './testgenMap.js';

test('toNumberedText 把数组转成编号换行字符串', () => {
  assert.equal(toNumberedText(['输入账号', '点击登录']), '1. 输入账号\n2. 点击登录');
});

test('toNumberedText 对空值返回空串而不是 undefined', () => {
  assert.equal(toNumberedText([]), '');
  assert.equal(toNumberedText(null), '');
  assert.equal(toNumberedText(undefined), '');
  assert.equal(toNumberedText(''), '');
  assert.equal(toNumberedText([null, undefined, '']), '');
});

test('toNumberedText 兼容对象形态的步骤', () => {
  assert.equal(toNumberedText([{ text: '打开页面' }]), '1. 打开页面');
  assert.equal(toNumberedText([{ content: '提交' }]), '1. 提交');
});

test('toNumberedText 兼容单个字符串', () => {
  assert.equal(toNumberedText('单独一步'), '1. 单独一步');
});

test('toPlatformPriority 把 testgen 优先级归一到平台口径', () => {
  assert.equal(toPlatformPriority('P0'), 'P0');
  assert.equal(toPlatformPriority('P1'), 'P1');
  // testgen 有 P3，平台只有 P0/P1/P2 → 落到 P2
  assert.equal(toPlatformPriority('P3'), 'P2');
  assert.equal(toPlatformPriority('P2'), 'P2');
  // 数字与中文写法也统一
  assert.equal(toPlatformPriority('1'), 'P1');
  assert.equal(toPlatformPriority('2'), 'P2');
  assert.equal(toPlatformPriority('高'), 'P0');
  assert.equal(toPlatformPriority(''), 'P2');
});

test('toPlatformCase 映射 testgen 用例到平台字段', () => {
  const result = toPlatformCase({
    case_id: 'TC_001',
    module: '订单管理',
    name: '超出限额提交订单失败',
    test_point: '下单',
    requirement_clause: '3.2',
    preconditions: '已登录',
    test_steps: ['进入结算页', '提交订单'],
    expected_results: ['提示超出限额', '订单未创建'],
    priority: 'P1',
    case_type: '功能测试',
    confidence_score: 0.92,
    confidence_level: 'A',
    status: 2,
  });
  assert.equal(result.name, '超出限额提交订单失败');
  assert.equal(result.module, '订单管理');
  assert.equal(result.scenario, '下单');
  assert.equal(result.req, '3.2');
  assert.equal(result.precondition, '已登录');
  assert.equal(result.steps, '1. 进入结算页\n2. 提交订单');
  assert.equal(result.expected, '1. 提示超出限额\n2. 订单未创建');
  assert.equal(result.priority, 'P1');
  assert.equal(result.type, '功能测试');
  assert.equal(result.phase, DEFAULT_PHASE);
  assert.match(result.note, /AI生成/);
  assert.match(result.note, /置信度 A/);
  assert.match(result.note, /TC_001/);
});

test('toPlatformCase 的 status 恒为未执行，不受 testgen 内部枚举污染', () => {
  for (const status of [1, 2, 3, 4]) {
    assert.equal(toPlatformCase({ name: '用例', status }).status, DEFAULT_STATUS);
  }
  assert.equal(toPlatformCase({ name: '用例' }).status, '未执行');
});

test('toPlatformCase 用 test_point 缺失时回退到 module', () => {
  assert.equal(toPlatformCase({ name: '用例', module: '登录' }).scenario, '登录');
  assert.equal(toPlatformCase({ name: '用例', module: '登录', test_point: '正向' }).scenario, '正向');
});

test('toPlatformCase 的 type 缺省为功能测试', () => {
  assert.equal(toPlatformCase({ name: '用例' }).type, DEFAULT_TYPE);
  assert.equal(toPlatformCase({ name: '用例', case_type: '' }).type, DEFAULT_TYPE);
  assert.equal(toPlatformCase({ name: '用例', case_type: '异常测试' }).type, '异常测试');
});

test('toPlatformCases 过滤掉没有名称的条目', () => {
  const list = toPlatformCases([
    { name: '有效用例' },
    { name: '' },
    { module: '只有模块' },
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '有效用例');
});

test('buildNote 在缺少置信度时仍给出可读备注', () => {
  assert.equal(buildNote({}), 'AI生成');
  assert.match(buildNote({ confidence_score: 0.5 }), /置信度 0.50/);
});

test('platformCasesToCsv 产出带 BOM 的 CSV 且表头与平台一致', () => {
  const csv = platformCasesToCsv([
    toPlatformCase({ name: '登录成功', module: '登录', test_steps: ['输入'], expected_results: ['成功'] }),
  ]);
  assert.ok(csv.startsWith('\ufeff'));
  assert.match(csv, /所属产品/);
  assert.match(csv, /用例名称/);
  assert.match(csv, /登录成功/);
});

test('validateCases 检出空名称、缺步骤、重复与非法优先级', () => {
  const problems = validateCases([
    { name: '', steps: '1', expected: '1', priority: 'P1' },
    { name: '重复', steps: '', expected: '1', priority: 'P1' },
    { name: '重复', steps: '1', expected: '', priority: 'P9' },
  ]);
  assert.ok(problems.some(p => p.includes('用例名称为空')));
  assert.ok(problems.some(p => p.includes('缺少步骤')));
  assert.ok(problems.some(p => p.includes('重复')));
  assert.ok(problems.some(p => p.includes('优先级非法')));
});

test('validateCases 对名称为空的用例仍检查其余字段', () => {
  // 名称为空不代表其它字段没问题：一步要同时报出所有缺陷
  const problems = validateCases([
    { name: '', steps: '', expected: '', priority: 'P9' },
  ]);
  assert.ok(problems.some(p => p.includes('用例名称为空')));
  assert.ok(problems.some(p => p.includes('缺少步骤')));
  assert.ok(problems.some(p => p.includes('缺少预期结果')));
  assert.ok(problems.some(p => p.includes('优先级非法')));
});

test('validateCases 对合法用例返回空数组', () => {
  assert.deepEqual(validateCases([
    { name: '用例A', steps: '1. 步骤', expected: '1. 预期', priority: 'P1' },
  ]), []);
});

test('toPlatformCase 兼容平台提示词契约（steps/expected 纯文本）', () => {
  // 回归：快速生成走平台提示词，字段名就是 steps/expected。
  // 早前只认 testgen 的 test_steps/expected_results，导致「25 条用例全缺步骤与预期」。
  const result = toPlatformCase({
    module: '农场通知',
    name: '标题超过 50 字时保存为草稿',
    scenario: '新增通知',
    req: '3.1',
    precondition: '已登录',
    steps: '1. 进入新增页\n2. 输入 51 字提交',
    expected: '1. 进入成功\n2. 提示标题超长并保存草稿',
    priority: 'P0',
    type: '边界测试',
  });
  assert.equal(result.steps, '1. 进入新增页\n2. 输入 51 字提交');
  assert.equal(result.expected, '1. 进入成功\n2. 提示标题超长并保存草稿');
  assert.equal(result.scenario, '新增通知');
  assert.equal(result.req, '3.1');
  assert.equal(result.precondition, '已登录');
  assert.equal(result.type, '边界测试');
});

test('toPlatformCase 兼容用数组 + 平台字段名的混合形态', () => {
  const result = toPlatformCase({ name: 'x', module: 'm', steps: ['打开页面', '提交'], expected: ['提示成功'] });
  assert.equal(result.steps, '1. 打开页面\n2. 提交');
  assert.equal(result.expected, '1. 提示成功');
});

test('toPlatformCase 对已带编号的多行文本不重复编号', () => {
  const result = toPlatformCase({
    name: 'x', module: 'm',
    steps: '1. 打开页面\n2. 提交订单',
    expected: '1、打开成功\n2、订单创建',
  });
  assert.equal(result.steps, '1. 打开页面\n2. 提交订单');
  assert.equal(result.expected, '1. 打开成功\n2. 订单创建');
});

test('toPlatformCase 平台形态字段优先，缺失时回退 testgen 形态', () => {
  const result = toPlatformCase({
    name: 'x', module: 'm',
    steps: '',
    test_steps: ['走 testgen 分支'],
    expected_results: ['预期来自 testgen'],
    preconditions: 'testgen 前置',
  });
  assert.equal(result.steps, '1. 走 testgen 分支');
  assert.equal(result.expected, '1. 预期来自 testgen');
  assert.equal(result.precondition, 'testgen 前置');
});

test('normalizeNumberedText 幂等且可跨层复用', () => {
  const once = normalizeNumberedText('1、进入\n2、提交');
  assert.equal(once, '1. 进入\n2. 提交');
  assert.equal(normalizeNumberedText(once), once);
});
