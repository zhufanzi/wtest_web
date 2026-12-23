/**
 * testgen 用例 → 平台用例的映射。
 *
 * 两边字段口径不同，必须在这里统一：
 *   - testgen 的 test_steps / expected_results 是 JSON 数组，平台 CSV 要的是
 *     「1. 2. 3.」编号换行字符串；
 *   - testgen 的 priority 含 P3，平台只有 P0/P1/P2（normPriority 负责归一）；
 *   - testgen 的 status 是内部整数枚举（DRAFT/PENDING_REVIEW/...），
 *     平台的 status 是「未执行/通过/失败/阻塞」，不能直接搬。
 */

import { normPriority, toCSV } from './csv.js';

/** 平台默认字段。 */
export const DEFAULT_TYPE = '功能测试';
export const DEFAULT_PHASE = '功能测试阶段';
export const DEFAULT_STATUS = '未执行';

/**
 * 把数组转成平台的编号换行字符串。
 * 空数组返回空串（不是 "undefined"），避免写进 CSV 后出现脏数据。
 */
export function toNumberedText(value) {
  const list = Array.isArray(value)
    ? value
    : (value === null || value === undefined || value === '' ? [] : [value]);
  const items = list
    .map(item => {
      if (item === null || item === undefined) return '';
      if (typeof item === 'string') return item.trim();
      // 少数情况下模型会返回 {text: "..."} 之类的对象
      if (typeof item === 'object') {
        const text = item.text ?? item.content ?? item.value ?? item.step ?? '';
        return String(text).trim();
      }
      return String(item).trim();
    })
    .filter(Boolean);
  if (!items.length) return '';
  return items.map((text, i) => `${i + 1}. ${text}`).join('\n');
}

/** 平台优先级归一：P3 → P2，数字/中文优先级统一。 */
export function toPlatformPriority(priority) {
  return normPriority(priority);
}

/** 备注里记录 AI 生成痕迹与置信度，方便后续追溯。 */
export function buildNote(source) {
  const parts = ['AI生成'];
  const level = String(source.confidence_level || '').trim();
  const score = Number(source.confidence_score);
  if (level) parts.push('置信度 ' + level);
  else if (Number.isFinite(score) && score > 0) parts.push('置信度 ' + score.toFixed(2));
  const id = source.case_id || source.id;
  if (id !== undefined && id !== null) parts.push('来源 ' + id);
  return parts.join(' · ');
}

/**
 * 单条 testgen 用例 → 平台用例对象（不含 id / no，由调用方补）。
 * @param {object} item testgen /api/cases 的 item
 */
export function toPlatformCase(item) {
  const source = item || {};
  const name = String(source.name || '').trim();
  const module = String(source.module || '').trim();
  const scenario = String(source.test_point || '').trim() || module;
  return {
    product: '',
    module,
    req: String(source.requirement_clause || '').trim(),
    scenario,
    name,
    precondition: String(source.preconditions || '').trim(),
    steps: toNumberedText(source.test_steps),
    expected: toNumberedText(source.expected_results),
    priority: toPlatformPriority(source.priority),
    type: String(source.case_type || '').trim() || DEFAULT_TYPE,
    phase: DEFAULT_PHASE,
    // testgen 的 status 是内部枚举，与平台口径不同，一律按「未执行」入库
    status: DEFAULT_STATUS,
    note: buildNote(source),
    no: 0,
    executedAt: 0,
  };
}

/** 批量转换，并过滤掉没有名称的条目。 */
export function toPlatformCases(items) {
  return (items || [])
    .map(toPlatformCase)
    .filter(c => c.name);
}

/** 把平台用例数组转成 CSV 文本（BOM + CRLF，与平台既有导出完全一致）。 */
export function platformCasesToCsv(cases) {
  return toCSV((cases || []).map(c => ({ c })), true);
}

/**
 * 校验用例是否可以入库，给出可读的问题列表。
 * 返回空数组表示校验通过。
 */
export function validateCases(cases) {
  const problems = [];
  const seen = new Map();
  (cases || []).forEach((c, i) => {
    const no = i + 1;
    const rawName = String(c.name || '').trim();
    if (!rawName) {
      problems.push(`第 ${no} 条：用例名称为空`);
      // 名称为空时仍要检查其余字段：一条用例可能同时有多个问题，
      // 不能因为名称缺失就跳过步骤/优先级检查。
    } else if (seen.has(rawName)) {
      problems.push(`第 ${no} 条：用例名称与第 ${seen.get(rawName) + 1} 条重复（${rawName}）`);
    } else {
      seen.set(rawName, i);
    }
    if (!String(c.steps || '').trim()) problems.push(`第 ${no} 条：缺少步骤`);
    if (!String(c.expected || '').trim()) problems.push(`第 ${no} 条：缺少预期结果`);
    if (!['P0', 'P1', 'P2'].includes(c.priority)) {
      problems.push(`第 ${no} 条：优先级非法（${c.priority}）`);
    }
  });
  return problems;
}
