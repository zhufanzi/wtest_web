import React, { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { domainReducer, uiReducer, createInitialDomain, createInitialUI } from './reducers.js';
import { save, load } from '../lib/persist.js';
import { loadServer } from '../lib/api.js';
import { useAuth } from './AuthProvider.jsx';
import { LS } from '../lib/constants.js';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

/* ---------- 弹窗 / 提示：独立上下文 ----------
 * 说明：弹窗与 toast 属于「壳层」状态，若和 domain/ui 放在同一 context，
 * 每次开关弹窗都会让整棵业务树（侧栏 + 表格）重渲染，打开弹窗因此明显卡顿。
 * 这里拆成两类 context：
 *   - ApiCtx：稳定引用，只提供 push/pop/show 等命令，供 actions 使用（不会引起重渲染）
 *   - ValueCtx：仅由真正需要渲染的组件订阅（DialogHost / ToastView）
 */
const DialogApiCtx = createContext(null);
const DialogsCtx = createContext(null);
const ToastApiCtx = createContext(null);
const ToastCtx = createContext(null);
/* 导入进度：独立于 dialog/toast，全屏遮罩阻塞操作直到完成 */
const ImportProgressApiCtx = createContext(null);
const ImportProgressCtx = createContext(null);
/* ---------- 折叠状态：按 key 精确订阅的外部 store ----------
 * 背景：折叠状态原在 ui.collapsed（ui 整体挂在 AppCtx 上），任何折叠变化都会让
 * 订阅 AppCtx 的所有组件重渲 → 侧栏整棵树重建。实测 4x CPU 降速下展开/收起
 * 「类乌齐项目」（84 节点 / 79 文件行）产生 730~1928ms 长任务。
 *
 * 试过拆成独立 Context，但 useContext 是全局订阅：value 一变所有消费者都重渲，
 * 无法做到「只重渲受影响的子树」。
 *
 * 现改为外部可变 store + 按 key 订阅：节点组件用 useSyncExternalStore 只监听
 * 自己那一个 key，折叠其它目录时该节点 props 与订阅都不变，React 直接跳过。
 */
const collapseStore = {
  set: new Set(),
  listeners: new Map(),   // key -> Set<fn>
  notify(key){ (this.listeners.get(key)||[]).forEach(fn=>fn()); },
  setKey(key, collapsed){
    if(collapsed) this.set.add(key); else this.set.delete(key);
    this.notify(key);
  },
  syncFrom(set){ // 用 ui.collapsed 覆盖 store（初始化 / 恢复 / 批量展开时）
    // 只通知状态真正变化的 key：否则任何一次 collapsed 变化都会唤醒全部订阅者，
    // 等于退回 Context 方案的性能。
    const next=new Set(set);
    const changed=new Set();
    this.set.forEach(k=>{ if(!next.has(k)) changed.add(k); });
    next.forEach(k=>{ if(!this.set.has(k)) changed.add(k); });
    this.set=next;
    changed.forEach(k=>this.notify(k));
  },
  subscribe(key,fn){
    let s=this.listeners.get(key);
    if(!s){ s=new Set(); this.listeners.set(key,s); }
    s.add(fn);
    return ()=>{ s.delete(fn); if(!s.size) this.listeners.delete(key); };
  },
  isCollapsed(key){ return this.set.has(key); },
};
// 节点组件订阅单个 key 的折叠状态：只有该 key 变化时才重渲
export function useCollapseKey(key){
  return useSyncExternalStore(
    cb=>collapseStore.subscribe(key,cb),
    ()=>collapseStore.isCollapsed(key),
  );
}
export { collapseStore };

/* ---------- 侧栏宽度 / 折叠态：独立外部 store ----------
 * 背景：这两个字段原在 ui 里，折叠一次就 SET_SIDEBAR → AppCtx value 变化 →
 * App / FilterBar / StatsPage 等全部消费者重渲；再叠加侧栏整树卸载/重建，
 * 实测每次折叠切换产生 140~308ms 长任务，正好砸在 180ms 宽度动画上 → 明显掉帧。
 * 现在只有 Sidebar 用 useSyncExternalStore 订阅，切换时 React 侧只重渲 Sidebar 本身。 */
function readSidebarState(){
  try{
    const s=JSON.parse(localStorage.getItem(LS.side)||'null');
    if(s&&typeof s==='object') return {width:Math.max(170,Math.min(620,s.w||330)),collapsed:false};
  }catch(e){}
  return {width:330,collapsed:false};
}
const sidebarStore=(()=>{
  let state=readSidebarState();
  const listeners=new Set();
  const commit=patch=>{
    let changed=false;
    for(const k in patch){ if(state[k]!==patch[k]){ changed=true; break; } }
    if(!changed) return;
    state={...state,...patch};
    try{ localStorage.setItem(LS.side,JSON.stringify({w:state.width,collapsed:state.collapsed})); }catch(e){}
    listeners.forEach(fn=>fn());
  };
  return {
    get:()=>state,
    subscribe(fn){ listeners.add(fn); return ()=>{ listeners.delete(fn); }; },
    toggle:()=>{},
    setWidth:w=>commit({width:Math.max(170,Math.min(620,w)),collapsed:false}),
  };
})();
export { sidebarStore };
export function useSidebarState(){
  return useSyncExternalStore(sidebarStore.subscribe,sidebarStore.get);
}

export const useDialogApi = () => useContext(DialogApiCtx);
export const useDialogs = () => useContext(DialogsCtx) || [];
export const useToastApi = () => useContext(ToastApiCtx);
export const useToast = () => useContext(ToastCtx);
export const useImportProgressApi = () => useContext(ImportProgressApiCtx);
export const useImportProgress = () => useContext(ImportProgressCtx);

export function AppProvider({ children }){
  const { isAuthenticated } = useAuth();
  const [domain,domainDispatch] = useReducer(domainReducer,undefined,createInitialDomain);
  const [ui,uiDispatch] = useReducer(uiReducer,undefined,createInitialUI);
  const [ready,setReady] = useState(false);
  const [useServer,setUseServer] = useState(false);

  const [dialogs,setDialogs] = useState([]);
  const [toast,setToast] = useState(null);
  const [importProgress,setImportProgress] = useState(null);   // null | { phase, percent, message }
  const dialogsRef = useRef(dialogs); dialogsRef.current = dialogs;

  // 登录状态变化时（首次登录 / 退出后重新登录 / 切换账号）重新拉取该账号的服务端数据
  useEffect(()=>{
    if(!isAuthenticated){ setReady(true); return; }
    let cancelled=false;
    setReady(false);
    (async()=>{
      try{
        const s=await loadServer();
        if(!cancelled){ setUseServer(true); domainDispatch({type:'SET_STATE',state:s}); }
      }catch(e){
        // 401：token 已过期，AuthProvider 会显示登录页
        if(e && e.authRequired){
          // 等待用户重新登录
        } else if(!cancelled){
          setUseServer(false); domainDispatch({type:'SET_STATE',state:load()});
        }
      }finally{ if(!cancelled) setReady(true); }
    })();
    return ()=>{cancelled=true;};
  },[isAuthenticated]);

  useEffect(()=>{ if(!useServer) save(domain); },[domain,useServer]);
  // 折叠状态：store 是运行时真源，ui.collapsed 仅作为持久化载体。
  // ui.collapsed 变化（初始化恢复 / EXPAND_NODES 批量展开）时同步进 store。
  useEffect(()=>{ collapseStore.syncFrom(ui.collapsed); },[ui.collapsed]);
  useEffect(()=>{ try{localStorage.setItem(LS.collapse,JSON.stringify([...ui.collapsed]));}catch(e){} },[ui.collapsed]);
  useEffect(()=>{ try{localStorage.setItem(LS.colw,JSON.stringify(ui.colW));}catch(e){} },[ui.colW]);
  useEffect(()=>{ try{localStorage.setItem(LS.colhidden,JSON.stringify([...ui.hiddenCols]));}catch(e){} },[ui.hiddenCols]);

  // 稳定引用：actions 依赖这些命令，但不需要订阅弹窗内容
  const dialogApi=useMemo(()=>({
    push:d=>setDialogs(prev=>[...prev,d]),
    replace:d=>setDialogs(prev=>prev.length?[...prev.slice(0,-1),d]:[d]),
    patch:patch=>setDialogs(prev=>{
      if(!prev.length) return prev;
      const next=prev.slice();
      next[next.length-1]={...next[next.length-1],...patch};
      return next;
    }),
    pop:()=>setDialogs(prev=>prev.slice(0,-1)),
    clear:()=>setDialogs([]),
    current:()=>dialogsRef.current[dialogsRef.current.length-1]||null,
  }),[]);

  const toastApi=useMemo(()=>({
    show:(message,variant='info')=>setToast({message,variant,id:Date.now()}),
    clear:()=>setToast(null),
  }),[]);

  const importProgressApi=useMemo(()=>({
    set:p=>setImportProgress(p),
    start:(message='准备中…')=>setImportProgress({phase:0,percent:0,message}),
    update:(phase,percent,message)=>setImportProgress(prev=>prev?{...prev,phase,percent,message}:{phase,percent,message}),
    finish:()=>setImportProgress(null),
  }),[]);

  const value=useMemo(()=>({domain,domainDispatch,ui,uiDispatch,ready,useServer,setUseServer}),
    [domain,ui,ready,useServer]);

  return <AppCtx.Provider value={value}>
    <DialogApiCtx.Provider value={dialogApi}>
      <DialogsCtx.Provider value={dialogs}>
        <ToastApiCtx.Provider value={toastApi}>
          <ToastCtx.Provider value={toast}>
            <ImportProgressApiCtx.Provider value={importProgressApi}>
              <ImportProgressCtx.Provider value={importProgress}>
                {children}
              </ImportProgressCtx.Provider>
            </ImportProgressApiCtx.Provider>
          </ToastCtx.Provider>
        </ToastApiCtx.Provider>
      </DialogsCtx.Provider>
    </DialogApiCtx.Provider>
  </AppCtx.Provider>;
}
