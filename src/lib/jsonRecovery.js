/**
 * 模型返回 JSON 的容错解析。
 *
 * 平台向模型要结构化结果时，失败形态通常有四种：
 *   1. 直接给 JSON，但前后夹带解释文字（"好的，分析结果如下：{...}"）；
 *   2. 包在 ```json 代码块围栏里；
 *   3. "伪 JSON"：字符串里有裸换行、对象结尾多一个逗号；
 *   4. 输出被 max_tokens 截断，JSON 尾部缺一半（长需求分析最常见，也最致命）。
 *
 * 这里按「直接解析 → 剥围栏 → 截片段 → 修伪 JSON → 截断回收」逐级兜底：
 * 能救回多少救多少，而不是一句"格式错误"把整轮生成废掉。
 */

/** 去掉 BOM 与首尾空白。 */
function normalizeText(text) {
  return String(text == null ? '' : text).replace(/^\uFEFF/, '').trim();
}

/** 剥掉 ```json 围栏（围栏可以夹在解释文字中间）。 */
export function stripCodeFence(text) {
  const value = normalizeText(text);
  const match = value.match(/```(?:json|JSON)?\s*([\s\S]*?)s*```/);
  return match ? match[1].trim() : value;
}

/**
 * 从文本里截取第一个完整的 JSON 对象/数组。
 * 扫描时区分字符串字面量与转义，避免字符串里的 } ] 破坏括号配对。
 * @returns {string|null} 完整片段；未闭合（被截断）时返回 null
 */
export function extractJsonBlock(text) {
  const value = String(text == null ? '' : text);
  const start = value.search(/[{[]/);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < value.length; i++) {
    const ch = value[i];
    if (inString) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) return value.slice(start, i + 1);
      if (depth < 0) return null;
    }
  }
  return null;
}

/** 修"伪 JSON"：字符串里的裸换行/制表符转义、去掉结尾多余的逗号。 */
export function repairJsonText(text) {
  let out = '';
  let inString = false;
  let escaped = false;
  const source = String(text == null ? '' : text);
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) { escaped = false; out += ch; continue; }
      if (ch === '\\') { escaped = true; out += ch; continue; }
      if (ch === '"') { inString = false; out += ch; continue; }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') { out += '\\r'; continue; }
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    out += ch;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

/** 值是不是有内容的容器（对象/数组）：用于判断截断时能否保留该字段。 */
function isContainerWithContent(value) {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === 'object') return Object.keys(value).length > 0;
  return false;
}

/**
 * 容错 JSON 解析器：读到残缺处就停下，返回已解析成功的部分。
 * 用于回收被 max_tokens 截断的输出（丢掉末尾不完整的那一条）。
 */
