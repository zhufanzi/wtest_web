/**
 * AI 组件 SSR 渲染冒烟检查。
 *
 * 覆盖：组件能否渲染、关键文案是否出现、用例校验提示是否正确。
 * 注意：SSR 不执行 react-aria 的 collection 逻辑，「Tabs/Select 结构错误」
 * 这类问题 SSR 抓不到——那由 ai-client-render-check.mjs（jsdom）负责。
 *
 * 运行：
 *   npx vite build --ssr scripts/ai-render-check.mjs --outDir .tmp-ssr
 *   node .tmp-ssr/ai-render-check.js
 */
import React from 'react';
import { renderToString } from 'react-dom/server';

if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
}

const { AuthProvider } = await import('../src/app/AuthProvider.jsx');
const { AppProvider } = await import('../src/app/AppProvider.jsx');
const AiWorkspace = (await import('../src/components/ai/AiWorkspace.jsx')).default;
const AiCasePreview = (await import('../src/components/ai/AiCasePreview.jsx')).default;
const AiLlmSettings = (await import('../src/components/ai/AiLlmSettings.jsx')).default;
const AiPromptSettings = (await import('../src/components/ai/AiPromptSettings.jsx')).default;

const strip = (h) => String(h).replace(/<!--[\s\S]*?-->/g, '');
const actions = { toast: () => {}, confirm: () => {}, openDialog: () => {}, closeDialog: () => {}, writeFileToPath: async () => true };
const wrap = (el) => React.createElement(AuthProvider, null, React.createElement(AppProvider, null, el));

const results = [];
const check = (name, fn) => {
  try {
    const html = strip(renderToString(wrap(fn())));
    results.push([name, html.length > 0]);
    return html;
  } catch (error) {
    results.push([name, 'ERR: ' + (error && error.message ? error.message : String(error))]);
    return '';
  }
};

const wsHtml = check('AiWorkspace 渲染', () => React.createElement(AiWorkspace, {
  actions, initialTarget: null, onCommitCases: async () => ({ ok: true }),
}));
results.push(['AiWorkspace 含快速/深度模式', wsHtml.includes('快速生成') && wsHtml.includes('深度生成')]);
results.push(['AiWorkspace 含需求输入区', wsHtml.includes('需求标题') && wsHtml.includes('上传需求文档')]);
results.push(['AiWorkspace 有生成位置区块', wsHtml.includes('生成位置')]);
results.push(['AiWorkspace 位置未选时给出提示', wsHtml.includes('尚未选择生成位置')]);
results.push(['AiWorkspace 有选择位置按钮', wsHtml.includes('选择位置')]);

const pvHtml = check('AiCasePreview 渲染', () => React.createElement(AiCasePreview, {
  cases: [{ name: '登录成功', module: '登录', steps: '1. 输入', expected: '1. 成功', priority: 'P1' }],
  selected: new Set([0]), onToggle: () => {}, onToggleAll: () => {}, onCommit: () => {}, busy: false,
}));
results.push(['AiCasePreview 含用例与入库按钮', pvHtml.includes('登录成功') && pvHtml.includes('写入所选用例')]);

const badHtml = check('AiCasePreview 校验提示', () => React.createElement(AiCasePreview, {
  cases: [{ name: '', module: 'x', steps: '', expected: '', priority: 'P9' }],
  selected: new Set(), onToggle: () => {}, onToggleAll: () => {}, onCommit: () => {}, busy: false,
}));
results.push(['AiCasePreview 检出缺步骤', badHtml.includes('缺少步骤')]);
results.push(['AiCasePreview 检出非法优先级', badHtml.includes('优先级非法')]);

const llmHtml = check('AiLlmSettings 渲染', () => React.createElement(AiLlmSettings, { actions }));
results.push(['AiLlmSettings 含模型设置', llmHtml.includes('模型设置')]);

const prHtml = check('AiPromptSettings 渲染', () => React.createElement(AiPromptSettings, { actions }));
results.push(['AiPromptSettings 含模板区', prHtml.includes('提示词模板')]);

let ok = true;
for (const [name, value] of results) {
  const pass = value === true;
  console.log((pass ? 'PASS' : 'FAIL') + ' - ' + name + (typeof value === 'string' ? ' ' + value : ''));
  if (!pass) ok = false;
}
console.log(ok ? 'ALL_COMPONENTS_RENDER_OK' : 'COMPONENT_RENDER_FAILED');
process.exit(ok ? 0 : 1);
