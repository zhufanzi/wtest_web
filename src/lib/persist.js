import { LS } from './constants.js';
import { ensureCaseNos } from './csv.js';
import { eachProjectFile, nid, normalizeFolders } from './model.js';
import { getUsername } from './auth.js';

/* localStorage key 按登录账号区分：不同账号在同一个浏览器里也互不可见 */
function userKey(base){
  const u = getUsername();
  return base + '::' + (u || 'local');
}

export function normalizeAllNos(state){ normalizeFolders(state); state.projects.forEach(pr=>eachProjectFile(pr,f=>ensureCaseNos(f.cases))); }
export function save(state){
  try{ localStorage.setItem(userKey(LS.state), JSON.stringify(state)); }
  catch(e){ console.warn("本地保存失败（数据过大），建议使用「备份JSON」导出：",e); }
}
export function load(){
  const res={_uid:1,projects:[]};
  try{
    const s=localStorage.getItem(userKey(LS.state));
    if(s){
      const o=JSON.parse(s);
      if(o&&Array.isArray(o.projects)){ Object.assign(res,o); if(!res._uid)res._uid=1; }
      else if(o&&Array.isArray(o.platforms)){ res._uid=o._uid||1; res.projects=[{id:nid(res),name:"类乌齐项目",platforms:o.platforms,files:[]}]; }
    }
    normalizeAllNos(res);
  }catch(e){ console.warn("读取本地失败",e); }
  return res;
}
export function stamp(){ const d=new Date(); const p=n=>(""+n).padStart(2,"0"); return d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+"_"+p(d.getHours())+p(d.getMinutes()); }
export function download(text,filename,mime){
  const blob=new Blob([text],{type:mime||"text/csv;charset=utf-8"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=filename; a.click(); URL.revokeObjectURL(a.href);
}
export function downloadBlob(blob,filename){
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=filename; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
export function backupJSON(state){ download(JSON.stringify(state),"测试用例备份_"+stamp()+".json","application/json"); }
export function restoreJSONText(text,state){
  const o=JSON.parse(String(text));
  if(o&&Array.isArray(o.projects)){ const s=o; if(!s._uid)s._uid=1; normalizeAllNos(s); return {state:s,migrated:false}; }
  if(o&&Array.isArray(o.platforms)){ const s={_uid:o._uid||1,projects:[{id:nid({_uid:o._uid||1}),name:"类乌齐项目",platforms:o.platforms,files:[]}]}; normalizeAllNos(s); return {state:s,migrated:true}; }
  throw new Error("文件格式不正确");
}

/* ---------- 回收站 ----------
 * 删除（用例 / 批量用例 / 树节点）时把快照存进 localStorage，可恢复。
 * 只保留最近 10 条；单条过大（如整个大项目）写入失败时返回 false，
 * 调用方据此提示用户「已直接删除、无法恢复」。 */
const TRASH_MAX=10;
export function trashLoad(){
  try{
    const l=JSON.parse(localStorage.getItem(userKey(LS.trash)));
    if(!Array.isArray(l)) return [];
    return l.length>TRASH_MAX ? l.slice(0,TRASH_MAX) : l;   // 存量超限时也只保留最近 10 条
  }catch(e){ return []; }
}
function trashSave(list){
  try{ localStorage.setItem(userKey(LS.trash),JSON.stringify(list)); return true; }
  catch(e){ console.warn('回收站写入失败（数据过大）',e); return false; }
}
export function trashAdd(entry){
  const list=trashLoad();
  list.unshift({id:'t'+Date.now()+'-'+Math.round(Math.random()*1e6),time:Date.now(),...entry});
  const ok=trashSave(list.slice(0,TRASH_MAX));
  if(!ok){ list.shift(); trashSave(list); }   // 写不进去就丢掉这条新记录，保持回收站可用
  return ok;
}
export function trashRemove(id){
  const list=trashLoad().filter(x=>x.id!==id);
  trashSave(list);
  return list;
}
export function trashClear(){ trashSave([]); }

/* ---------- 每日执行次数（近 90 天）----------
 * 用于首页「执行趋势」折线图；两种存储模式都可用（localStorage 独立于 domain）。 */
function dayKey(d){ const p=n=>String(n).padStart(2,'0'); return d.getFullYear()+p(d.getMonth()+1)+p(d.getDate()); }
export function bumpExecDaily(n){
  if(!(n>0)) return;
  try{
    const obj=JSON.parse(localStorage.getItem(userKey(LS.execdaily))||'{}')||{};
    const k=dayKey(new Date());
    obj[k]=(obj[k]||0)+n;
    const cutoff=Date.now()-90*86400e3;
    Object.keys(obj).forEach(k2=>{ if(new Date(k2.slice(0,4)+'-'+k2.slice(4,6)+'-'+k2.slice(6)).getTime()<cutoff) delete obj[k2]; });
    localStorage.setItem(userKey(LS.execdaily),JSON.stringify(obj));
  }catch(e){ console.warn('写入执行记录失败',e); }
}
export function readExecDaily(){
  try{ const o=JSON.parse(localStorage.getItem(userKey(LS.execdaily))||'{}'); return o&&typeof o==='object'?o:{}; }catch(e){ return {}; }
}
// 近 n 天（含今天）的 [{key,label,count}]
export function execDailySeries(n=14){
  const obj=readExecDaily();
  const out=[];
  for(let i=n-1;i>=0;i--){
    const d=new Date(Date.now()-i*86400e3);
    const key=dayKey(d);
    out.push({key,label:(d.getMonth()+1)+'/'+d.getDate(),count:obj[key]||0});
  }
  return out;
}
