import { normalizeFolders } from './model.js';
import { getToken } from './auth.js';

// API 地址前缀：使用生产自定义域名，避免依赖 workers.dev 入口
const DEFAULT_BASE = 'https://api.wtest.online';
const API_BASE = (import.meta.env?.VITE_API_BASE || DEFAULT_BASE).replace(/\/+$/, '');
const api = (path) => API_BASE + path;

/** 获取带 token 的 headers */
function authHeaders(extra = {}) {
  const token = getToken();
  const headers = { ...extra };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

function pathQuery(rel) {
  return '?path=' + encodeURIComponent(String(rel || ''));
}
async function responseError(response, fallback) {
  if (response.ok) return null;
  const detail = await response.text().catch(() => '');
  return detail.trim() || fallback + '（HTTP ' + response.status + '）';
}
export async function apiPutFile(rel,content){
  const response = await fetch(api('/api/file' + pathQuery(rel)),{method:'PUT',headers:authHeaders({'Content-Type':'text/csv;charset=utf-8'}),body:content});
  const error = await responseError(response, '文件写入失败');
  if (error) throw new Error(error);
  return true;
}
export async function apiDeleteFile(rel){
  const response = await fetch(api('/api/file' + pathQuery(rel)),{method:'DELETE',headers:authHeaders()});
  const error = await responseError(response, '文件删除失败');
  if (error) throw new Error(error);
  return true;
}
export async function apiDeleteDir(rel){
  const response = await fetch(api('/api/dir' + pathQuery(rel)),{method:'DELETE',headers:authHeaders()});
  const error = await responseError(response, '目录删除失败');
  if (error) throw new Error(error);
  return true;
}
export async function apiMkdir(rel){
  const response = await fetch(api('/api/mkdir' + pathQuery(rel)),{method:'POST',headers:authHeaders()});
  const error = await responseError(response, '目录创建失败');
  if (error) throw new Error(error);
  return true;
}
export function apiRename(from,to,isDir){ return fetch(api('/api/rename'),{method:'POST',headers:authHeaders({'Content-Type':'application/json'}),body:JSON.stringify({from,to,isDir})}).then(async response=>{
  const error = await responseError(response, '重命名失败');
  if (error) throw new Error(error);
  return true;
}); }
export async function apiImportFiles(files,apiKey=''){
  const headers=apiKey?{"Content-Type":"application/json","X-API-Key":apiKey}:authHeaders({"Content-Type":"application/json"});
  const response=await fetch(api("/api/import"),{method:"POST",headers,body:JSON.stringify({files}),redirect:'error'});
  const result=await response.json().catch(()=>null);
  if(!response.ok||result?.ok!==true){
    throw new Error(typeof result?.error==='string'?result.error:`服务端未确认导入成功（HTTP ${response.status}）`);
  }
  return true;
}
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

/* ================= AI 相关接口 =================
   后端路由在 /api/ai/*（Worker 的 routeAi）。
   这里统一封装：带认证、失败时抛可读错误。 */

/** 网络失败重试口径：最多 5 次，仍失败才判定为「网络失败」。 */
const NET_MAX_ATTEMPTS = 5;
const NET_RETRY_WAIT = [800, 1500, 3000, 5000];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 带重试的 fetch：
 *   - 网络层失败（fetch 直接抛错，如 Failed to fetch）与 5xx/429 才重试；
 *   - 4xx 属确定性错误（参数/权限），直接抛出，不浪费重试次数；
 *   - 连着 5 次都打不通，才判定为「网络失败」，并说清是哪一步不通。
 * onRetry 把重试进度透给界面，避免用户以为卡死。
 */
export async function fetchWithRetry(url, options, hooks = {}) {
  const onRetry = hooks.onRetry;
  const waits = Array.isArray(hooks.waits) && hooks.waits.length ? hooks.waits : NET_RETRY_WAIT;
  let lastError = null;
  for (let attempt = 1; attempt <= NET_MAX_ATTEMPTS; attempt++) {
    let response = null;
    let netError = null;
    try {
      response = await fetch(url, options);
    } catch (err) {
      netError = err;
    }
    if (response) {
      const retryable = response.status >= 500 || response.status === 429;
      if (!retryable) return response;
      if (attempt === NET_MAX_ATTEMPTS) {
        throw new Error('网络失败：已重试 ' + NET_MAX_ATTEMPTS + ' 次，后端仍返回 HTTP ' + response.status + '（' + url + '）。');
      }
      lastError = new Error('HTTP ' + response.status);
    } else {
      lastError = netError;
    }
    if (attempt < NET_MAX_ATTEMPTS) {
      if (onRetry) onRetry({ attempt: attempt + 1, max: NET_MAX_ATTEMPTS, reason: (lastError && lastError.message) || '网络错误' });
      await sleep(waits[attempt - 1] || 0);
    }
  }
  const reason = (lastError && lastError.message) || '网络错误';
  throw new Error('网络失败：已重试 ' + NET_MAX_ATTEMPTS + ' 次仍无法连接 ' + url + '（' + reason + '）。请检查本机网络/代理、浏览器插件拦截，或确认后端已部署且域名可访问。');
}

async function aiFetch(path, options = {}) {
  const headers = authHeaders({ 'Content-Type': 'application/json', ...(options.headers || {}) });
  const response = await fetchWithRetry(api('/api/ai' + path), { ...options, headers });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const message = typeof data?.error === 'string' && data.error
      ? data.error
      : (text && !text.startsWith('{') ? text : ('AI 请求失败（HTTP ' + response.status + '）'));
    throw new Error(message);
  }
  return data;
}

