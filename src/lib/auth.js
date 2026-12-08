/**
 * 认证相关工具函数
 */

const LS_AUTH = {
  token: 'tc_auth_token',
  username: 'tc_auth_username',
  expires: 'tc_auth_expires',
};

// API 地址前缀：使用生产自定义域名
const DEFAULT_BASE = 'https://api.wtest.online';
const API_BASE = (import.meta.env?.VITE_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');
const API_HOST = new URL(API_BASE).host;
const api = (path) => API_BASE + path;

/** 获取存储的 token */
export function getToken() {
  return localStorage.getItem(LS_AUTH.token);
}

/** 存储登录信息 */
export function saveAuth(data) {
  localStorage.setItem(LS_AUTH.token, data.token);
  localStorage.setItem(LS_AUTH.username, data.username);
  localStorage.setItem(LS_AUTH.expires, String(data.expires_at || ''));
}

/** 清除登录信息 */
export function clearAuth() {
  localStorage.removeItem(LS_AUTH.token);
  localStorage.removeItem(LS_AUTH.username);
  localStorage.removeItem(LS_AUTH.expires);
}

/** 获取当前登录的用户名 */
export function getUsername() {
  return localStorage.getItem(LS_AUTH.username);
}

/** 检查是否已登录（token 存在且未过期） */
export function isLoggedIn() {
  const token = getToken();
  if (!token) return false;
  const expires = Number(localStorage.getItem(LS_AUTH.expires) || 0);
  if (expires && expires < Date.now()) {
    clearAuth();
    return false;
  }
  return true;
}

/** 给 fetch 请求加上 Authorization header */
export function authHeaders(headers = {}) {
  const token = getToken();
  if (token) {
    return { ...headers, Authorization: `Bearer ${token}` };
  }
  return headers;
}

// ========== API 接口 ==========

async function credentialsRequest(path, username, password) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    let res;
    try {
      res = await fetch(api(path), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
        signal: controller.signal,
        redirect: 'error',
      });
    } catch {
      throw new Error(controller.signal.aborted
        ? '登录服务连接超时，请检查网络或联系管理员确认域名配置'
        : `无法连接认证服务（${API_HOST}），请检查网络或联系管理员确认域名配置`);
    }
    let data;
    try { data = await res.json(); }
    catch {
      throw new Error(controller.signal.aborted
        ? '登录服务连接超时，请检查网络或联系管理员确认域名配置'
        : `认证服务返回异常（HTTP ${res.status}），请联系管理员检查服务状态`);
    }
    if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : `认证服务请求失败（HTTP ${res.status}）`);
    if (data?.ok !== true || typeof data.token !== 'string' || !data.token.trim()
      || typeof data.username !== 'string' || !data.username.trim()
      || !Number.isFinite(data.expires_at) || data.expires_at <= Date.now()) {
      throw new Error('认证服务未返回有效登录凭据，请联系管理员检查服务状态');
    }
    saveAuth(data);
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

/** 登录 */
export async function apiLogin(username, password) {
  return credentialsRequest('/api/auth/login', username, password);
}

/** 注册 */
export async function apiRegister(username, password) {
  return credentialsRequest('/api/auth/register', username, password);
}

/** 登出 */
export async function apiLogout() {
  const token = getToken();
  if (!token) return { ok: true };
  try {
    await fetch(api('/api/auth/logout'), {
      method: 'POST',
      headers: authHeaders(),
    });
  } catch (e) { /* 忽略网络错误 */ }
  clearAuth();
}

/** 更新个人资料，登录账号保持不变。 */
export async function apiUpdateProfile(profile) {
  return accountRequest('/api/auth/profile', 'PUT', profile);
}

/** 修改密码；服务端验证旧密码并撤销所有会话。 */
export async function apiChangePassword(passwords) {
  return accountRequest('/api/auth/password', 'POST', passwords);
}

async function accountRequest(path, method, body) {
  const res = await fetch(api(path), {
    method,
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || (res.status === 404 ? '当前服务尚未更新，请部署账户接口后重试' : '操作失败，请稍后重试'));
  return data;
}

/** 获取当前用户信息 */
export async function apiGetKey() {
  const res = await fetch(api('/api/auth/api-key'), { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '获取 API 信息失败');
  return data;
}

export async function apiCreateKey() {
  const res = await fetch(api('/api/auth/api-key'), { method: 'POST', headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '生成 API 密钥失败');
  return data;
}

export async function apiRevokeKey() {
  const res = await fetch(api('/api/auth/api-key'), { method: 'DELETE', headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '撤销 API 密钥失败');
  return data;
}

export async function apiMe() {
  const res = await fetch(api('/api/auth/me'), {
    headers: authHeaders(),
  });
  if (!res.ok) {
    clearAuth();
    throw new Error('未登录');
  }
  return res.json();
}
