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
console.log(ok ? 'AI_DIALOG_CLIENT_RENDER_OK' : 'AI_DIALOG_CLIENT_RENDER_FAILED');
process.exit(ok ? 0 : 1);