/* ---- 模型配置 ---- */
export function apiAiProviders(){ return aiFetch('/llm-configs/providers'); }
export function apiAiLlmConfigs(){ return aiFetch('/llm-configs'); }
export function apiAiCreateLlmConfig(payload){
  return aiFetch('/llm-configs', { method: 'POST', body: JSON.stringify(payload) });
}
export function apiAiDeleteLlmConfig(id){
  return aiFetch('/llm-configs?id=' + encodeURIComponent(id), { method: 'DELETE' });
}
export function apiAiSetDefaultLlmConfig(id){
  return aiFetch('/llm-configs/default', { method: 'POST', body: JSON.stringify({ id }) });
}
export function apiAiUpdateLlmConfig(payload){
  return aiFetch('/llm-configs', { method: 'PATCH', body: JSON.stringify(payload) });
}
/**
 * 测试连接。
 * 传 {id} 测已保存配置；传 {provider, baseUrl, modelId, apiKey} 测「尚未保存」的临时配置。
 */
export function apiAiTestLlmConfig(payload){
  const body = typeof payload === 'string' ? { id: payload } : payload;
  return aiFetch('/llm-configs/test', { method: 'POST', body: JSON.stringify(body) });
}
/**
 * 拉取该提供商的模型列表（用于自动填入模型 ID）。
 * 同样支持已保存配置 {id} 或临时配置 {provider, baseUrl, apiKey}。
 */
export function apiAiListModels(payload){
  return aiFetch('/llm-configs/models', { method: 'POST', body: JSON.stringify(payload) });
}

/* ---- 用例格式规范 ---- */
/** 读取平台用例格式契约（字段表 / 表头顺序 / 提示词规则全文）。 */
export function apiAiFormatSpec(){ return aiFetch('/format-spec'); }

/* ---- 提示词模板 ---- */
export function apiAiPrompts(){ return aiFetch('/prompts'); }
export function apiAiSavePrompt(type, template){
  return aiFetch('/prompts', { method: 'PUT', body: JSON.stringify({ type, template }) });
}
export function apiAiResetPrompt(type){
  return aiFetch('/prompts/reset', { method: 'POST', body: JSON.stringify({ type }) });
}

/* ---- 需求 ---- */
export function apiAiRequirements(){ return aiFetch('/requirements'); }
export function apiAiCreateRequirement(payload){
  return aiFetch('/requirements', { method: 'POST', body: JSON.stringify(payload) });
}
export function apiAiUpdateRequirement(id, payload){
  return aiFetch('/requirements/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(payload) });
}
export function apiAiDeleteRequirements(ids){
  return aiFetch('/requirements/batch-delete', { method: 'POST', body: JSON.stringify({ ids }) });
}

/* ---- 任务 ---- */
export function apiAiTasks(){ return aiFetch('/tasks'); }
export function apiAiTask(taskId){ return aiFetch('/tasks/' + encodeURIComponent(taskId)); }
export function apiAiDeleteTasks(ids){
  return aiFetch('/tasks/batch-delete', { method: 'POST', body: JSON.stringify({ ids }) });
}

/* ---- 文档解析 ---- */
export async function apiAiParseDoc(file){
  const form = new FormData();
  form.append('file', file, file.name);
  const headers = authHeaders();
  delete headers['Content-Type'];   // 让浏览器自动带 multipart boundary
  const response = await fetch(api('/api/ai/parse'), { method: 'POST', headers, body: form });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) throw new Error((data && data.error) || ('文档解析失败（HTTP ' + response.status + '）'));
  return data;
}

