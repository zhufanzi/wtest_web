/**
 * 用例格式契约（前端侧）。
 *
 * 后端的 cloudflare/worker/src/ai/formatSpec.js 是唯一事实来源，这里做两件事：
 *   1. 兜底副本：接口不可用（本地离线 dev / 后端未部署）时仍能展示与校验；
 *   2. 写入前的归一化与校验：模型输出常带「P3 / 数字优先级 / 步骤是数组 / 单行字段里塞换行」
 *      等偏差，一律在这里收敛成平台 CSV 能落盘的形状，硬性错误阻断写入。
 *
 * 字段顺序必须与 src/lib/constants.js 的 HDR_FULL 完全一致（有单测守护）。
 */

import { HDR_FULL } from './constants.js';
import { normPriority, normStatus } from './csv.js';
import { toNumberedText } from './testgenMap.js';

export const FORMAT_VERSION = 2;

/** 兜底字段表（顺序即 CSV 表头顺序）。 */
export const FALLBACK_FIELDS = [
  { key: 'product', label: '所属产品', required: false, rule: '产品名称，可留空' },
  { key: 'module', label: '所属模块', required: true, rule: '业务模块名，与测试计划中的模块保持一致' },
  { key: 'req', label: '相关研发需求', required: false, rule: '需求编号或章节，可留空' },
  { key: 'scenario', label: '所属场景', required: false, rule: '场景名；留空时平台用模块名回填' },
  { key: 'name', label: '用例名称', required: true, rule: '一句话只验证一个点；同一文件内不得重名' },
  { key: 'precondition', label: '前置条件', required: false, rule: '前置数据或状态，可留空' },
  { key: 'steps', label: '步骤', required: true, rule: '纯文本，「1. 2. 3.」编号并以换行分隔' },
  { key: 'expected', label: '预期', required: true, rule: '与步骤一一对应的编号换行文本' },
  { key: 'priority', label: '优先级', required: true, rule: '只能是 P0 / P1 / P2；P3 与数字会归一化' },
  { key: 'type', label: '用例类型', required: false, rule: '默认「功能测试」' },
  { key: 'phase', label: '适用阶段', required: false, rule: '默认「功能测试阶段」' },
  { key: 'status', label: '用例状态', required: false, rule: '未执行 / 通过 / 失败 / 阻塞；新用例为「未执行」' },
  { key: 'note', label: '执行备注', required: false, rule: '执行说明，可留空' },
  { key: 'no', label: '用例编号', required: false, rule: '正整数；为空时平台按顺序补齐' },
  { key: 'executedAt', label: '执行时间', required: false, rule: '毫秒时间戳；未执行时为空' },
];

export const FALLBACK_HEADERS = FALLBACK_FIELDS.map(f => f.label);
export const PRIORITY_VALUES = ['P0', 'P1', 'P2'];
export const STATUS_VALUES = ['未执行', '通过', '失败', '阻塞'];
export const DEFAULT_TYPE = '功能测试';
export const DEFAULT_PHASE = '功能测试阶段';

/** 离线兜底规则文案（精简版；完整规则由后端 /api/ai/format-spec 提供）。 */
export const FALLBACK_RULES_TEXT = `## 输出格式硬性要求（必须遵守）

1. 只输出 JSON 数组，不要 Markdown 代码块围栏，不要任何解释文字。
2. 字段只能取：module、name、steps、expected、priority（必填）；scenario、precondition、req、type、phase、note（可选）。
3. 不要输出 status 与 no：新增用例一律「未执行」，编号由平台补齐。
4. steps / expected 用「1. 2. 3.」编号并以换行分隔，编号从 1 连续。
5. priority 只能是 P0 / P1 / P2，不得输出 P3 或纯数字。
6. 除 steps 与 expected 之外，其它字段一律单行。`;

/** 单行字段：写入前把换行压成空格。 */
const SINGLE_LINE_KEYS = ['product', 'module', 'req', 'scenario', 'name', 'precondition', 'type', 'phase', 'note'];

