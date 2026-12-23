/**
 * 客户端渲染冒烟检查（jsdom）。
 *
 * 为什么要它：SSR（renderToString）不执行 react-aria 的 collection 逻辑，
 * 「collection 组件放错父级」在 SSR 下静默通过、到浏览器才炸。
 * 例：HeroUI v3 的 Tabs 必须写成 Tabs > Tabs.List > Tabs.Tab + Tabs.Panel；
 * 用 v2 的 <Tabs><Tab title>children</Tab></Tabs> 写法，SSR 通过，
 * 但浏览器里一点就抛 "cannot be rendered outside a collection"。
 * 本检查用真实 DOM + createRoot 渲染，能复现这类问题。
 *
 * 运行（需先 npm i --no-save jsdom）：
 *   npx vite build --ssr scripts/ai-client-render-check.mjs --outDir .tmp-client
 *   node .tmp-client/ai-client-render-check.js
 */
import React from 'react';

const { JSDOM } = await import('jsdom');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true,
});
const define = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
define('window', dom.window);
define('document', dom.window.document);
define('navigator', dom.window.navigator);
define('HTMLElement', dom.window.HTMLElement);
define('Element', dom.window.Element);
define('Node', dom.window.Node);
define('Event', dom.window.Event);
define('CustomEvent', dom.window.CustomEvent);
define('MouseEvent', dom.window.MouseEvent);
define('KeyboardEvent', dom.window.KeyboardEvent);
define('FocusEvent', dom.window.FocusEvent);
define('getComputedStyle', dom.window.getComputedStyle.bind(dom.window));
// react-aria 会直接引用这些 DOM 全局；jsdom 有对应类，需显式桥接到 globalThis
define('HTMLTextAreaElement', dom.window.HTMLTextAreaElement);
define('HTMLInputElement', dom.window.HTMLInputElement);
define('HTMLButtonElement', dom.window.HTMLButtonElement);
define('HTMLSelectElement', dom.window.HTMLSelectElement);
define('NodeFilter', dom.window.NodeFilter);
define('CSS', dom.window.CSS || { supports: () => false, escape: (s) => String(s) });
define('DOMRect', dom.window.DOMRect);
define('Range', dom.window.Range);
define('Text', dom.window.Text);
define('SVGElement', dom.window.SVGElement);
define('MutationObserver', dom.window.MutationObserver);
define('DOMParser', dom.window.DOMParser);
define('XMLSerializer', dom.window.XMLSerializer);
define('HTMLCollection', dom.window.HTMLCollection);
define('NodeList', dom.window.NodeList);
define('DataTransfer', dom.window.DataTransfer || class {});
define('DragEvent', dom.window.DragEvent || dom.window.MouseEvent);
// jsdom 的 Element 没有 scrollTo / scrollIntoView，react-aria 的键盘导航会调用它们。
// 这属于环境缺口，补空实现即可（真实浏览器里存在）。
dom.window.Element.prototype.scrollTo = dom.window.Element.prototype.scrollTo || function () {};
dom.window.Element.prototype.scrollIntoView = dom.window.Element.prototype.scrollIntoView || function () {};
define('requestAnimationFrame', (cb) => setTimeout(cb, 0));
define('cancelAnimationFrame', (id) => clearTimeout(id));

const store = new Map();
store.set('tc_auth_token', 'unit-test-token');
store.set('tc_auth_username', 'tester');
store.set('tc_auth_expires', String(Date.now() + 3600000));
define('localStorage', {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); }, clear: () => { store.clear(); },
});
define('ResizeObserver', class { observe(){} unobserve(){} disconnect(){} });
define('IntersectionObserver', class { observe(){} unobserve(){} disconnect(){} });
define('matchMedia', (q) => ({
  matches: false, media: q, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
}));

// 采集所有错误消息（不打印，避免噪音）
const messages = [];
const origError = console.error;
console.error = (...args) => { messages.push(args.map(a => (a && a.message) ? a.message : String(a)).join(' ')); };

const { createRoot } = await import('react-dom/client');
const { AuthProvider } = await import('../src/app/AuthProvider.jsx');
const { AppProvider } = await import('../src/app/AppProvider.jsx');
const AiDialog = (await import('../src/components/dialogs/AiDialog.jsx')).default;

