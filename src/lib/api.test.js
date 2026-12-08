import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiImportFiles } from './api.js';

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
