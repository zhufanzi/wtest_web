import { buildUsableCases } from './aiCases.js';

export const WORKFLOW_STAGES = [
  { type: 'requirement_analysis', label: '需求分析', skills: ['req-to-user-story', 'generator-testcase-xmind'] },
  { type: 'plan_review', label: '计划评审', skills: ['generator-testcase-xmind'] },
  { type: 'case_generation', label: '用例生成', skills: ['generator-testcase-excel'] },
  { type: 'case_completion', label: '场景补漏', skills: ['safe-testcase'] },
  { type: 'case_review', label: '质量评审', skills: ['review-testcase'] },
];

export function parseWorkflowJson(raw) {
  if (typeof raw !== 'string') return raw;
  const value = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
  try { return JSON.parse(value); } catch { throw new Error('模型返回的 JSON 不完整或格式错误'); }
}

export function extractWorkflowCases(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return null;
  for (const key of ['cases', 'items', 'results']) {
    if (Array.isArray(value[key])) return value[key];
  }
  for (const key of ['data', 'result', 'payload']) {
    const found = extractWorkflowCases(value[key]);
    if (found) return found;
  }
  return null;
}

/** 每个节点通过现有流式接口加载用户模板，前一节点结果作为下一节点输入。 */
export async function runCaseWorkflow({ title, content, target, stream, onStage = () => {} }) {
  const results = {};
  let cases = [];
  let dropped = 0;
  for (const stage of WORKFLOW_STAGES) {
    onStage(stage);
    const vars = {
      requirement_content: content,
      analysis_result: JSON.stringify(results.requirement_analysis || {}),
      plan_summary: JSON.stringify({ analysis: results.requirement_analysis, review: results.plan_review }),
      test_points: JSON.stringify(results.requirement_analysis?.test_points || []),
      cases_json: JSON.stringify(cases),
    };
    try {
      const raw = await stream({ type: stage.type, title, query: title || content.slice(0, 40), target, vars });
      const parsed = parseWorkflowJson(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) && !['case_generation', 'case_completion'].includes(stage.type)) {
        throw new Error('模型返回的阶段结果结构错误');
      }
      results[stage.type] = parsed;
      if (stage.type === 'case_generation' || stage.type === 'case_completion') {
        const items = extractWorkflowCases(parsed);
        if (!items) throw new Error('模型未返回用例数组');
        const normalized = buildUsableCases(items, title);
        dropped += normalized.dropped;
        if (stage.type === 'case_generation' && !normalized.usable.length) throw new Error('模型未返回可执行用例');
        const names = new Set(cases.map(c => c.name));
        for (const item of normalized.usable) {
          if (names.has(item.name)) continue;
          names.add(item.name);
          cases.push(stage.type === 'case_completion'
            ? { ...item, note: Array.from(new Set([item.note, 'AI补全-场景遗漏'].filter(Boolean))).join(' · ') }
            : item);
        }
      }
    } catch (error) {
      throw new Error(stage.label + '失败，' + error.message);
    }
  }
  return { cases, dropped, results };
}
