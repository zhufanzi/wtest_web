import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HDR_FULL } from './constants.js';
import {
  FORMAT_VERSION, FALLBACK_FIELDS, FALLBACK_HEADERS, FALLBACK_RULES_TEXT,
  toSingleLine, normalizeNumberedText, countNumberedItems,
  normalizeCaseForWrite, normalizeStatusValue, validateCaseFormat, headersMatchContract,
} from './formatSpec.js';

test('兜底表头与平台 HDR_FULL 严格一致', () => {
  assert.equal(FALLBACK_HEADERS.length, HDR_FULL.length);
  assert.deepEqual(FALLBACK_HEADERS, HDR_FULL);
  assert.ok(headersMatchContract(FALLBACK_FIELDS));
  assert.equal(FORMAT_VERSION, 2);
});

test('表头顺序不一致时自检能发现', () => {
  const broken = [{ label: '用例名称' }, { label: '所属模块' }];
  assert.equal(headersMatchContract(broken), false);
});

test('兜底规则文案包含关键约束', () => {
  assert.ok(FALLBACK_RULES_TEXT.includes('P0 / P1 / P2'));
  assert.ok(FALLBACK_RULES_TEXT.includes('steps'));
  assert.ok(FALLBACK_RULES_TEXT.includes('不要输出 status'));
});

test('toSingleLine 把换行与连续空白压成单行', () => {
  assert.equal(toSingleLine('a\nb'), 'a b');
  assert.equal(toSingleLine('a\r\nb'), 'a b');
  assert.equal(toSingleLine('  a   b  '), 'a b');
  assert.equal(toSingleLine(null), '');
});

test('normalizeNumberedText 统一编号写法', () => {
  assert.equal(normalizeNumberedText('1、进入页面\n2、点击提交'), '1. 进入页面\n2. 点击提交');
  assert.equal(normalizeNumberedText('1) 进入\n2) 提交'), '1. 进入\n2. 提交');
  assert.equal(normalizeNumberedText('进入页面\n点击提交'), '1. 进入页面\n2. 点击提交');
  assert.equal(normalizeNumberedText(['进入页面', '点击提交']), '1. 进入页面\n2. 点击提交');
  assert.equal(normalizeNumberedText(''), '');
  assert.equal(normalizeNumberedText(null), '');
});

test('normalizeNumberedText 幂等：已规范文本重复处理不变', () => {
  const once = normalizeNumberedText('进入\n提交');
  assert.equal(normalizeNumberedText(once), once);
  assert.equal(normalizeNumberedText(once), '1. 进入\n2. 提交');
});

test('countNumberedItems 统计条目数', () => {
  assert.equal(countNumberedItems('1. a\n2. b'), 2);
  assert.equal(countNumberedItems(''), 0);
  assert.equal(countNumberedItems(null), 0);
});

test('normalizeCaseForWrite 收敛模型常见偏差', () => {
  const result = normalizeCaseForWrite({
    module: '订单\n管理',
    name: '  提交订单  ',
    steps: ['进入结算页', '提交订单'],
    expected: '1、提示限额\n2、订单未创建',
    priority: 'P3',
    status: 'PENDING_REVIEW',
    scenario: '',
  });
  assert.equal(result.module, '订单 管理');
  assert.equal(result.name, '提交订单');
  assert.equal(result.steps, '1. 进入结算页\n2. 提交订单');
  assert.equal(result.expected, '1. 提示限额\n2. 订单未创建');
  assert.equal(result.priority, 'P2');              // P3 → P2
  assert.equal(result.status, '未执行');            // 非法枚举 → 未执行
  assert.equal(result.scenario, '订单 管理');       // 场景空 → 模块回填
  assert.equal(result.type, '功能测试');
  assert.equal(result.phase, '功能测试阶段');
  assert.equal(result.no, 0);
  assert.equal(result.executedAt, 0);
});

test('normalizeCaseForWrite 保留合法值与编号', () => {
  const result = normalizeCaseForWrite({
    name: 'a', module: 'm', steps: '1. x', expected: '1. y',
    priority: 'P0', status: '通过', type: '边界测试', no: '12', executedAt: '1700000000000',
  });
  assert.equal(result.priority, 'P0');
  assert.equal(result.status, '通过');
  assert.equal(result.type, '边界测试');
  assert.equal(result.no, 12);
  assert.equal(result.executedAt, 1700000000000);
});

test('normalizeStatusValue 白名单归一', () => {
  assert.equal(normalizeStatusValue('通过'), '通过');
  assert.equal(normalizeStatusValue('不通过'), '失败');
  assert.equal(normalizeStatusValue('阻塞'), '阻塞');
  assert.equal(normalizeStatusValue('draft'), '未执行');
  assert.equal(normalizeStatusValue(''), '未执行');
});

test('validateCaseFormat 无问题时返回空错误', () => {
  const cases = [normalizeCaseForWrite({ module: 'm', name: 'a', steps: '1. x', expected: '1. y', priority: 'P1' })];
  const check = validateCaseFormat(cases);
  assert.deepEqual(check.errors, []);
  assert.deepEqual(check.warnings, []);
});

test('validateCaseFormat 抓出硬性错误', () => {
  const check = validateCaseFormat([
    { name: '', module: 'm', steps: '1. x', expected: '1. y', priority: 'P1' },
    { name: 'dup', module: 'm', steps: '', expected: '', priority: 'P3' },
    { name: 'dup', module: 'm', steps: '1. x', expected: '1. y', priority: 'P1' },
  ]);
  const text = check.errors.join('|');
  assert.ok(text.includes('第 1 条：用例名称为空'));
  assert.ok(text.includes('第 2 条：缺少步骤'));
  assert.ok(text.includes('第 2 条：缺少预期结果'));
  assert.ok(text.includes('第 2 条：优先级非法'));
  assert.ok(text.includes('第 3 条：用例名称与第 2 条重复'));
});

test('validateCaseFormat 把条数不一致与空模块列为警告而非错误', () => {
  const check = validateCaseFormat([
    normalizeCaseForWrite({ module: '', name: 'a', steps: '1. x\n2. y', expected: '1. z', priority: 'P1' }),
  ]);
  assert.deepEqual(check.errors, []);
  assert.ok(check.warnings.join('|').includes('所属模块为空'));
  assert.ok(check.warnings.join('|').includes('条数不一致'));
});