const actions = {
  toast: () => {}, confirm: () => {}, openDialog: () => {}, closeDialog: () => {},
  patchDialog: () => {}, pop: () => {}, writeFileToPath: async () => true,
};
// 在挂载前装好 fetch 桩：AiLlmSettings 在挂载时就会拉取配置与提供商列表，
// 桩装晚了会拿到空列表，导致后续「编辑/测试连接」检查无从触发。
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const target = String(url);
  const method = String(init?.method || 'GET').toUpperCase();
  if (target.includes('/llm-configs/test')) {
    return new Response(JSON.stringify({ ok: true, latencyMs: 321 }), { status: 200 });
  }
  if (target.includes('/llm-configs/models')) {
    return new Response(JSON.stringify({ models: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] }), { status: 200 });
  }
  if (target.includes('/format-spec')) {
    return new Response(JSON.stringify({
      version: 2,
      fields: [
        { key: 'product', label: '所属产品', required: false, rule: '产品名称，可留空' },
        { key: 'module', label: '所属模块', required: true, rule: '业务模块名' },
      ],
      headers: ['所属产品', '所属模块'],
      rulesText: '## 输出格式硬性要求\n1. 只输出 JSON 数组。',
      priorityValues: ['P0', 'P1', 'P2'],
    }), { status: 200 });
  }
  if (target.includes('/llm-configs/providers')) {
    return new Response(JSON.stringify({ providers: [
      { id: 'deepseek', label: 'DeepSeek', base_url: 'https://api.deepseek.com/v1' },
      { id: 'qwen', label: '通义千问', base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
      { id: 'custom', label: '自定义兼容接口', base_url: '' },
    ] }), { status: 200 });
  }
  if (target.includes('/llm-configs')) {
    if (method === 'GET') {
      return new Response(JSON.stringify({ configs: [{
        id: 'c1', name: '我的 DeepSeek', provider: 'deepseek', baseUrl: '',
        modelId: 'deepseek-chat', apiKeyHint: 'sk-****1234', timeout: 120, isDefault: true,
      }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, id: 'c1' }), { status: 200 });
  }
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
};

const root = createRoot(document.getElementById('root'));
root.render(
  React.createElement(AuthProvider, null,
    React.createElement(AppProvider, null,
      React.createElement(AiDialog, { dialog: { id: '1', target: null }, actions })
    )
  )
);
await new Promise((r) => setTimeout(r, 150));

console.error = origError;
const text = document.body.textContent || '';
const collectionErrors = messages.filter(m => /collection|Cannot be rendered/i.test(m));

const checks = {
  '无 collection 错误': collectionErrors.length === 0,
  'DOM 内容非空': text.trim().length > 0,
  '含模型设置标签': text.includes('模型设置'),
  '含提示词标签': text.includes('提示词'),
  '含工作台内容': text.includes('快速生成') || text.includes('需求标题'),
};
let ok = true;
for (const [k, v] of Object.entries(checks)) { console.log((v ? 'PASS' : 'FAIL') + ' - ' + k); if (!v) ok = false; }
if (collectionErrors.length) {
  console.log('--- collection 错误 ---');
  collectionErrors.slice(0, 3).forEach(e => console.log(e.slice(0, 240)));
}
console.log('总错误条数: ' + messages.length);
console.log('--- 前 5 条错误（判断是环境限制还是产品缺陷）---');
messages.slice(0, 5).forEach((m, i) => console.log(String(i+1) + '. ' + m.slice(0, 180)));

// 生成位置：应显示路径；未指定时给出明确提示（本次需求）
try {
  const text0 = document.body.textContent || '';
  const hasLocTitle = text0.includes('生成位置');
  const hasPickerBtn = Boolean(Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').trim() === '选择位置'));
  console.log((hasLocTitle ? 'PASS' : 'FAIL') + ' - 工作台有「生成位置」区块');
  console.log((hasPickerBtn ? 'PASS' : 'FAIL') + ' - 有「选择位置」按钮');
  if (!hasLocTitle || !hasPickerBtn) ok = false;

  // 点开选择位置，应出现级联器（项目列）
  const pickBtn = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').trim() === '选择位置');
  if (pickBtn) {
    pickBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 200));
    const pickerHtml = document.querySelector('.ai-loc-picker');
    const text1 = document.body.textContent || '';
    console.log((pickerHtml ? 'PASS' : 'FAIL') + ' - 点开后渲染级联器');
    console.log((text1.includes('项目') ? 'PASS' : 'FAIL') + ' - 级联器有项目列');
    if (!pickerHtml) ok = false;
  }
} catch (e) {
  console.log('FAIL - 生成位置检查异常: ' + e.message.slice(0, 140));
  ok = false;
}


// 切到「模型设置」并展开表单，确认提供商下拉有可选项（本次报错的直接场景）
try {
  const tabs = document.querySelectorAll('[role="tab"]');
  const modelsTab = Array.from(tabs).find(t => (t.textContent || '').includes('模型设置'));
  if (modelsTab) {
    modelsTab.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 120));
    const addBtn = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').includes('添加模型'));
    if (addBtn) {
      addBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 120));
      // 未展开时 popover 只渲染选中项，需先点开下拉再断言全部选项
      const trigger = document.querySelector('[aria-label="提供商"], [role="combobox"]')
        || Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').includes('DeepSeek'));
      if (trigger) {
        trigger.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
      }
      const bodyText = document.body.textContent || '';
      const optionCount = document.querySelectorAll('[role="option"]').length;
      const checks2 = {
        '提供商下拉已展开（有 option）': optionCount > 0,
        '含 DeepSeek 选项': bodyText.includes('DeepSeek'),
        '含自定义兼容接口选项': bodyText.includes('自定义兼容接口'),
        '含通义千问选项': bodyText.includes('通义千问'),
      };
      for (const [k2, v2] of Object.entries(checks2)) {
        console.log((v2 ? 'PASS' : 'FAIL') + ' - ' + k2);
        if (!v2) ok = false;
      }
    } else {
      console.log('FAIL - 未找到「添加模型」按钮');
      ok = false;
    }
  } else {
    console.log('FAIL - 未找到「模型设置」标签');
    ok = false;
  }
} catch (e) {
  console.log('FAIL - 模型设置交互异常: ' + e.message.slice(0, 140));
  ok = false;
}


