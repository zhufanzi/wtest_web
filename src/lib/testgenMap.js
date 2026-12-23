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

/**
 * 编号文本归一（幂等）：把「1、」「1)」「- 」等写法统一成平台的「1. 」并重新连续编号。
 *
 * 为什么放在这里：生成链路有两条数据来源，字段形态不同却都要落到同一份「编号换行文本」：
 *   - testgen 深度生成给的是数组（test_steps / expected_results）；
 *   - 平台内置提示词给的是纯文本（steps / expected），可能已经带编号，也可能是多行裸文本。
 * 两种情况都过这一个函数，避免出现「1. 1. 进入页面」这种重复编号。
 */
export function normalizeNumberedText(value) {
  const raw = Array.isArray(value) ? toNumberedText(value) : String(value == null ? '' : value);
  const lines = raw
    .replace(/\r\n|\r/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);
  if (!lines.length) return '';
  const stripped = lines.map(line => line
    .replace(/^[0-9]+\s*[.．、:：)）]\s*/, '')
    .replace(/^[（(]\s*[0-9]+\s*[)）]\s*/, '')
    .replace(/^[-–—*·]\s*/, '')
    .trim());
  return stripped
    .map((text, i) => (text ? `${i + 1}. ${text}` : ''))
    .filter(Boolean)
    .join('\n');
}

/** 取第一个「有内容」的值：字符串非空白、数组非空，其它按真值判断。 */
function pick() {
  for (let i = 0; i < arguments.length; i++) {
    const value = arguments[i];
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' && !value.trim()) continue;
    if (Array.isArray(value) && !value.length) continue;
    return value;
  }
  return '';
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
  // 场景：平台契约是 scenario，testgen 用 test_point；两者都没有时回退模块名
  const scenario = String(pick(source.scenario, source.test_point) || '').trim() || module;
  return {
    product: String(source.product || '').trim(),
    module,
    req: String(pick(source.req, source.requirement_clause)).trim(),
    scenario,
    name,
    precondition: String(pick(source.precondition, source.preconditions)).trim(),
    // 两条链路字段名不同：平台提示词输出 steps/expected 纯文本，testgen 输出数组。
    // 只认 testgen 的名字会把这些用例的步骤与预期整片丢掉（曾经就是「只有名称和优先级」）。
    steps: normalizeNumberedText(pick(source.steps, source.test_steps)),
    expected: normalizeNumberedText(pick(source.expected, source.expected_results, source.expectations)),
    priority: toPlatformPriority(source.priority),
    type: String(pick(source.type, source.case_type)).trim() || DEFAULT_TYPE,
    phase: String(source.phase || '').trim() || DEFAULT_PHASE,
    // testgen 的 status 是内部枚举，与平台口径不同，一律按「未执行」入库
    status: DEFAULT_STATUS,
    note: String(source.note || '').trim() || buildNote(source),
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
