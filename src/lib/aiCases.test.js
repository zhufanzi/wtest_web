import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildUsableCases } from './aiCases.js';
import { normalizeCaseForWrite } from './formatSpec.js';
import { platformCasesToCsv } from './testgenMap.js';
import { csvToRows } from './csv.js';

const quickCase = { name: '提交订单', module: '订单', req: 'REQ-001', steps: '点击提交', expected: '提交成功' };
const deepCase = { name: '取消订单', module: '订单', requirement_clause: '3.2', test_steps: ['点击取消'], expected_results: ['取消成功'] };

test('快速生成与深度生成均使用需求标题覆盖模型相关需求', () => {
  const items = [quickCase, deepCase];
  const { usable, dropped } = buildUsableCases(items, '订单管理需求');
  assert.deepEqual(usable.map(c => c.req), ['订单管理需求', '订单管理需求']);
  assert.equal(dropped, 0);
  assert.equal(usable[0].steps, '1. 点击提交');
  assert.equal(usable[1].expected, '1. 取消成功');
  assert.equal(quickCase.req, 'REQ-001');
  assert.equal(deepCase.requirement_clause, '3.2');
});

test('空需求标题保留为空，覆盖模型返回的编号和章节', () => {
  for (const title of ['', '  ', null, undefined]) {
    const { usable } = buildUsableCases([quickCase, deepCase], title);
    assert.deepEqual(usable.map(c => c.req), ['', '']);
  }
});

test('预览结果归一化后写入 CSV 仍使用相同需求标题', () => {
  const { usable } = buildUsableCases([quickCase, deepCase], '  订单“提交”,取消\n需求  ');
  const normalized = usable.map(normalizeCaseForWrite);
  const rows = csvToRows(platformCasesToCsv(normalized));
  const reqColumn = rows[0].indexOf('相关研发需求');
  assert.ok(reqColumn >= 0);
  assert.deepEqual(usable.map(c => c.req), ['订单“提交”,取消 需求', '订单“提交”,取消 需求']);
  assert.deepEqual(rows.slice(1).map(row => row[reqColumn]), usable.map(c => c.req));
});

test('生成结果仍剔除空壳并保留单边缺失的用例', () => {
  const { usable, dropped } = buildUsableCases([
    quickCase,
    { name: '空壳', req: '旧需求' },
    { name: '待补预期', steps: '点击保存' },
    { name: '', steps: '无名称' },
  ], '新需求');
  assert.equal(dropped, 1);
  assert.deepEqual(usable.map(c => c.name), ['提交订单', '待补预期']);
  assert.ok(usable.every(c => c.req === '新需求'));
});
