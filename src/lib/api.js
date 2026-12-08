import { normalizeFolders } from './model.js';
import { getToken } from './auth.js';

// API 地址前缀：统一指向 Cloudflare Worker（绕开 Vite proxy 可能的超时/DNS 问题）
const DEFAULT_BASE = 'https://wlw.wlu0211.workers.dev';
const API_BASE = (import.meta.env.VITE_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');
const api = (path) => API_BASE + path;

/** 获取带 token 的 headers */
function authHeaders(extra = {}) {
  const token = getToken();
  const headers = { ...extra };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

export function apiPutFile(rel,content){ return fetch(api("/api/file?path="+rel),{method:"PUT",headers:authHeaders({"Content-Type":"text/csv;charset=utf-8"}),body:content}).then(r=>r.ok); }
export function apiDeleteFile(rel){ return fetch(api("/api/file?path="+rel),{method:"DELETE",headers:authHeaders()}).then(r=>r.ok); }
export function apiDeleteDir(rel){ return fetch(api("/api/dir?path="+rel),{method:"DELETE",headers:authHeaders()}).then(r=>r.ok); }
export function apiMkdir(rel){ return fetch(api("/api/mkdir?path="+rel),{method:"POST",headers:authHeaders()}).then(r=>r.ok); }
export function apiRename(from,to,isDir){ return fetch(api("/api/rename"),{method:"POST",headers:authHeaders({"Content-Type":"application/json"}),body:JSON.stringify({from,to,isDir})}).then(r=>r.ok); }
export function apiImportFiles(files,apiKey=''){ const headers=apiKey?{"Content-Type":"application/json","X-API-Key":apiKey}:authHeaders({"Content-Type":"application/json"}); return fetch(api("/api/import"),{method:"POST",headers,body:JSON.stringify({files})}).then(r=>r.ok); }
export function apiPutAsset(rel,blob,type){ return fetch(api("/api/asset?path="+rel),{method:"PUT",headers:authHeaders({"Content-Type":type||"image/png"}),body:blob}).then(r=>r.json()); }
export function apiDeleteAsset(rel){ return fetch(api("/api/asset?path="+rel),{method:"DELETE",headers:authHeaders()}).then(r=>r.ok); }
export function apiOrder(key,names){ return fetch(api("/api/order"),{method:"PUT",headers:authHeaders({"Content-Type":"application/json"}),body:JSON.stringify({key,names})}).then(r=>r.ok); }
export async function loadServer(){
  const o=await fetch(api("/api/load"),{headers:authHeaders()}).then(r=>{
    if(r.status===401) throw { authRequired: true };
    if(!r.ok) throw 0;
    return r.json();
  });
  if(o&&Array.isArray(o.projects)){ if(!o._uid)o._uid=1; normalizeFolders(o); return o; }
  throw new Error('invalid state');
}
