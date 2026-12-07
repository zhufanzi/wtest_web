import { COL_DEFAULTS } from '../lib/constants.js';
import { LS } from '../lib/constants.js';

export function createInitialDomain(){ return {_uid:1,projects:[]}; }

export function domainReducer(state,action){
  switch(action.type){
    case 'SET_STATE': return action.state;
    case 'SET_UID': return {...state,_uid:action.uid};
    default: return state;
  }
}

function readJSON(key,fallback){
  try{ const v=JSON.parse(localStorage.getItem(key)); return v==null?fallback:v; }catch(e){ return fallback; }
}
export function createInitialUI(){
  let hidden=readJSON(LS.colhidden,null);
  if(hidden==null){
    const old=readJSON(LS.colhiddenOld,null);
    hidden=Array.isArray(old)?old.map(i=>i+1):[];
  }
  const side=readJSON(LS.side,{});
  void side;   // 侧栏宽/折叠已移至 AppProvider 的 sidebarStore（见其注释），ui 不再持有
  return {
    currentSel:{type:'all'},
    search:'',priFilter:'all',stFilter:'all',
    sort:null,
    page:1,pageSize:50,
    selectedCases:new Set(),
    collapsed:new Set(readJSON(LS.collapse,[])),
    colW:Array.isArray(readJSON(LS.colw,null))?readJSON(LS.colw,null):COL_DEFAULTS.slice(),
    hiddenCols:new Set(hidden),
    dragNode:null,
    execCurrent:null,
  };
}

export function uiReducer(state,action){
  switch(action.type){
    case 'SET_SEL': return {...state,currentSel:action.sel,page:1};
    case 'SET_SEARCH': return {...state,search:action.value,page:1};
    case 'SET_PRI': return {...state,priFilter:action.value,page:1};
    case 'SET_ST': return {...state,stFilter:action.value,page:1};
    case 'SET_FILTERS': return {...state,priFilter:action.pri,stFilter:action.st,page:1};
    // 表头排序：{i:列下标, dir:'asc'|'desc'}，null = 按目录原始顺序
    case 'SET_SORT': return {...state,sort:action.sort,page:1};
    // 重置：清空搜索词 + 优先级 + 状态筛选，回到第 1 页（表格视图实时派生，自动刷新）
    case 'RESET_FILTERS': return {...state,search:'',priFilter:'all',stFilter:'all',page:1};
    case 'SET_PAGE': return {...state,page:action.page};
    case 'SET_PAGESIZE': return {...state,pageSize:action.value,page:1};
    case 'TOGGLE_CASE': {
      const next=new Set(state.selectedCases);
      next.has(action.key)?next.delete(action.key):next.add(action.key);
      return {...state,selectedCases:next};
    }
    case 'ADD_CASES': {
      const next=new Set(state.selectedCases);
      action.keys.forEach(k=>next.add(k));
      return {...state,selectedCases:next};
    }
    case 'REMOVE_CASES': {
      const next=new Set(state.selectedCases);
      action.keys.forEach(k=>next.delete(k));
      return {...state,selectedCases:next};
    }
    case 'CLEAR_CASES': return {...state,selectedCases:new Set()};
    // 折叠集合以 collapseStore 为运行时真源，这里只做镜像同步（用于 localStorage 持久化）。
    // 翻转已由 store 完成，reducer 不再自行取反，避免与 store 状态不一致。
    case 'TOGGLE_COLLAPSE': {
      const next=new Set(state.collapsed);
      if(action.collapsed) next.add(action.key); else next.delete(action.key);
      return {...state,collapsed:next};
    }
    // 批量展开（从总览屏跳转到具体文件时，确保祖先目录都处于展开态）
    case 'EXPAND_NODES': {
      const next=new Set(state.collapsed);
      action.keys.forEach(k=>next.delete(k));
      return {...state,collapsed:next};
    }
    case 'SET_COLW': return {...state,colW:action.colW};
    case 'TOGGLE_COL': {
      const next=new Set(state.hiddenCols);
      next.has(action.i)?next.delete(action.i):next.add(action.i);
      return {...state,hiddenCols:next};
    }
    case 'SET_ALL_COLS': return {...state,hiddenCols:new Set()};
    case 'SET_HIDDEN_COLS': return {...state,hiddenCols:new Set(action.cols)};
    case 'SET_DRAG': return {...state,dragNode:action.node};
    case 'SET_EXEC': return {...state,execCurrent:action.exec};
    default: return state;
  }
}