export function parseJsonLoose(text) {
  const source = String(text == null ? '' : text);
  let index = 0;
  let truncated = false;

  const isSpace = (ch) => ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t';
  const skipSpace = () => { while (index < source.length && isSpace(source[index])) index++; };

  function parseString() {
    index++; // 开头的引号
    let out = '';
    while (index < source.length) {
      const ch = source[index];
      if (ch === '\\') {
        const next = source[index + 1];
        if (next === undefined) { truncated = true; index++; break; }
        if (next === 'n') out += '\n';
        else if (next === 't') out += '\t';
        else if (next === 'r') out += '\r';
        else if (next === 'b') out += '\b';
        else if (next === 'f') out += '\f';
        else if (next === 'u') {
          const hex = source.slice(index + 2, index + 6);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            out += String.fromCharCode(parseInt(hex, 16));
            index += 4;
          } else {
            truncated = true;
            out += next;
          }
        } else out += next;
        index += 2;
        continue;
      }
      if (ch === '"') { index++; return out; }
      out += ch;
      index++;
    }
    truncated = true; // 字符串没闭合
    return out;
  }

  function parseValue() {
    skipSpace();
    if (index >= source.length) { truncated = true; return null; }
    const ch = source[index];
    if (ch === '"') return parseString();
    if (ch === '{') return parseObject();
    if (ch === '[') return parseArray();
    const start = index;
    while (index < source.length && !',]}\" \t\n\r'.includes(source[index])) index++;
    const literal = source.slice(start, index);
    if (literal === 'true') return true;
    if (literal === 'false') return false;
    if (literal === 'null') return null;
    if (literal !== '' && Number.isFinite(Number(literal))) return Number(literal);
    throw new Error('无法识别的内容：' + literal.slice(0, 24));
  }

  function parseArray() {
    index++; // [
    const list = [];
    for (;;) {
      skipSpace();
      if (index >= source.length) { truncated = true; break; }
      if (source[index] === ']') { index++; break; }
      if (source[index] === ',') { index++; continue; } // 容忍多余逗号
      const before = index;
      let value;
      try { value = parseValue(); } catch { truncated = true; break; }
      if (index === before) { truncated = true; break; }
      if (truncated) break;   // 本条解析途中被截断 → 整条丢弃，不留半截用例
      list.push(value);
      skipSpace();
      if (index < source.length && source[index] === ',') { index++; continue; }
      if (index < source.length && source[index] === ']') { index++; break; }
      truncated = true;
      break;
    }
    return list;
  }

  function parseObject() {
    index++; // {
    const obj = {};
    for (;;) {
      skipSpace();
      if (index >= source.length) { truncated = true; break; }
      if (source[index] === '}') { index++; break; }
      if (source[index] === ',') { index++; continue; }
      if (source[index] !== '"') { truncated = true; break; } // 键不是字符串：截断到此处
      const key = parseString();
      skipSpace();
      if (index >= source.length) { truncated = true; break; }
      if (source[index] !== ':') { truncated = true; break; }
      index++;
      const before = index;
      let value;
      try { value = parseValue(); } catch { truncated = true; break; }
      if (index === before) { truncated = true; break; }
      if (truncated) {
        // 容器型字段保留已救回的子项；标量字段多半被拦腰截断，不可信 → 丢弃
        if (isContainerWithContent(value)) obj[key] = value;
        break;
      }
      obj[key] = value;
      skipSpace();
      if (index < source.length && source[index] === ',') { index++; continue; }
      if (index < source.length && source[index] === '}') { index++; break; }
      truncated = true;
      break;
    }
    return obj;
  }

  try {
    const value = parseValue();
    return { ok: true, value, truncated };
  } catch (error) {
    return { ok: false, value: null, truncated: true, error: error.message };
  }
}

/** 判断解析出来的值是否"有内容"（空对象/空数组不算救回来）。 */
function hasContent(value) {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === 'object') return Object.keys(value).length > 0;
  return value !== null && value !== undefined && value !== '';
}

/**
 * 主入口：把模型返回的文本尽量解析成 JSON 值。
 * @returns {{ok:boolean, value:any, strategy:string, truncated:boolean, error?:string, snippet?:string}}
 *   strategy: direct | fence | block | repaired | salvaged | failed
 */
export function recoverJson(raw) {
  const text = normalizeText(raw);
  if (!text) {
    return { ok: false, value: null, strategy: 'failed', truncated: false, error: '模型没有返回任何内容' };
  }

  // 1) 直接就是合法 JSON
  try {
    return { ok: true, value: JSON.parse(text), strategy: 'direct', truncated: false };
  } catch { /* 继续兜底 */ }

  // 2) 剥掉代码块围栏
  const unfenced = stripCodeFence(text);
  if (unfenced && unfenced !== text) {
    try {
      return { ok: true, value: JSON.parse(unfenced), strategy: 'fence', truncated: false };
    } catch { /* 继续兜底 */ }
  }

  // 3) 截取第一个完整 JSON 片段（跳过前后解释文字）
  const block = extractJsonBlock(unfenced);
  if (block) {
    try {
      return { ok: true, value: JSON.parse(block), strategy: 'block', truncated: false };
    } catch { /* 继续兜底 */ }
    try {
      return { ok: true, value: JSON.parse(repairJsonText(block)), strategy: 'repaired', truncated: false };
    } catch { /* 继续兜底 */ }
  }

  // 4) 截断回收：没闭合的 JSON 也能救回已完成的部分
  const start = unfenced.search(/[{[]/);
  const looseTarget = start >= 0 ? unfenced.slice(start) : unfenced;
  const loose = parseJsonLoose(looseTarget);
  if (loose.ok && hasContent(loose.value)) {
    return { ok: true, value: loose.value, strategy: 'salvaged', truncated: loose.truncated };
  }

  return {
    ok: false,
    value: null,
    strategy: 'failed',
    truncated: true,
    error: '模型返回的 JSON 不完整或格式错误',
    snippet: text.slice(0, 160),
  };
}
