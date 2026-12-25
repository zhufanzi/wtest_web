import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiImportFiles, fetchWithRetry } from './api.js';

const files = [{ relPath: 'Project/Web/v1/login.csv', text: '用例名称,步骤,预期\n登录,提交,成功' }];
const localStorage = { getItem: key => key === 'tc_auth_token' ? 'test-session' : null };

test('import requires both HTTP success and explicit business confirmation', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
  assert.equal(await apiImportFiles(files, 'test-key'), true);
  const [, options] = globalThis.fetch.mock.calls[0].arguments;
  assert.equal(options.headers['X-API-Key'], 'test-key');
  assert.equal(options.headers.Authorization, undefined);
  assert.equal(options.redirect, 'error');
  assert.deepEqual(JSON.parse(options.body), { files });
});

test('import uses the session when no API key is supplied', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  t.mock.method(globalThis, 'fetch', async () => new Response('{"ok":true}'));
  assert.equal(await apiImportFiles(files), true);
  assert.equal(globalThis.fetch.mock.calls[0].arguments[1].headers.Authorization, 'Bearer test-session');
});

test('import rejects HTTP failures, negative JSON, empty JSON and HTML instead of acknowledging upload', async t => {
  for (const [name, body, status] of [
    ['HTTP 401', '{"error":"未登录"}', 401],
    ['HTTP 502 even with ok', '{"ok":true}', 502],
    ['business failure', '{"ok":false,"error":"导入失败"}', 200],
    ['missing confirmation', '{}', 200],
    ['null response', 'null', 200],
    ['string true', '{"ok":"true"}', 200],
    ['empty response', '', 200],
    ['HTML response', '<html>Gateway</html>', 200],
  ]) {
    await t.test(name, async t => {
      t.mock.method(globalThis, 'fetch', async () => new Response(body, { status }));
      await assert.rejects(apiImportFiles(files, 'test-key'));
    });
  }
});

test('import preserves connection failure instead of acknowledging upload', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(apiImportFiles(files, 'test-key'), /Failed to fetch/);
});

test('网络失败会自动重试 5 次，全部失败后才报网络失败', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; throw new TypeError('Failed to fetch'); });
  await assert.rejects(fetchWithRetry('https://x/api', {}, { waits: [0, 0, 0, 0] }), /网络失败：已重试 5 次/);
  assert.equal(calls, 5);
});

test('重试途中成功就直接返回，不报错', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (calls < 3) throw new TypeError('Failed to fetch');
    return new Response('ok', { status: 200 });
  });
  const res = await fetchWithRetry('https://x/api', {}, { waits: [0, 0, 0, 0] });
  assert.equal(res.status, 200);
  assert.equal(calls, 3);
});

test('4xx 属确定性错误，不浪费重试次数', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response('{"error":"参数错"}', { status: 400 }); });
  const res = await fetchWithRetry('https://x/api', {}, { waits: [0, 0, 0, 0] });
  assert.equal(res.status, 400);
  assert.equal(calls, 1);
});

test('5xx 会重试，5 次都 5xx 才按网络失败告知', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response('boom', { status: 502 }); });
  await assert.rejects(fetchWithRetry('https://x/api', {}, { waits: [0, 0, 0, 0] }), /网络失败/);
  assert.equal(calls, 5);
});

test('重试进度会回调给界面', async t => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(fetchWithRetry('https://x/api', {}, { waits: [0, 0, 0, 0], onRetry: (info) => seen.push(info) }));
  assert.equal(seen.length, 4);
  assert.equal(seen[0].attempt, 2);
  assert.equal(seen[0].max, 5);
});