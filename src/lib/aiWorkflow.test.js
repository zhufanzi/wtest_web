import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCaseWorkflow, WORKFLOW_STAGES, parseWorkflowJson } from './aiWorkflow.js';

const FENCE = String.fromCharCode(96).repeat(3);

const original = { name: '提交订单', module: '订单', req: '3.1', steps: '提交订单', expected: '订单创建' };
const added = { name: '重复提交', module: '订单', steps: '连续提交两次', expected: '仅创建一个订单' };

function responses() {
  return [{ test_points: [{ name: '提交订单' }] }, { overall_score: 90 }, [original], [added], { score: 85, issues: [], conclusion: '可用' }];
}

test('五阶段按序调用现有模板并传递分析、计划与合并用例', async () => {
  const calls = [];
  const stages = [];
  const values = responses();
  const result = await runCaseWorkflow({ title: '订单需求', content: '订单正文', target: { project: '测试' },
    onStage: stage => stages.push(stage.type),
    stream: async payload => { calls.push(payload); return JSON.stringify(values[calls.length - 1]); },
  });
  assert.deepEqual(stages, WORKFLOW_STAGES.map(s => s.type));
  assert.deepEqual(calls.map(c => c.type), stages);
  assert.deepEqual(JSON.parse(calls[1].vars.analysis_result), values[0]);
  assert.deepEqual(JSON.parse(calls[2].vars.plan_summary).review, values[1]);
  assert.equal(JSON.parse(calls[3].vars.cases_json).length, 1);
  assert.equal(JSON.parse(calls[4].vars.cases_json).length, 2);
  assert.ok(result.cases.every(c => c.req === '订单需求'));
  assert.match(result.cases[1].note, /AI补全-场景遗漏/);
  assert.equal(result.results.case_review.score, 85);
});

test('补漏允许空数组并去除同名新增项，保持原始用例内容', async () => {
  for (const extra of [[], [{ ...original, steps: '错误改写' }]]) {
    const values = responses();
    values[3] = extra;
    const result = await runCaseWorkflow({ title: '', content: '正文', stream: async () => values.shift() });
    assert.equal(result.cases.length, 1);
    assert.equal(result.cases[0].steps, '1. 提交订单');
    assert.equal(result.cases[0].req, '');
  }
});

test('阶段 JSON 错误会重试一次，仍失败才报阶段', async () => {
  let count = 0;
  await assert.rejects(runCaseWorkflow({ title: '需求', content: '正文', stream: async () => {
    count++;
    return count === 1 ? '{}' : 'invalid';
  } }), /计划评审失败/);
  assert.equal(count, 3);   // 阶段一 1 次 + 阶段二失败后重试 1 次
  await assert.rejects(runCaseWorkflow({ content: '正文', stream: async () => { throw new Error('网络失败'); } }), /需求分析失败，网络失败/);
});

test('解析失败重试后成功，整轮工作流不报错', async () => {
  const values = responses();
  const payloads = [];
  let first = true;
  const result = await runCaseWorkflow({ title: '标题', content: '正文', stream: async payload => {
    payloads.push(payload);
    if (first) { first = false; return '这不是 JSON'; }
    return JSON.stringify(values.shift());
  } });
  assert.equal(result.cases.length, 2);
  assert.equal(payloads[1].strict, true);
  assert.equal(payloads[1].temperature, 0.2);
});

test('被截断的输出回收出可用部分，并给出截断警告', async () => {
  const raws = [
    '{"test_points":[{"name":"提交订单"},{"name":"重复提交"},{"na',
    JSON.stringify({ overall_score: 90 }),
    JSON.stringify([original]),
    JSON.stringify([]),
    JSON.stringify({ score: 85, issues: [], conclusion: '可用' }),
  ];
  const result = await runCaseWorkflow({ title: '标题', content: '正文', stream: async () => raws.shift() });
  assert.ok(result.warnings.some(w => /截断/.test(w)), JSON.stringify(result.warnings));
  assert.equal(result.cases.length, 1);
});

test('空生成结果阻止后续阶段，解析兼容 JSON 围栏和嵌套数组', async () => {
  const values = responses();
  values[2] = [];
  await assert.rejects(runCaseWorkflow({ content: '正文', stream: async () => values.shift() }), /用例生成失败/);
  assert.deepEqual(parseWorkflowJson(FENCE + 'json\n{"score":90}\n' + FENCE), { score: 90 });
  const nested = responses();
  nested[2] = { data: { cases: [original] } };
  const result = await runCaseWorkflow({ title: '标题', content: '正文', stream: async () => nested.shift() });
  assert.equal(result.cases.length, 2);
});

test('后端缺该阶段模板时跳过该阶段，工作流继续跑完', async () => {
  const byType = {
    requirement_analysis: { test_points: [{ name: '提交订单' }] },
    plan_review: { overall_score: 90 },
    case_generation: [original],
    case_review: { score: 85, issues: [], conclusion: '可用' },
  };
  const result = await runCaseWorkflow({ title: '标题', content: '正文', stream: async (payload) => {
    if (payload.type === 'case_completion') throw new Error('未知模板类型');
    return JSON.stringify(byType[payload.type]);
  } });
  assert.ok(result.warnings.some(w => /场景补漏/.test(w)), JSON.stringify(result.warnings));
  assert.equal(result.cases.length, 1);
});

test('parseWorkflowJson 兼容说明文字、伪 JSON 与截断输出', () => {
  assert.deepEqual(parseWorkflowJson('结果如下：{"score":91}'), { score: 91 });
  assert.deepEqual(parseWorkflowJson('{"score":92,}'), { score: 92 });
  assert.deepEqual(parseWorkflowJson('{"score":93,'), { score: 93 });
});