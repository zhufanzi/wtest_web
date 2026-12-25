import { WORKFLOW_STAGES } from './aiWorkflow.js';

/** 各生成模式的阶段清单：进度条与阶段状态都以此为准。 */
export const MODE_STAGES = {
  quick: ['模型生成用例', '解析与校验'],
  workflow: WORKFLOW_STAGES.map(stage => stage.label),
  deep: ['提交需求分析', '分析需求', '评审测试计划', '分批生成', '读取用例'],
};

/** 开始一次生成：第一个阶段进入进行中。 */
export function startProgress(mode) {
  const steps = MODE_STAGES[mode];
  if (!steps) throw new Error('未知生成模式：' + mode);
  return { mode, steps: steps.slice(), current: 0, status: 'running' };
}

/**
 * 把进度状态换算成可渲染的视图。
 * 运行中按「已完成阶段 + 当前阶段一半」估算百分比，避免第一阶段停在 0%。
 */
export function progressView(progress) {
  const steps = Array.isArray(progress && progress.steps) ? progress.steps : [];
  if (!steps.length) return { status: 'idle', percent: 0, text: '', steps: [] };
  const total = steps.length;
  const current = Math.min(Math.max(Number(progress.current) || 0, 0), total - 1);
  const status = progress.status === 'done' || progress.status === 'error' ? progress.status : 'running';
  const items = steps.map((label, i) => ({
    label,
    status: status === 'done' || i < current ? 'done'
      : i === current ? (status === 'error' ? 'error' : 'active')
        : 'pending',
  }));
  const percent = status === 'done' ? 100 : Math.round(((current + 0.5) / total) * 100);
  const text = status === 'done' ? '已完成全部 ' + total + ' 个阶段'
    : status === 'error' ? steps[current] + '失败'
      : '第 ' + (current + 1) + '/' + total + ' 阶段：' + steps[current];
  return { status, percent, text, steps: items };
}

/** 未指定生成位置时返回可读原因；已就绪返回空串。 */
export function targetBlockReason(target) {
  if (!target) return '尚未选择生成位置：请先在「生成位置」里选择项目/目录。';
  if (target.missing) return '尚未填写文件名：请在「生成位置」里填写新文件名，或选择已有文件。';
  return '';
}
