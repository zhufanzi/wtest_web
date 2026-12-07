/**
 * 认证相关工具函数
 */

const LS_AUTH = {
  token: 'tc_auth_token',
  username: 'tc_auth_username',
  expires: 'tc_auth_expires',
};

// API 地址前缀（统一指向 Cloudflare Worker，绕开 Vite proxy 超时问题）
const DEFAULT_BASE = 'https://wlw.wlu0211.workers.dev';
const API_BASE = (import.meta.env.VITE_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');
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

/** 登录 */
export async function apiLogin(username, password) {
  const res = await fetch(api('/api/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '登录失败');
  saveAuth(data);
  return data;
}

/** 注册 */
export async function apiRegister(username, password) {
  const res = await fetch(api('/api/auth/register'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '注册失败');
  saveAuth(data);
  return data;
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

/** 获取当前用户信息 */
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