/* ---- 历史用例召回 ---- */
export function apiAiRetrieve(query, limit = 8){
  return aiFetch('/retrieve', { method: 'POST', body: JSON.stringify({ query, limit }) });
}
export function apiAiRebuildFts(){
  return aiFetch('/fts/rebuild', { method: 'POST', body: JSON.stringify({}) });
}

/* ---- 快速生成（SSE 流式） ---- */
/**
 * 调用 /api/ai/stream，把 SSE 增量交给 onDelta。
 * onMeta 接收后端补发的元信息（如 finishReason=length 表示输出被截断）。
 * 返回完整文本，便于调用方在结束后做 JSON 解析。
 */
/**
 * 探活 AI 接口：返回 {ok, status, message}。
 * 「Failed to fetch」是浏览器层面的 TypeError，看不出是断网、CORS、还是后端没部署，
 * 这里用一个轻量 GET 把真实原因问出来，好让报错能直接指向问题。
 */
export async function apiAiStream(payload, onDelta, onMeta){
  const headers = authHeaders({ 'Content-Type': 'application/json' });
  const target = api('/api/ai/stream');
  const options = { method: 'POST', headers, body: JSON.stringify(payload) };
  let response = null;
  try {
    // 网络层失败自动重试，最多 5 次；重试进度通过 onMeta 透给界面
    response = await fetchWithRetry(target, options, {
      onRetry: (info) => {
        if (onMeta) onMeta({ type: 'retry', attempt: info.attempt, max: info.max, reason: info.reason });
      },
    });
  } catch (err) {
    // 绝对地址连不上时，再试一次同源相对路径（应用与接口同源、或经 dev proxy 转发时可用）
    try {
      response = await fetch('/api/ai/stream', options);
    } catch {
      throw err;   // 保留带重试次数的诊断信息
    }
  }
  if (!response.ok) {
    const text = await response.text();
    let message = 'AI 生成失败（HTTP ' + response.status + '）';
    try {
      const d = JSON.parse(text);
      if (d && d.error) message = d.error;
    } catch {
      // 后端返回纯文本（如「未知模板类型」）时也要带上原文，否则只剩一个 HTTP 码没法排查
      if (text && text.trim()) message = text.trim().slice(0, 200);
    }
    throw new Error(message);
  }
  if (!response.body) throw new Error('AI 生成返回空响应');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line.startsWith('data:')) continue;
      const payloadText = line.slice(5).trim();
      if (!payloadText || payloadText === '[DONE]') continue;
      try {
        const frame = JSON.parse(payloadText);
        if (typeof frame.delta === 'string') {
          full += frame.delta;
          if (onDelta) onDelta(frame.delta, full);
        } else if (frame.meta) {
          // 后端在流结束时补发 meta（如 finishReason=length 表示输出被截断）
          if (onMeta) onMeta(frame.meta);
        }
      } catch {}
    }
  }
  return full;
}

/* ---- testgen 深度生成 ---- */
export function apiTestgenGenerate(payload){
  return aiFetch('/testgen/generate', { method: 'POST', body: JSON.stringify(payload) });
}
export function apiTestgenProgress(taskId){
  return aiFetch('/testgen/progress/' + encodeURIComponent(taskId));
}
export function apiTestgenAnalysis(requirementId){
  return aiFetch('/testgen/requirements/' + encodeURIComponent(requirementId) + '/analysis');
}
export function apiTestgenSaveAnalysisItems(requirementId, items){
  return aiFetch('/testgen/requirements/' + encodeURIComponent(requirementId) + '/analysis-items', {
    method: 'PUT', body: JSON.stringify({ items }),
  });
}
export function apiTestgenConfirm(payload){
  return aiFetch('/testgen/confirm', { method: 'POST', body: JSON.stringify(payload) });
}
export function apiTestgenCases(requirementId){
  return aiFetch('/testgen/cases?requirementId=' + encodeURIComponent(requirementId));
}
export function apiTestgenCancel(taskId){
  return aiFetch('/testgen/cancel', { method: 'POST', body: JSON.stringify({ taskId }) });
}
