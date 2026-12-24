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
/**
 * 从一个「步骤/预期」对象里取出真正的文本。
 *
 * 模型对单条步骤的对象化写法五花八门：{text}、{action}、{description}、
 * {step:'进入页面'}、{步骤:'...'}，甚至 {step:1, action:'进入页面'} 混排。
 * 只认 text/content/value 会把后者整片丢成空字符串——正是「只有名称没有步骤」的来源之一。
 */
function objectText(item) {
  const prefer = ['text', 'content', 'action', 'description', 'detail', 'title', 'name', 'value',
    '操作', '步骤', '内容', '描述'];
  for (const key of prefer) {
    const v = item[key];
    if (v !== undefined && v !== null && typeof v !== 'object' && String(v).trim()) return String(v).trim();
  }
  // 兜底：取对象里最后一个非空字符串（顺序字段名可能不在白名单里）
  const strings = Object.values(item).filter(v => typeof v === 'string' && v.trim());
  return strings.length ? strings[strings.length - 1].trim() : '';
}

export function toNumberedText(value) {
  const list = Array.isArray(value)
    ? value
    : (value === null || value === undefined || value === '' ? [] : [value]);
  const items = list
    .map(item => {
      if (item === null || item === undefined) return '';
      if (typeof item === 'string') return item.trim();
      if (typeof item === 'object') {
        // 对象里可能还嵌着数组（{steps:[...]}），先摊平再取文本
        const nested = ['steps', 'items', 'list', '步骤']
          .map(k => item[k])
          .find(v => Array.isArray(v) && v.length);
        if (nested) return toNumberedText(nested);
        return objectText(item);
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
  let input = value;
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    // 形如 {"1":"进入页面","2":"提交"} 的映射形态按数字键排序后当数组处理；
    // 其它对象（{step,action}）交给 toNumberedText 走对象取文本。
    const keys = Object.keys(input);
    input = keys.length && keys.every(k => /^[0-9]+$/.test(k))
      ? keys.slice().sort((a, b) => Number(a) - Number(b)).map(k => input[k])
      : [input];
  }
  const raw = Array.isArray(input) ? toNumberedText(input) : String(input == null ? '' : input);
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

/** 键名归一：去掉大小写、空格、下划线、连字符与常见标点，便于「按语义找键」。 */
function normKey(key) {
  return String(key == null ? '' : key).toLowerCase().replace(/[\s_\-·.、:：()（）\[\]]/g, '');
}

/** 判断一个值是否「有内容」（空串/空数组/全空对象都算没有）。 */
function isFilled(value) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return Boolean(value.trim());
  if (Array.isArray(value)) return value.some(v => isFilled(v));
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

/**
 * 取值：先按精确字段名，再按关键词包含（都在归一化后的键名上比较）。
 *
 * 为什么必须模糊：模型对同义字段的写法极不稳定——steps / test_steps / testSteps /
 * 步骤 / 操作步骤 / testProcedure 都出现过，精确匹配一旦对不上，整列就落成空串。
 * 这就是「生成结果 24 条全缺步骤与预期」的根因形态：名称、模块、优先级对得上，
 * 唯独这两列被静默丢空。
 */
function pickField(source, names = [], keywords = []) {
  if (!source || typeof source !== 'object') return '';
  for (const name of names) {
    if (isFilled(source[name])) return source[name];
  }
  const keys = Object.keys(source);
  for (const keyword of keywords) {
    const target = normKey(keyword);
    if (!target) continue;
    for (const key of keys) {
      if (normKey(key).includes(target) && isFilled(source[key])) return source[key];
    }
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
  let source = item || {};

  // 少数模型会把用例再包一层（{case:{...}} / {data:{...}} / {caseInfo:{...}}），
  // 直接取顶层字段会全空，这里按常见包装键剥一层。
  if (!isFilled(pickField(source, ['name', 'case_name', 'title'], ['用例名称', '名称', '标题']))) {
    for (const wrap of ['case', 'caseInfo', 'case_info', 'data', 'item', 'content']) {
      const nested = source[wrap];
      if (nested && typeof nested === 'object' && !Array.isArray(nested)
        && isFilled(pickField(nested, ['name', 'case_name', 'title'], ['用例名称', '名称', '标题']))) {
        source = nested;
        break;
      }
    }
  }

  const name = String(pickField(source, ['name', 'case_name', 'title'], ['用例名称', '名称', '标题']) || '').trim();
  const module = String(pickField(source, ['module', 'module_name'], ['模块']) || '').trim();
  // 场景：平台契约是 scenario，testgen 用 test_point；两者都没有时回退模块名
  const scenario = String(pickField(source, ['scenario', 'test_point', 'scene'], ['场景', '测试点']) || '').trim() || module;
  return {
    product: String(pickField(source, ['product', 'product_name'], ['产品']) || '').trim(),
    module,
    req: String(pickField(source, ['req', 'requirement_clause', 'requirement'], ['需求']) || '').trim(),
    scenario,
    name,
    precondition: String(pickField(source, ['precondition', 'preconditions', 'pre_condition'], ['前置', '前提']) || '').trim(),
    // 步骤与预期是「内容列」，允许的键名变体最多，按关键词兜底
    steps: normalizeNumberedText(pickField(source,
      ['steps', 'test_steps', 'testSteps', 'step', 'procedure'],
      ['step', '步骤', '操作步骤', '执行步骤'])),
    expected: normalizeNumberedText(pickField(source,
      ['expected', 'expected_results', 'expectations', 'expected_result', 'expectedResult'],
      ['expect', '预期', '期望', '预期结果'])),
    priority: toPlatformPriority(pickField(source, ['priority', 'priority_level', 'level'], ['优先级', '等级']) || ''),
    type: String(pickField(source, ['type', 'case_type', 'caseType'], ['类型']) || '').trim() || DEFAULT_TYPE,
    phase: String(pickField(source, ['phase', 'stage'], ['阶段']) || '').trim() || DEFAULT_PHASE,
    // testgen 的 status 是内部枚举，与平台口径不同，一律按「未执行」入库
    status: DEFAULT_STATUS,
    note: String(pickField(source, ['note', 'remark', 'remarks'], ['备注', '说明']) || '').trim() || buildNote(source),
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
