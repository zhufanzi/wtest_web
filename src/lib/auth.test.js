import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiLogin, apiRegister } from './auth.js';

const futureExpiry = Date.now() + 60_000;

function setup(t, fetchImpl) {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };

  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  });
  if (fetchImpl) t.mock.method(globalThis, 'fetch', fetchImpl);
  return { values, storage };
}

function authResponse(overrides = {}) {
  return new Response(JSON.stringify({
    ok: true,
    token: 'session-token',
    username: 'tester',
    expires_at: futureExpiry,
    ...overrides,
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('login stores credentials only after a valid successful response', async t => {
  const { values } = setup(t, async () => authResponse());

  const result = await apiLogin('tester', 'not-a-real-password');

  assert.equal(result.token, 'session-token');
  assert.equal(values.get('tc_auth_token'), 'session-token');
  assert.equal(values.get('tc_auth_username'), 'tester');
  assert.equal(values.get('tc_auth_expires'), String(futureExpiry));
  const [url, options] = globalThis.fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://api.wtest.online/api/auth/login');
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(options.body), { username: 'tester', password: 'not-a-real-password' });
});

test('login preserves the server error on HTTP 401 without storing credentials', async t => {
  const { values } = setup(t, async () => new Response(
    JSON.stringify({ error: '用户名或密码错误' }),
    { status: 401, headers: { 'Content-Type': 'application/json' } },
  ));

  await assert.rejects(apiLogin('tester', 'not-a-real-password'), /用户名或密码错误/);
  assert.equal(values.size, 0);
});

test('login does not store credentials on HTTP failure even when the body looks successful', async t => {
  const { values } = setup(t, async () => new Response(JSON.stringify({
    ok: true,
    token: 'session-token',
    username: 'tester',
    expires_at: futureExpiry,
  }), { status: 503, headers: { 'Content-Type': 'application/json' } }));

  await assert.rejects(apiLogin('tester', 'not-a-real-password'));
  assert.equal(values.size, 0);
});

test('login translates network failures into a service connection message', async t => {
  const { values } = setup(t, async () => { throw new TypeError('Failed to fetch'); });

  await assert.rejects(apiLogin('tester', 'not-a-real-password'), /无法连接认证服务（(?:https:\/\/)?api\.wtest\.online）/);
  assert.equal(values.size, 0);
});

test('login aborts a stalled request after 15 seconds and reports a timeout', async t => {
  let requestSignal;
  const { values } = setup(t, async (_url, { signal }) => {
    requestSignal = signal;
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
    });
  });
  const timerHandle = {};
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    assert.equal(delay, 15_000);
    queueMicrotask(callback);
    return timerHandle;
  });
  t.mock.method(globalThis, 'clearTimeout', () => {});

  await assert.rejects(apiLogin('tester', 'not-a-real-password'), /登录服务连接超时/);
  assert.equal(requestSignal.aborted, true);
  assert.equal(values.size, 0);
  assert.ok(globalThis.clearTimeout.mock.calls.some(call => call.arguments[0] === timerHandle));
});

test('login rejects a non-JSON response with a clear error and no stored credentials', async t => {
  const { values } = setup(t, async () => new Response('<html>Bad Gateway</html>', {
    status: 502,
    headers: { 'Content-Type': 'text/html' },
  }));

  await assert.rejects(apiLogin('tester', 'not-a-real-password'), error => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /认证服务|登录服务|格式|JSON|有效/);
    assert.doesNotMatch(error.message, /Unexpected token|is not valid JSON/);
    return true;
  });
  assert.equal(values.size, 0);
});

test('login rejects invalid business responses without storing credentials', async t => {
  for (const [name, body] of [
    ['null response', null],
    ['array response', []],
    ['negative business result', { ok: false, token: 'session-token', username: 'tester', expires_at: futureExpiry }],
    ['missing business confirmation', { token: 'session-token', username: 'tester', expires_at: futureExpiry }],
    ['non-boolean confirmation', { ok: 'true', token: 'session-token', username: 'tester', expires_at: futureExpiry }],
    ['missing token', { ok: true, username: 'tester', expires_at: futureExpiry }],
    ['empty token', { ok: true, token: ' ', username: 'tester', expires_at: futureExpiry }],
    ['non-string token', { ok: true, token: 123, username: 'tester', expires_at: futureExpiry }],
    ['missing username', { ok: true, token: 'session-token', expires_at: futureExpiry }],
    ['empty username', { ok: true, token: 'session-token', username: ' ', expires_at: futureExpiry }],
    ['missing expiry', { ok: true, token: 'session-token', username: 'tester' }],
    ['expired token', { ok: true, token: 'session-token', username: 'tester', expires_at: Date.now() - 1 }],
    ['invalid expiry', { ok: true, token: 'session-token', username: 'tester', expires_at: 'invalid' }],
  ]) {
    await t.test(name, async t => {
      const { values } = setup(t, async () => new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));

      await assert.rejects(apiLogin('tester', 'not-a-real-password'));
      assert.equal(values.size, 0);
    });
  }
});

test('register uses the shared credential request and stores a valid result', async t => {
  const { values } = setup(t, async () => authResponse());

  await apiRegister('new-user', 'not-a-real-password');

  const [url, options] = globalThis.fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://api.wtest.online/api/auth/register');
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'error');
  assert.equal(values.get('tc_auth_token'), 'session-token');
  assert.equal(values.get('tc_auth_username'), 'tester');
});

test('register rejects an invalid success response without storing credentials', async t => {
  const { values } = setup(t, async () => authResponse({ token: '' }));

  await assert.rejects(apiRegister('new-user', 'not-a-real-password'));
  assert.equal(values.size, 0);
});

test('register shares the friendly service connection error', async t => {
  const { values } = setup(t, async () => { throw new TypeError('Failed to fetch'); });

  await assert.rejects(apiRegister('new-user', 'not-a-real-password'), /无法连接认证服务（(?:https:\/\/)?api\.wtest\.online）/);
  assert.equal(values.size, 0);
});
