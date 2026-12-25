import { buildUsableCases } from './aiCases.js';
import { recoverJson } from './jsonRecovery.js';
import { FALLBACK_RULES_TEXT } from './formatSpec.js';

export const WORKFLOW_STAGES = [
  { type: 'requirement_analysis', label: '需求分析', skills: ['req-to-user-story', 'generator-testcase-xmind'] },
  { type: 'plan_review', label: '计划评审', skills: ['generator-testcase-xmind'] },
  { type: 'case_generation', label: '用例生成', skills: ['generator-testcase-excel'] },
  { type: 'case_completion', label: '场景补漏', skills: ['safe-testcase'] },
  { type: 'case_review', label: '质量评审', skills: ['review-testcase'] },
];

/**
 * 解析模型返回的 JSON；解析不出来时抛可读错误（带原文片段，便于定位是模型没输出还是输出被截断）。
 * 解析本身走 jsonRecovery：围栏、解释文字、伪 JSON、截断都能兜住。
 */
export function parseWorkflowJson(raw) {
  if (typeof raw !== 'string') return raw;
  const result = parseWorkflowJsonDetailed(raw);
  if (!result.ok) throw new Error(result.error || '模型返回的 JSON 不完整或格式错误');
  return result.value;
}

/** 同 parseWorkflowJson，但额外返回诊断信息：是否被截断、用了哪种兜底策略。 */
export function parseWorkflowJsonDetailed(raw) {
  if (typeof raw !== 'string') return { ok: true, value: raw, strategy: 'raw', truncated: false };
  return recoverJson(raw);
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

/**
 * 每个节点通过现有流式接口加载用户模板，前一节点结果作为下一节点输入。
 *
 * 容错策略（模型返回 JSON 不稳定是常态，不是异常）：
 *   1. 解析失败先重试一次（降温 + strict，提示模型只吐 JSON）；
 *   2. 还是失败就用 jsonRecovery 兜底：剥围栏、剔说明文字、修伪 JSON、回收被截断的部分；
 *   3. 截断/抢救都会记进 warnings，由界面提示用户结果不完整。
 */
export async function runCaseWorkflow({ title, content, target, stream, onStage = () => {} }) {
  const results = {};
  const warnings = [];
  let cases = [];
  let dropped = 0;
  for (const stage of WORKFLOW_STAGES) {
    onStage(stage, WORKFLOW_STAGES.indexOf(stage));
    const vars = {
      requirement_content: content,
      analysis_result: JSON.stringify(results.requirement_analysis || {}),
      plan_summary: JSON.stringify({ analysis: results.requirement_analysis, review: results.plan_review }),
      test_points: JSON.stringify(results.requirement_analysis?.test_points || []),
      cases_json: JSON.stringify(cases),
      format_rules: FALLBACK_RULES_TEXT,
    };
    try {
      let parsed = null;
      let lastError = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const payload = { type: stage.type, title, query: title || content.slice(0, 40), target, vars };
        if (attempt > 0) {
          // 重试：降温 + strict，让模型只吐 JSON（后端未升级时 strict 会被忽略，不影响流程）
          payload.temperature = 0.2;
          payload.strict = true;
        }
        const raw = await stream(payload, (meta) => {
          if (meta && meta.finishReason === 'length') {
            warnings.push(stage.label + '的输出达到模型长度上限被截断，已按可解析部分继续');
          }
        });
        const result = parseWorkflowJsonDetailed(raw);
        if (result.ok) {
          parsed = result.value;
          if (result.truncated) {
            warnings.push(stage.label + '的输出被截断，已按可解析的部分继续');
          } else if (result.strategy === 'salvaged' || result.strategy === 'repaired') {
            warnings.push(stage.label + '的输出不是标准 JSON，已自动修复后继续');
          }
          break;
        }
        lastError = new Error(result.error || '模型返回的 JSON 不完整或格式错误');
        if (result.snippet) lastError.message += '（模型返回开头：' + result.snippet + '）';
      }
      if (parsed === null || parsed === undefined) throw lastError || new Error('模型没有返回可用结果');
      if (typeof parsed !== 'object' || (Array.isArray(parsed) && !['case_generation', 'case_completion'].includes(stage.type))) {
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
      // 后端还没升级到该阶段模板时（如场景补漏），跳过这一阶段而不是让整轮失败
      if (String(error.message || '').includes('未知模板类型')) {
        warnings.push(stage.label + '阶段被跳过：后端尚未提供该阶段的提示词模板（升级后端后生效）');
        continue;
      }
      throw new Error(stage.label + '失败，' + error.message);
    }
  }
  return { cases, dropped, results, warnings };
}