/** 把可能有换行的值压成单行。 */
export function toSingleLine(value) {
  return String(value == null ? '' : value).replace(/\r\n|\r|\n/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * 编号文本归一：把「1、」「1)」「①」「- 」等都改成平台约定的「1. 」并重新连续编号。
 * 已经规范的文本原样返回（幂等，重复调用不会变成「1. 1. x」）。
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

/** 统计编号文本的条目数，用于「步骤与预期条数不一致」提示。 */
export function countNumberedItems(text) {
  const value = String(text == null ? '' : text).trim();
  if (!value) return 0;
  return value.split('\n').filter(line => line.trim()).length;
}

/**
 * 把一条（可能来自模型的）用例归一成平台可落盘的形状。
 * 不抛异常：无法修复的值退化为平台默认值，由 validateCaseFormat 负责报错。
 */
export function normalizeCaseForWrite(input) {
  const source = input || {};
  const out = {};
  for (const field of FALLBACK_FIELDS) {
    const key = field.key;
    if (key === 'steps' || key === 'expected') {
      out[key] = normalizeNumberedText(source[key]);
    } else if (key === 'priority') {
      out[key] = normPriority(source[key]);
    } else if (key === 'status') {
      out[key] = normalizeStatusValue(source[key]);
    } else if (key === 'type') {
      out[key] = toSingleLine(source[key]) || DEFAULT_TYPE;
    } else if (key === 'phase') {
      out[key] = toSingleLine(source[key]) || DEFAULT_PHASE;
    } else if (key === 'no') {
      const no = parseInt(source[key], 10);
      out[key] = Number.isFinite(no) && no > 0 ? no : 0;
    } else if (key === 'executedAt') {
      const at = parseInt(source[key], 10);
      out[key] = Number.isFinite(at) && at > 0 ? at : 0;
    } else {
      out[key] = toSingleLine(source[key]);
    }
  }
  // 场景留空时用模块名回填，与 testgenMap 的映射口径一致
  if (!out.scenario) out.scenario = out.module;
  return out;
}

/** 状态白名单归一：非平台取值一律按「未执行」。 */
export function normalizeStatusValue(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return STATUS_VALUES[0];
  return normStatus(raw);
}

/**
 * 写入前校验。
 *
 * errors：阻断写入（缺名称/缺步骤/缺预期/优先级非法/同批重名）；
 * warnings：允许写入但提示（步骤与预期条数不一致、模块为空）。
 * @returns {{errors: string[], warnings: string[]}}
 */
export function validateCaseFormat(cases) {
  const errors = [];
  const warnings = [];
  const seen = new Map();
  (cases || []).forEach((c, i) => {
    const no = i + 1;
    const name = toSingleLine(c && c.name);
    if (!name) {
      errors.push(`第 ${no} 条：用例名称为空`);
    } else if (seen.has(name)) {
      errors.push(`第 ${no} 条：用例名称与第 ${seen.get(name) + 1} 条重复（${name}）`);
    } else {
      seen.set(name, i);
    }
    const steps = String((c && c.steps) || '').trim();
    const expected = String((c && c.expected) || '').trim();
    if (!steps) errors.push(`第 ${no} 条：缺少步骤`);
    if (!expected) errors.push(`第 ${no} 条：缺少预期结果`);
    const priority = String((c && c.priority) || '').trim();
    if (!PRIORITY_VALUES.includes(priority)) {
      errors.push(`第 ${no} 条：优先级非法（${priority || '空'}），只能是 P0/P1/P2`);
    }
    if (!toSingleLine(c && c.module)) warnings.push(`第 ${no} 条：所属模块为空，落盘后无法按模块筛选`);
    const stepCount = countNumberedItems(steps);
    const expectedCount = countNumberedItems(expected);
    if (steps && expected && stepCount !== expectedCount) {
      warnings.push(`第 ${no} 条：步骤 ${stepCount} 条、预期 ${expectedCount} 条，条数不一致`);
    }
  });
  return { errors, warnings };
}

/** 表头顺序自检：契约与平台 CSV 表头是否一致。 */
export function headersMatchContract(fields) {
  const headers = (fields && fields.length ? fields : FALLBACK_FIELDS).map(f => f.label);
  return headers.length === HDR_FULL.length && headers.every((h, i) => h === HDR_FULL[i]);
}