// 模型设置：测试连接必须给出可见反馈（本次「点了没反应」的回归检查）
try {
  const clickByText = (txt) => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').trim().includes(txt));
    if (btn) btn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    return Boolean(btn);
  };

  // 重新进入模型设置以加载桩数据
  clickByText('生成');
  await new Promise((r) => setTimeout(r, 120));
  clickByText('模型设置');
  await new Promise((r) => setTimeout(r, 200));

  const bodyText = () => document.body.textContent || '';
  const checks3 = {
    '已加载模型配置行': bodyText().includes('我的 DeepSeek'),
    '有「编辑」按钮': Boolean(Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').trim() === '编辑')),
    '有「测试连接」按钮': Boolean(Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').includes('测试连接'))),
  };

  // 点「配置行内」的测试连接（表单里也有同名按钮，必须按行定位）
  const rowTestBtn = Array.from(document.querySelectorAll('.ai-cfg button'))
    .find(b => (b.textContent || '').includes('测试连接'));
  if (rowTestBtn) {
    rowTestBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  }
  await new Promise((r) => setTimeout(r, 800));
  const hasConnResult = bodyText().includes('连接正常') || bodyText().includes('连接失败');
  checks3['测试连接给出可见结果'] = hasConnResult;
  if (!hasConnResult) {
    console.log('  [诊断] 测试连接按钮仍为: ' + Array.from(document.querySelectorAll('button')).map(b => (b.textContent||'').trim()).filter(Boolean).join(' | ').slice(0, 200));
    console.log('  [诊断] 状态区文案: ' + (bodyText().match(/测试中…|连接[^，。]{0,30}/g) || []).join(' / '));
  }

  // 点编辑，确认表单回填（不回显明文密钥）
  clickByText('编辑');
  await new Promise((r) => setTimeout(r, 150));
  const inputs = Array.from(document.querySelectorAll('input'));
  checks3['编辑回填名称'] = inputs.some(i => i.value === '我的 DeepSeek');
  checks3['编辑不回显密钥'] = !inputs.some(i => i.value.startsWith('sk-'));
  checks3['编辑态有「保存修改」'] = bodyText().includes('保存修改');
  checks3['编辑态提示密钥可留空'] = bodyText().includes('留空则沿用原密钥');

  // 点获取模型列表
  clickByText('获取模型列表');
  await new Promise((r) => setTimeout(r, 300));
  checks3['获取模型列表有结果'] = bodyText().includes('deepseek-reasoner') || bodyText().includes('2 个');

  for (const [k3, v3] of Object.entries(checks3)) {
    console.log((v3 ? 'PASS' : 'FAIL') + ' - ' + k3);
    if (!v3) ok = false;
  }
} catch (e) {
  console.log('FAIL - 模型设置交互异常: ' + e.message.slice(0, 160));
  ok = false;
}


// 格式规则页：契约由后端返回时展示字段表/表头自检/规则全文/CSV 样例
try {
  const clickTab = (label) => {
    const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(t => (t.textContent || '').includes(label));
    if (tab) tab.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    return Boolean(tab);
  };
  const foundTab = clickTab('格式规则');
  await new Promise((r) => setTimeout(r, 200));
  const body = () => document.body.textContent || '';
  const checks4 = {
    '有「格式规则」标签': foundTab,
    '展示契约版本': /契约 v\d+/.test(body()),
    '字段表有列头': Boolean(document.querySelector('.ai-format-table')),
    '字段表渲染了后端返回的字段': body().includes('所属模块') && body().includes('业务模块名'),
    '规则全文已展示': body().includes('输出格式硬性要求'),
    'CSV 样例已展示': Boolean(document.querySelectorAll('.ai-format-rules').length >= 2),
    '表头顺序自检已给出结论': body().includes('与平台 CSV 表头一致') || body().includes('与平台 CSV 表头不一致'),
  };
  for (const [k4, v4] of Object.entries(checks4)) {
    console.log((v4 ? 'PASS' : 'FAIL') + ' - ' + k4);
    if (!v4) ok = false;
  }

  // 后端不可用时必须退到兜底副本，而不是空白页
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
  clickTab('生成');
  await new Promise((r) => setTimeout(r, 100));
  clickTab('格式规则');
  await new Promise((r) => setTimeout(r, 300));
  const fallbackChecks = {
    '接口不可用时退回兜底副本': body().includes('离线兜底副本'),
    '兜底副本仍展示 15 个字段': document.querySelectorAll('.ai-format-table tbody tr').length === 15,
  };
  for (const [k5, v5] of Object.entries(fallbackChecks)) {
    console.log((v5 ? 'PASS' : 'FAIL') + ' - ' + k5);
    if (!v5) ok = false;
  }
  globalThis.fetch = realFetch;
} catch (e) {
  console.log('FAIL - 格式规则页检查异常: ' + e.message.slice(0, 160));
  ok = false;
}

// 预览表：平台形态用例必须有步骤/预期，编辑必须真实回写（本次「缺内容」根因回归）
try {
  const { toPlatformCases } = await import('../src/lib/testgenMap.js');
  const { normalizeCaseForWrite } = await import('../src/lib/formatSpec.js');
  const { createRoot: createRoot2 } = await import('react-dom/client');
  const AiCasePreview = (await import('../src/components/ai/AiCasePreview.jsx')).default;

  const raw = [{
    module: '小程序-农场通知-新增', scenario: '新增通知', name: '标题恰好50字时可保存为草稿',
    steps: '1. 进入新增页\n2. 输入 50 字标题', expected: '1. 进入成功\n2. 保存为草稿', priority: 'P0',
  }];
  const mapped = toPlatformCases(raw).map(normalizeCaseForWrite);
  const checks6 = {
    '平台形态用例映射出了步骤': Boolean(mapped[0] && mapped[0].steps.includes('进入新增页')),
    '平台形态用例映射出了预期': Boolean(mapped[0] && mapped[0].expected.includes('保存为草稿')),
  };

  const box = document.createElement('div');
  document.body.appendChild(box);
  const edited = [];
  const root2 = createRoot2(box);
  root2.render(React.createElement(AiCasePreview, {
    cases: mapped,
    selected: new Set([0]),
    onToggle: () => {},
    onToggleAll: () => {},
    onCommit: () => {},
    onEdit: (i, key, value) => { edited.push([i, key, value]); },
    busy: false,
  }));
  await new Promise((r) => setTimeout(r, 150));
  checks6['无「缺步骤」误报'] = !(box.textContent || '').includes('缺步骤');

  // 点「编辑」展开步骤输入框并输入，确认 onEdit 被调用（而不是只写本地草稿）
  const editBtn = Array.from(box.querySelectorAll('button')).find(b => (b.textContent || '').includes('编辑'));
  if (editBtn) {
    editBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 120));
    const area = box.querySelector('textarea');
    if (area) {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(area, '1. 新写的步骤');
      area.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 120));
    }
    checks6['展开后有步骤输入框'] = Boolean(area);
    checks6['编辑回写到用例状态'] = edited.some(([, key, value]) => key === 'steps' && String(value).includes('新写的步骤'));
    if (!checks6['编辑回写到用例状态']) {
      console.log('  [诊断] onEdit 调用记录: ' + JSON.stringify(edited).slice(0, 300));
      console.log('  [诊断] textarea 值: ' + (area ? JSON.stringify(String(area.value).slice(0, 80)) : '无'));
      console.log('  [诊断] textarea 个数: ' + box.querySelectorAll('textarea').length);
    }
  } else {
    checks6['展开后有步骤输入框'] = false;
    checks6['编辑回写到用例状态'] = false;
  }
  root2.unmount();
  box.remove();

  for (const [k6, v6] of Object.entries(checks6)) {
    console.log((v6 ? 'PASS' : 'FAIL') + ' - ' + k6);
    if (!v6) ok = false;
  }
} catch (e) {
  console.log('FAIL - 预览映射/编辑检查异常: ' + e.message.slice(0, 180));
  ok = false;
}

console.log(ok ? 'AI_DIALOG_CLIENT_RENDER_OK' : 'AI_DIALOG_CLIENT_RENDER_FAILED');
process.exit(ok ? 0 : 1);
