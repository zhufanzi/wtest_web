import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODE_STAGES, startProgress, progressView, targetBlockReason } from './aiProgress.js';
import { WORKFLOW_STAGES } from './aiWorkflow.js';

test('三种模式都有阶段清单，工作流与编排阶段一致', () => {
  for (const mode of ['quick', 'workflow', 'deep']) {
    assert.ok(MODE_STAGES[mode].length >= 2, mode);
  }
  assert.deepEqual(MODE_STAGES.workflow, WORKFLOW_STAGES.map(s => s.label));
  assert.throws(() => startProgress('unknown'), /未知生成模式/);
});

test('运行中只把当前阶段标为进行中，百分比单调递增', () => {
  const progress = startProgress('workflow');
  const percents = [];
  for (let i = 0; i < progress.steps.length; i++) {
    const view = progressView({ ...progress, current: i });
    percents.push(view.percent);
    assert.deepEqual(view.steps.map(s => s.status), progress.steps.map((_l, j) => (j < i ? 'done' : j === i ? 'active' : 'pending')));
    assert.match(view.text, new RegExp('第 ' + (i + 1) + '/' + progress.steps.length + ' 阶段'));
  }
  assert.ok(percents.every((p, i) => i === 0 || p > percents[i - 1]));
  assert.ok(percents[percents.length - 1] < 100);
});

test('完成与失败状态标记正确', () => {
  const done = progressView({ ...startProgress('quick'), status: 'done' });
  assert.equal(done.percent, 100);
  assert.ok(done.steps.every(s => s.status === 'done'));
  const failed = progressView({ ...startProgress('deep'), current: 1, status: 'error' });
  assert.equal(failed.steps[1].status, 'error');
  assert.equal(failed.steps[0].status, 'done');
  assert.equal(failed.steps[2].status, 'pending');
  assert.equal(failed.text, '分析需求失败');
  assert.equal(progressView(null).status, 'idle');
});

test('越界阶段序号不会产生非法状态', () => {
  const view = progressView({ ...startProgress('quick'), current: 9 });
  assert.equal(view.steps[1].status, 'active');
  assert.equal(progressView({ ...startProgress('quick'), current: -3 }).steps[0].status, 'active');
});

test('未选择位置或缺文件名时给出可读原因，就绪返回空串', () => {
  assert.match(targetBlockReason(null), /尚未选择生成位置/);
  assert.match(targetBlockReason({ missing: true }), /尚未填写文件名/);
  assert.equal(targetBlockReason({ missing: false, rel: 'a/b' }), '');
});
