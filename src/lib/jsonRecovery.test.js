import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recoverJson, extractJsonBlock, repairJsonText, parseJsonLoose } from './jsonRecovery.js';

const FENCE = String.fromCharCode(96).repeat(3);

test('直接合法的 JSON 原样解析', () => {
  const r = recoverJson('{"a":1,"b":[1,2]}');
  assert.equal(r.ok, true);
  assert.equal(r.strategy, 'direct');
  assert.deepEqual(r.value, { a: 1, b: [ 1, 2 ] });
});

test('剥掉代码块围栏', () => {
  const r = recoverJson(FENCE + 'json\n{"score":90}\n' + FENCE);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { score: 90 });
});

test('前后夹带解释文字时截取 JSON 片段', () => {
  const r = recoverJson('好的，分析结果如下：\n{"modules":[{"name":"订单"}]}\n以上。');
  assert.equal(r.ok, true);
  assert.equal(r.strategy, 'block');
  assert.equal(r.value.modules.length, 1);
});

test('伪 JSON：尾逗号与字符串里的裸换行都能修好', () => {
  assert.deepEqual(recoverJson('{"a":1,}').value, { a: 1 });
  const r = recoverJson('{"a":"第一行\n第二行"}');
  assert.equal(r.ok, true);
  assert.equal(r.value.a, '第一行\n第二行');
});

test('被截断的 JSON 回收出已完成的部分，并标记 truncated', () => {
  const r = recoverJson('{"test_points":[{"name":"a"},{"name":"b"},{"na');
  assert.equal(r.ok, true);
  assert.equal(r.strategy, 'salvaged');
  assert.equal(r.truncated, true);
  assert.equal(r.value.test_points.length, 2);
});

test('空内容与完全无关的内容给出可读错误', () => {
  assert.equal(recoverJson('').ok, false);
  assert.equal(recoverJson('   ').error, '模型没有返回任何内容');
  const bad = recoverJson('模型今天不想输出 JSON');
  assert.equal(bad.ok, false);
  assert.equal(bad.error, '模型返回的 JSON 不完整或格式错误');
  assert.ok(bad.snippet.length > 0);
});

test('字符串里的括号不会破坏片段截取', () => {
  const text = '{"a":"包含 } 与 ] 的文本","b":2}';
  assert.equal(extractJsonBlock(text), text);
  assert.deepEqual(recoverJson(text).value, { a: '包含 } 与 ] 的文本', b: 2 });
});

test('容错解析器把残缺数组的半条丢掉', () => {
  const r = parseJsonLoose('[{"n":1},{"n":2},{"n"');
  assert.equal(r.ok, true);
  assert.equal(r.truncated, true);
  assert.equal(r.value.length, 2);
});

test('repairJsonText 不动字符串外面的内容', () => {
  assert.equal(repairJsonText('{"a":"x"}'), '{"a":"x"}');
});