import { useCallback,useRef } from 'react';import { useApp,useDialogApi,useToastApi,useImportProgressApi,collapseStore } from '../app/AppProvider.jsx';
import { parseCSVText, readTextSmart, ensureCaseNos, toCSV, countMojibake } from '../lib/csv.js';
import {
  findProject,findPlatform,findVersion,findFile,nid,getOrCreateProject,getOrCreatePlatform,
  getOrCreateVersion,getOrCreateFile,getOrCreateRootFile,toCaseObj,eachProjectFile,rowKey,
  collectCases,parentVid,getOrCreateFolder,
} from '../lib/model.js';
import { relPathOfFile,relPathOfDir,fileByRelPath,diffCases,encSeg,dirNamesOfVid } from '../lib/diff.js';
import {
  apiPutFile,apiMkdir,apiRename,apiDeleteFile,apiDeleteDir,apiImportFiles,
  apiOrder,apiPutAsset,apiDeleteAsset,loadServer,
} from '../lib/api.js';
import { backupJSON,restoreJSONText,trashLoad,trashAdd,trashRemove,trashClear,bumpExecDaily } from '../lib/persist.js';
import { exportView,exportProjects,safeFileName } from '../lib/exportZip.js';
import { selectView,selName } from '../app/selectors.js';

// 重命名节点：沿路径做「结构共享」克隆，返回新的 domain（未受影响的分支保持原引用）。
// 背景：侧栏行/表格行用 React.memo 缓存，原地改 node.name 引用不变 → memo 命中导致名称不刷新；
// 这里改出新对象引用，使对应节点及其祖先重新渲染，保存后名称立即刷新。
function buildRenamed(state,type,prid,pid,vid,fid,newName){
  const projects=(state.projects||[]).map(pr=>{
    if(pr.id!==prid) return pr;
    if(type==='project') return {...pr,name:newName};
    const pr2={...pr};
    if(pid==null){
      pr2.files=(pr.files||[]).map(f=>f.id===fid?{...f,name:newName}:f);
      return pr2;
    }
    pr2.platforms=(pr.platforms||[]).map(p=>{
      if(p.id!==pid) return p;
      if(type==='platform') return {...p,name:newName};
      const p2={...p};
      if(vid==null){
        p2.files=(p.files||[]).map(f=>f.id===fid?{...f,name:newName}:f);
        return p2;
      }
      const segs=String(vid).split('/');
      const cloneChain=(arr,depth)=>(arr||[]).map(node=>{
        if(node.id!==segs[depth]) return node;
        if(depth===segs.length-1){
          if(type==='version') return {...node,name:newName};
          return {...node,files:(node.files||[]).map(f=>f.id===fid?{...f,name:newName}:f)};
        }
        return {...node,folders:cloneChain(node.folders,depth+1)};
      });
      p2.versions=cloneChain(p.versions,0);
      return p2;
    });
    return pr2;
  });
  return {...state,projects};
}

export function useActions(){
  const {domain,domainDispatch,ui,uiDispatch,useServer,setUseServer}=useApp();
  const dialogApi=useDialogApi();
  const toastApi=useToastApi();
  const progressApi=useImportProgressApi();
  // 某些动作会「先建文件、再开用例弹窗」，弹窗回调执行时闭包里的 domain 可能已过期，
  // 统一从 ref 读取最新状态，避免新建文件后写入丢失。
  const domainRef=useRef(domain); domainRef.current=domain;

  /* ---------- 基础 UI 动作 ---------- */
  const toast=useCallback((message,variant='info')=>toastApi.show(message,variant),[toastApi]);
  const closeToast=useCallback(()=>toastApi.clear(),[toastApi]);
  const startProgress=useCallback((message='准备中…')=>progressApi.start(message),[progressApi]);
  const updateProgress=useCallback((phase,percent,message)=>progressApi.update(phase,percent,message),[progressApi]);
  const finishProgress=useCallback(()=>progressApi.finish(),[progressApi]);
  const openDialog=useCallback((dialog)=>dialogApi.push({id:Date.now()+'-'+Math.random(),...dialog}),[dialogApi]);
  const replaceDialog=useCallback((dialog)=>dialogApi.replace(dialog),[dialogApi]);
  // 原地更新栈顶弹窗：保持组件实例与弹窗动效不复位，用于「上一个/下一个」快速切换
  const patchDialog=useCallback((patch)=>dialogApi.patch(patch),[dialogApi]);
  const closeDialog=useCallback(()=>dialogApi.pop(),[dialogApi]);
  const closeAllDialogs=useCallback(()=>dialogApi.clear(),[dialogApi]);
  const confirm=useCallback((title,message,onYes,onCancel)=>openDialog({kind:'confirm',title,message,onYes,onCancel}),[openDialog]);
  const prompt=useCallback((title,label,def,onOk)=>openDialog({kind:'prompt',title,label,def,onOk}),[openDialog]);
  // 折叠：先改 store（立即生效，且只通知该 key 的订阅者 → 只有对应子树重渲），
  // 再派发 TOGGLE_COLLAPSE 让 ui.collapsed 跟随，用于 localStorage 持久化。
  // 若只走 ui.collapsed → AppCtx 全量重渲，侧栏整棵树重建（低配实测 700~1900ms 长任务）。
  const toggleCollapse=useCallback((key)=>{
    const collapsed=!collapseStore.isCollapsed(key);
    collapseStore.setKey(key,collapsed);
    uiDispatch({type:'TOGGLE_COLLAPSE',key,collapsed});
  },[uiDispatch]);
  const setPageSelection=useCallback((set,pageKeys)=>{
    const add=[...set].filter(k=>!ui.selectedCases.has(k));
    const remove=pageKeys.filter(k=>!set.has(k)&&ui.selectedCases.has(k));
    if(add.length) uiDispatch({type:'ADD_CASES',keys:add});
    if(remove.length) uiDispatch({type:'REMOVE_CASES',keys:remove});
  },[ui.selectedCases,uiDispatch]);
  const setFilter=useCallback((kind,value)=>uiDispatch({type:kind==='pri'?'SET_PRI':'SET_ST',value}),[uiDispatch]);
  // 表头排序三态切换：无 → 升序 → 降序 → 无
  const toggleSort=useCallback((i)=>{
    const s=ui.sort;
    uiDispatch({type:'SET_SORT',sort:!s||s.i!==i?{i,dir:'asc'}:(s.dir==='asc'?{i,dir:'desc'}:null)});
  },[ui.sort,uiDispatch]);
  const selectNode=useCallback((sel)=>{ uiDispatch({type:'SET_SEL',sel}); uiDispatch({type:'CLEAR_CASES'}); },[uiDispatch]);

  /* ---------- 持久化辅助 ---------- */
  const persistFile=useCallback(async(f,prid,pid,vid,fid)=>{
    const rel=relPathOfFile(domain,prid,pid,vid,fid,findFile);
    if(!rel) return;
    try{ await apiPutFile(rel,toCSV(f.cases.map(c=>({c})),true)); }
    catch(e){ console.warn('保存文件失败',rel,e); }
  },[domain]);

  /* ---------- AI 产物落盘 ---------- */
  /**
   * 把整份 CSV 写到指定相对路径（路径不含 .csv 后缀，内部补上）。
   * 目录不存在时先 mkdir：/api/mkdir 会按路径逐级创建。
   * 返回 false 表示失败（本地模式下没有服务端，直接返回 true 交由 localStorage 兜底）。
   */
  const writeFileToPath=useCallback(async(relPathNoExt,csvText)=>{
    if(!relPathNoExt) return false;
    const segments=String(relPathNoExt).split('/').filter(Boolean);
    if(segments.length<3) return false;              // 至少需要 项目/平台/文件
    const fileSeg=segments[segments.length-1];
    const dirSegs=segments.slice(0,-1);
    try{
      if(useServer){
        await apiMkdir(dirSegs.join('/'));
        const ok=await apiPutFile(dirSegs.join('/')+'/'+fileSeg+'.csv',csvText);
        if(!ok) return false;
      }
      // 本地模式：把内容写进内存 state，由 domain 持久化到 localStorage
      const prName=decodeURIComponent(dirSegs[0]);
      const next={...domain,_uid:domain._uid};
      const pr2=getOrCreateProject(next,prName);
      const platformName=dirSegs.length>1?decodeURIComponent(dirSegs[1]):'未分类平台';
      const p2=getOrCreatePlatform(next,pr2,platformName);
      // 版本层：路径里第三段起是目录层级，逐级创建
      let container=p2;
      for(let i=2;i<dirSegs.length;i++){
        const name=decodeURIComponent(dirSegs[i]);
        container=getOrCreateFolder(next,container,name);
      }
      const f=getOrCreateFile(next,container,decodeURIComponent(fileSeg));
      f.cases=parseCSVText(csvText);
      ensureCaseNos(f.cases);
      domainDispatch({type:'SET_STATE',state:next});
      return true;
    }catch(e){
      console.warn('AI 用例写入失败',e);
      return false;
    }
  },[domain,useServer,domainDispatch]);

  const afterMutate=useCallback(async()=>{
    if(!useServer) return;
    try{ const s=await loadServer(); domainDispatch({type:'SET_STATE',state:s}); }catch(e){}
  },[useServer,domainDispatch]);

  /* ---------- 树节点 CRUD ---------- */
  const addProject=useCallback((name)=>{
    const next={...domain,_uid:domain._uid};
    const pr=getOrCreateProject(next,name);
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer) apiMkdir(encSeg(pr.name)).catch(()=>{});
    selectNode({type:'project',prid:pr.id});
    toast('项目已创建','success');
  },[domain,useServer,domainDispatch,selectNode,toast]);

  const addPlatform=useCallback((prid,name)=>{
    const pr=findProject(domain,prid); if(!pr)return;
    const next={...domain,_uid:domain._uid};
    const target=getOrCreateProject(next,pr.name);
    const p=getOrCreatePlatform(next,target,name);
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer) apiMkdir(encSeg(pr.name)+'/'+encSeg(p.name)).catch(()=>{});
    selectNode({type:'platform',prid:pr.id,pid:p.id});
  },[domain,useServer,domainDispatch,selectNode]);

  const addVersion=useCallback((prid,pid,name)=>{
    const p=findPlatform(domain,prid,pid); if(!p)return;
    const next={...domain,_uid:domain._uid};
    const pr2=getOrCreateProject(next,findProject(domain,prid).name);
    const p2=getOrCreatePlatform(next,pr2,p.name);
    const v=getOrCreateVersion(next,p2,name);
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer) apiMkdir(encSeg(pr2.name)+'/'+encSeg(p2.name)+'/'+encSeg(v.name)).catch(()=>{});
    selectNode({type:'version',prid,pid,vid:v.id});
  },[domain,useServer,domainDispatch,selectNode]);

  /* 在选中的子目录（任意深度 vid 路径）内部新建下一级子目录 */
  const addFolder=useCallback((prid,pid,vid,name)=>{
    const base=findVersion(domain,prid,pid,vid); if(!base)return null;
    const next={...domain,_uid:domain._uid};
    const base2=findVersion(next,prid,pid,vid); if(!base2)return null;
    const f=getOrCreateFolder(next,base2,name);
    domainDispatch({type:'SET_STATE',state:next});
    const newVid=(vid?vid+'/':'')+f.id;
    if(useServer){
      const names=dirNamesOfVid(next,prid,pid,newVid);
      const pr=findProject(next,prid),p=findPlatform(next,prid,pid);
      if(names&&pr&&p) apiMkdir(encSeg(pr.name)+'/'+encSeg(p.name)+'/'+names.map(encSeg).join('/')).catch(()=>{});
    }
    const newVidPath=(vid?vid+'/':'')+f.id;
    selectNode({type:'version',prid,pid,vid:newVidPath});
    return newVidPath;
  },[domain,useServer,domainDispatch,selectNode]);

  const addFile=useCallback((prid,pid,vid,name)=>{
    const pr0=findProject(domain,prid); if(!pr0)return;
    const next={...domain,_uid:domain._uid};
    const pr2=getOrCreateProject(next,pr0.name);
    let f;
    if(pid&&vid){
      const p2=getOrCreatePlatform(next,pr2,findPlatform(domain,prid,pid).name);
      // vid 可能是 id 路径（深层子目录）：逐级在 next 中还原到目标 folder
      let v2=null,arr=p2.versions;
      for(const id of String(vid).split('/')){
        v2=(arr||[]).find(x=>x.id===id)||null; if(!v2) break; arr=v2.folders;
      }
      if(!v2) v2=getOrCreateVersion(next,p2,findVersion(domain,prid,pid,vid).name);
      f=getOrCreateFile(next,v2,name);
    }else if(pid){
      const p2=getOrCreatePlatform(next,pr2,findPlatform(domain,prid,pid).name);
      f=getOrCreateFile(next,p2,name);
    }else f=getOrCreateRootFile(next,pr2,name);
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer) persistFile(f,pr2.id,pid,vid,f.id);
    selectNode({type:'file',prid:pr2.id,pid:pid||null,vid:vid||null,fid:f.id});
    return f.id;
  },[domain,useServer,domainDispatch,selectNode,persistFile]);

  const renameNode=useCallback((type,prid,pid,vid,fid,newName)=>{
    if(!newName) return;
    const oldRel=type==='file'?relPathOfFile(domain,prid,pid,vid,fid,findFile):relPathOfDir(domain,type,prid,pid,vid);
    const next=buildRenamed(domain,type,prid,pid,vid,fid,newName);
    const newRel=type==='file'?relPathOfFile(next,prid,pid,vid,fid,findFile):relPathOfDir(next,type,prid,pid,vid);
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer&&oldRel&&newRel&&oldRel!==newRel) apiRename(oldRel,newRel,type!=='file').catch(()=>{});
  },[domain,useServer,domainDispatch]);

  const deleteNode=useCallback((type,prid,pid,vid,fid)=>{
    const next={...domain};
    const delRel=type==='file'?relPathOfFile(next,prid,pid,vid,fid,findFile):relPathOfDir(next,type,prid,pid,vid);
    // 回收站快照：从树上摘除前先取引用（摘除只改父级数组，节点对象本身不再被数据树引用）
    let snap=null;
    if(type==='project'){const pr=findProject(next,prid);if(pr)snap={type,node:pr,name:pr.name,loc:null};}
    else if(type==='platform'){const p=findPlatform(next,prid,pid);if(p)snap={type,node:p,name:p.name,loc:{prid,pid:null,vid:null}};}
    else if(type==='version'){const v=findVersion(next,prid,pid,vid);if(v)snap={type,node:v,name:v.name,loc:{prid,pid,parentVid:parentVid(vid),vid}};}
    else {const f=findFile(next,prid,pid,vid,fid);if(f)snap={type,node:f,name:f.name,loc:{prid,pid,vid}};}
    if(snap&&!trashAdd({kind:'node',...snap})) toast('回收站空间不足，该删除无法恢复','warning');
    if(type==='project') next.projects=next.projects.filter(p=>p.id!==prid);
    else if(type==='platform'){const pr=findProject(next,prid);if(pr)pr.platforms=pr.platforms.filter(p=>p.id!==pid);}
    else if(type==='version'){
      const pv=parentVid(vid);
      if(!pv){ const p=findPlatform(next,prid,pid); if(p)p.versions=p.versions.filter(v=>v.id!==vid); }
      else { const parent=findVersion(next,prid,pid,pv); if(parent)parent.folders=(parent.folders||[]).filter(v=>v.id!==String(vid).split('/').pop()); }
    }
    else if(!vid){ if(pid){const p=findPlatform(next,prid,pid);if(p)p.files=(p.files||[]).filter(f=>f.id!==fid);}else{const pr=findProject(next,prid);if(pr)pr.files=(pr.files||[]).filter(f=>f.id!==fid);} }
    else {const v=findVersion(next,prid,pid,vid);if(v)v.files=v.files.filter(f=>f.id!==fid);}
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer&&delRel) (type==='file'?apiDeleteFile(delRel):apiDeleteDir(delRel)).catch(()=>{});
    const sel=ui.currentSel;
    const match=sel.type===type&&(type==='all'||sel.prid===prid)&&(!pid||sel.pid===pid)&&(!vid||sel.vid===vid)&&(!fid||sel.fid===fid);
    if(match){
      if(type==='project'||type==='platform')selectNode({type:'all'});
      else selectNode(pid?{type:'platform',prid,pid}:{type:'project',prid});
    }
  },[domain,useServer,domainDispatch,ui.currentSel,selectNode]);

  /* ---------- 树节点拖拽排序 ---------- */
  const getArr=useCallback((type,prid,pid,vid)=>{
    if(type==='project')return domain.projects;
    if(type==='platform'){const pr=findProject(domain,prid);return pr?pr.platforms:null;}
    if(type==='version'){
      const p=findPlatform(domain,prid,pid); if(!p) return null;
      const pv=parentVid(vid);                    // 首层 → p.versions；深层 → 父 folder 的 folders
      if(!pv) return p.versions;
      const parent=findVersion(domain,prid,pid,pv);
      return parent?(parent.folders||(parent.folders=[])):null;
    }
    if(type==='file'){
      if(!pid){const pr=findProject(domain,prid);return pr?(pr.files||(pr.files=[])):null;}
      if(!vid){const p=findPlatform(domain,prid,pid);return p?(p.files||(p.files=[])):null;}
      const v=findVersion(domain,prid,pid,vid);return v?(v.files||(v.files=[])):null;
    }
    return null;
  },[domain]);
  const onDragStart=useCallback((e,node)=>{
    if(!node){ e.preventDefault(); return; }
    try{
      e.dataTransfer.effectAllowed='move';
      e.dataTransfer.setData('application/x-tc-node',JSON.stringify(node));
      e.dataTransfer.setData('text/plain',node.type);
    }catch(_){}
    uiDispatch({type:'SET_DRAG',node});
  },[uiDispatch]);
  const onDragEnd=useCallback(()=>uiDispatch({type:'SET_DRAG',node:null}),[uiDispatch]);

  /* 节点所属容器（父级）标识。
   * 注意：平台节点的 pid、版本节点的 vid 存的是「自身 id」，不能直接拿来比父级，
   * 所以这里按 type 推导父容器，文件夹（目录 / 子目录）才能在同级之间排序。 */
  const parentKeyOf=useCallback((n)=>{
    if(!n) return null;
    if(n.type==='project')  return 'root';
    if(n.type==='platform') return 'pr:'+n.prid;                        // 目录都挂在项目下
    if(n.type==='version'){                                             // 子目录：深层挂父 folder，首层挂目录
      const pv=parentVid(n.vid);
      return pv?('v:'+n.prid+'/'+n.pid+'/'+pv):('p:'+n.prid+'/'+n.pid);
    }
    return 'f:'+n.prid+'/'+(n.pid||'')+'/'+(n.vid||'');                 // 文件挂在 根/目录/子目录
  },[]);

  /* 拖拽落点判定：
   *   'order'  同一容器内排序（文件、目录、子目录都支持）
   *   'into'   移入 target 对应的容器（项目 / 目录 / 子目录）
   *   null     非法落点（不响应，浏览器显示禁止光标）
   * 支持：文件→项目/目录/子目录/别的文件（移到其所在目录）、子目录→别的目录、目录→别的项目 */
  const planDrop=useCallback((src,target)=>{
    if(!src||!target||src.id===target.id) return null;
    if(src.type===target.type&&parentKeyOf(src)===parentKeyOf(target)) return 'order'; // 同容器同类型 = 排序
    if(src.type==='file'){
      if(target.type==='file')     return 'into';            // 移到目标文件所在目录
      if(target.type==='project')  return (src.prid===target.prid&&!src.pid)?null:'into';
      if(target.type==='platform') return (src.prid===target.prid&&src.pid===target.pid&&!src.vid)?null:'into';
      if(target.type==='version')  return (src.prid===target.prid&&src.pid===target.pid&&src.vid===target.vid)?null:'into';
      return null;
    }
    if(src.type==='version'){
      // 深层子目录：可拖入任意其他目录内部（含跨项目/跨目录），禁止拖入自己的子孙（成环）
      if(target.type==='version'){
        if(target.prid===src.prid&&target.pid===src.pid&&String(target.vid).startsWith(src.vid+'/')) return null;
        if(target.prid===src.prid&&target.pid===src.pid&&target.vid===src.vid) return null;
        return 'into';
      }
      if(target.type==='platform'){
        // 已在该目录首层 = 无需移动；深层子目录拖到所在目录 = 上移到首层
        if(src.prid===target.prid&&src.pid===target.pid&&!String(src.vid).includes('/')) return null;
        return 'into';
      }
      return null;                                           // 项目根下只能放目录，子目录不能上移
    }
    if(src.type==='platform'){
      if(target.type==='platform') return src.prid===target.prid?null:'into';
      if(target.type==='project')  return src.prid===target.prid?null:'into';
      return null;
    }
    return null;                                             // 项目只能排序
  },[parentKeyOf]);

  const onDragOver=useCallback((e,node)=>{
    const mode=planDrop(ui.dragNode,node);
    if(!mode) return null;
    e.preventDefault();
    if(e.dataTransfer) e.dataTransfer.dropEffect='move';
    return mode;
  },[planDrop,ui.dragNode]);

  // 目标容器（由落点节点反推）
  const containerOf=useCallback((target)=>{
    if(target.type==='project') return {type:'project',prid:target.prid,pid:null,vid:null};
    if(target.type==='platform') return {type:'platform',prid:target.prid,pid:target.pid,vid:null};
    if(target.type==='version') return {type:'version',prid:target.prid,pid:target.pid,vid:target.vid};
    // 落在文件上：容器 = 该文件所在目录
    if(target.vid) return {type:'version',prid:target.prid,pid:target.pid,vid:target.vid};
    if(target.pid) return {type:'platform',prid:target.prid,pid:target.pid,vid:null};
    return {type:'project',prid:target.prid,pid:null,vid:null};
  },[]);

  // 单文件移动后，把它 note 里引用到的 _assets 图片一起搬到新目录，避免图片断链
  const moveFileAssets=async(item,oldRel,newRel)=>{
    const imgs=new Set(); const re=/!\[[^\]]*\]\(_assets\/([^)\s]+)\)/g;
    (item.cases||[]).forEach(c=>{ re.lastIndex=0; let m; const s=String(c.note||''); while((m=re.exec(s))) imgs.add(m[1]); });
    if(!imgs.size) return;
    const oldDir=oldRel.split('/').slice(0,-1).join('/');
    const newDir=newRel.split('/').slice(0,-1).join('/');
    if(!oldDir||!newDir||oldDir===newDir) return;
    for(const name of imgs){
      const from=oldDir+'/'+encSeg('_assets')+'/'+encSeg(name);
      const toRel=newDir+'/'+encSeg('_assets')+'/'+encSeg(name);
      try{
        const r=await fetch('/api/asset?path='+from);
        if(!r.ok) continue;
        const blob=await r.blob();
        await apiPutAsset(toRel,blob,blob.type||'image/png');
        await apiDeleteAsset(from);
      }catch(err){ console.warn('搬迁图片失败',name,err); }
    }
  };

  /* 排序持久化用的容器 key，必须与服务端 scanTestdata 里 applyOrder / applyFilesOrder 的 key 完全一致：
   *   项目顺序 → ''；目录顺序 → '项目'；首层子目录顺序 → '项目/目录'；
   *   深层子目录顺序 → 其父目录的完整相对路径（服务端 scanFolderTree 用父目录 rel 作 key）；
   *   文件顺序 → 所在目录 rel + '/#files'（与服务端 filesOrderKey 对应）。
   * 目录和文件各自存一份顺序，避免两者互相覆盖。 */
  const orderKeyOf=useCallback((n)=>{
    const pr=findProject(domain,n.prid); if(!pr) return null;
    if(n.type==='project')  return '';
    if(n.type==='platform') return pr.name;
    const p=n.pid?findPlatform(domain,n.prid,n.pid):null;
    if(n.pid&&!p) return null;
    const base=p?pr.name+'/'+p.name:pr.name;
    if(n.type==='version'){
      const pv=parentVid(n.vid);
      if(!pv) return base;                                  // 首层：父容器是目录
      const names=dirNamesOfVid(domain,n.prid,n.pid,pv);     // 深层：父容器是上级 folder
      return names?base+'/'+names.join('/'):null;
    }
    const names=n.vid?dirNamesOfVid(domain,n.prid,n.pid,n.vid):null;
    if(n.vid&&!names) return null;
    return (names?base+'/'+names.join('/'):base)+'/#files';
  },[domain]);

  const persistOrderOf=useCallback((node,arr)=>{
    if(!useServer||!node||!arr) return;
    const key=orderKeyOf(node); if(key===null) return;
    const names=arr.map(x=>node.type==='file'?x.name+'.csv':x.name);
    apiOrder(key,names).catch(()=>{});
  },[useServer,orderKeyOf]);

  // 把 src 节点移动到 to 容器（末尾）
  const moveNodeTo=useCallback((src,to)=>{
    const next={...domain};
    const srcArr=getArr(src.type,src.prid,src.pid,src.vid);
    let destArr=null;
    if(src.type==='platform'){ const pr=findProject(next,to.prid); destArr=pr?pr.platforms:null; }
    else if(src.type==='version'){
      // 目标是某个子目录（任意深度）→ 移入它的 folders；目标是目录 platform → 移入其 versions
      if(to.type==='version'){ const v=findVersion(next,to.prid,to.pid,to.vid); destArr=v?(v.folders||(v.folders=[])):null; }
      else { const p=findPlatform(next,to.prid,to.pid); destArr=p?p.versions:null; }
    }
    else if(to.type==='version'){ const v=findVersion(next,to.prid,to.pid,to.vid); destArr=v?(v.files||(v.files=[])):null; }
    else if(to.type==='platform'){ const p=findPlatform(next,to.prid,to.pid); destArr=p?(p.files||(p.files=[])):null; }
    else { const pr=findProject(next,to.prid); destArr=pr?(pr.files||(pr.files=[])):null; }
    if(!srcArr||!destArr||srcArr===destArr) return false;
    const si=srcArr.findIndex(x=>x.id===src.id); if(si<0) return false;
    const item=srcArr[si];
    if(destArr.some(x=>x.name===item.name)){ toast('目标位置已存在同名项，未移动','warning'); return false; }
    const oldRel=src.type==='file'
      ? relPathOfFile(domain,src.prid,src.pid,src.vid,src.id,findFile)
      : relPathOfDir(domain,src.type,src.prid,src.pid,src.vid);
    srcArr.splice(si,1);
    destArr.push(item);
    // 移动后 item 的新 vid 路径：移入子目录 → 目标 vid + '/' + 自身 id；移入目录 → 自身 id
    const newVid=src.type==='version'
      ? (to.type==='version'?to.vid+'/'+item.id:item.id)
      : item.id;
    const newRel=src.type==='file'
      ? relPathOfFile(next,to.prid,to.type==='version'?to.pid:(to.type==='platform'?to.pid:null),to.type==='version'?to.vid:null,item.id,findFile)
      : (src.type==='platform'
        ? relPathOfDir(next,'platform',to.prid,item.id,null)
        : relPathOfDir(next,'version',to.prid,to.pid,newVid));
    domainDispatch({type:'SET_STATE',state:next});
    // 跨容器移动后两边的顺序表都要更新：旧容器去掉该项、新容器把该项追加到末尾
    // （node 用目标容器的位置信息，才能算出新容器的 key）
    if(useServer){
      persistOrderOf(src,srcArr);
      persistOrderOf({prid:to.prid,pid:to.pid||null,vid:to.vid||null,type:src.type},destArr);
    }
    // 选中项跟着节点走，否则移动后详情页还停在旧位置
    const cur=ui.currentSel;
    if(cur&&cur.prid===src.prid){
      if(src.type==='platform'&&cur.type==='platform'&&cur.pid===src.pid)
        uiDispatch({type:'SET_SEL',sel:{type:'platform',prid:to.prid,pid:item.id}});
      else if(src.type==='version'&&(cur.type==='version'||cur.type==='platform')&&cur.pid===src.pid&&(cur.vid===src.vid))
        uiDispatch({type:'SET_SEL',sel:{type:'version',prid:to.prid,pid:to.pid,vid:newVid}});
      else if(src.type==='file'&&cur.type==='file'&&cur.fid===src.id&&(cur.pid||null)===(src.pid||null)&&(cur.vid||null)===(src.vid||null))
        uiDispatch({type:'SET_SEL',sel:{type:'file',prid:to.prid,pid:to.type==='project'?null:to.pid,vid:to.type==='version'?to.vid:null,fid:item.id}});
    }
    // 把要移动到的祖先目录展开，让用户看到结果
    const keys=[]; if(to.prid)keys.push('pr:'+to.prid);
    if(to.pid)keys.push('p:'+to.pid); if(to.vid)keys.push('v:'+to.vid);
    if(keys.length) uiDispatch({type:'EXPAND_NODES',keys});
    if(useServer&&oldRel&&newRel&&oldRel!==newRel){
      (async()=>{
        try{
          const parent=newRel.split('/').slice(0,-1).join('/');
          if(parent) await apiMkdir(parent).catch(()=>{});
          await apiRename(oldRel,newRel,src.type!=='file');
          if(src.type==='file') await moveFileAssets(item,oldRel,newRel);
        }catch(e){ console.warn('移动节点失败',e); }
      })();
    }
    return true;
  },[domain,getArr,toast,domainDispatch,uiDispatch,useServer,ui.currentSel,persistOrderOf]);

  // 编辑用例文件：改名 + 可选移动到目标目录（target: {type:'project'|'platform'|'version',prid,pid,vid} 或 null）
  const editFile=useCallback((src,newName,target)=>{
    const next={...domain,_uid:domain._uid};
    const sf=findFile(next,src.prid,src.pid||null,src.vid||null,src.fid);
    if(!sf){ toast('用例文件不存在','warning'); return {error:'用例文件不存在'}; }
    const oldRel=relPathOfFile(domain,src.prid,src.pid||null,src.vid||null,src.fid,findFile);
    const nm=String(newName||'').trim();
    let toPrid=src.prid,toPid=src.pid||null,toVid=src.vid||null,moved=false;
    if(target){
      const same=target.prid===src.prid && (
        target.type==='project' ? (!src.pid&&!src.vid) :
        target.type==='platform' ? ((target.pid||null)===(src.pid||null)&&!src.vid) :
        (target.pid===src.pid&&(target.vid||null)===(src.vid||null)));
      if(!same){
        const srcArr=getArr('file',src.prid,src.pid||null,src.vid||null);
        const si=srcArr?srcArr.findIndex(x=>x.id===src.fid):-1;
        if(si<0) return {error:'源文件不存在'};
        let destArr=null;
        if(target.type==='project'){ const pr=findProject(next,target.prid); destArr=pr?(pr.files||(pr.files=[])):null; }
        else if(target.type==='platform'){ const pf=findPlatform(next,target.prid,target.pid); destArr=pf?(pf.files||(pf.files=[])):null; }
        else { const v=findVersion(next,target.prid,target.pid,target.vid); destArr=v?(v.files||(v.files=[])):null; }
        if(!destArr){ toast('目标目录不存在','warning'); return {error:'目标目录不存在'}; }
        const finalName=nm||sf.name;
        if(destArr.some(x=>x.name===finalName)){ toast('目标位置已存在同名文件','warning'); return {error:'已存在同名文件'}; }
        const item2={...srcArr.splice(si,1)[0]}; if(nm) item2.name=nm;
        destArr.push(item2);
        moved=true;
        toPrid=target.prid; toPid=target.type==='project'?null:(target.pid||null); toVid=target.type==='version'?(target.vid||null):null;
      }
    }
    if(!moved&&nm){
      const srcArr=getArr('file',src.prid,src.pid||null,src.vid||null);
      const si=srcArr?srcArr.findIndex(x=>x.id===src.fid):-1;
      if(si>=0) srcArr[si]={...srcArr[si],name:nm};   // 新对象引用，保证名称刷新
    }
    const newRel=relPathOfFile(next,toPrid,toPid,toVid,src.fid,findFile);
    domainDispatch({type:'SET_STATE',state:next});
    // 用新的 sel 对象触发侧栏各分组重渲染（刷新新的位置/名称）
    uiDispatch({type:'SET_SEL',sel:{type:'file',prid:toPrid,pid:toPid||null,vid:toVid||null,fid:src.fid}});
    const keys=['pr:'+toPrid]; if(toPid)keys.push('p:'+toPid); if(toVid)keys.push('v:'+toVid);
    uiDispatch({type:'EXPAND_NODES',keys});
    if(useServer&&oldRel&&newRel&&oldRel!==newRel){
      (async()=>{
        try{
          const parent=newRel.split('/').slice(0,-1).join('/');
          if(parent) await apiMkdir(parent).catch(()=>{});
          await apiRename(oldRel,newRel,false);
          if(moved) await moveFileAssets(sf,oldRel,newRel);
        }catch(e){ console.warn('调整用例文件失败',e); }
      })();
    }
    toast(moved?'用例文件已移动':'用例文件已保存','success');
    return {ok:true};
  },[domain,getArr,toast,domainDispatch,uiDispatch,useServer,moveFileAssets]);

  // 编辑用例：更新字段 + 可选移动到目标用例文件（targetLoc 为空或与源相同 → 仅更新）
  const editCase=useCallback((source,targetLoc,patches)=>{
    const next={...domain,_uid:domain._uid};
    const sf=findFile(next,source.prid,source.pid||null,source.vid||null,source.fid);
    if(!sf){ toast('用例所在文件不存在','warning'); return false; }
    const cid=patches&&patches.id;
    const i=sf.cases.findIndex(c=>c.id===cid);
    if(i<0){ toast('用例不存在','warning'); return false; }
    const same=!targetLoc||(targetLoc.prid===source.prid&&(targetLoc.pid||null)===(source.pid||null)&&(targetLoc.vid||null)===(source.vid||null)&&targetLoc.fid===source.fid);
    if(same){
      sf.cases[i]={...sf.cases[i],...patches};
      ensureCaseNos(sf.cases);
      domainDispatch({type:'SET_STATE',state:next});
      if(useServer) persistFile(sf,source.prid,source.pid||null,source.vid||null,source.fid);
      toast('用例已保存','success');
      return true;
    }
    const tf=findFile(next,targetLoc.prid,targetLoc.pid||null,targetLoc.vid||null,targetLoc.fid);
    if(!tf){ toast('目标用例文件不存在','warning'); return false; }
    const moved={...sf.cases[i],...patches};
    sf.cases.splice(i,1);
    tf.cases.push(moved);
    ensureCaseNos(sf.cases); ensureCaseNos(tf.cases);
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer){
      persistFile(sf,source.prid,source.pid||null,source.vid||null,source.fid);
      persistFile(tf,targetLoc.prid,targetLoc.pid||null,targetLoc.vid||null,targetLoc.fid);
    }
    toast('用例已保存并移动到目标文件','success');
    return true;
  },[domain,useServer,domainDispatch,persistFile,toast]);

  // horiz=true 时按横向中点判断插入位置（顶部 tab 拖拽用）
  const onDrop=useCallback((e,target,horiz=false)=>{
    const src=ui.dragNode; uiDispatch({type:'SET_DRAG',node:null});
    const mode=planDrop(src,target);
    if(!mode) return;
    e.preventDefault();
    if(mode==='into'){ moveNodeTo(src,containerOf(target)); return; }
    // mode==='order'（同容器内排序）：文件 / 目录 / 子目录都走这里
    if(src.type!==target.type) return;
    const arr=getArr(src.type,src.prid,src.pid,src.vid);
    if(!arr)return;
    const si=arr.findIndex(x=>x.id===src.id); if(si<0)return;
    const rect=e.currentTarget&&e.currentTarget.getBoundingClientRect?e.currentTarget.getBoundingClientRect():null;
    const after=rect?(horiz?e.clientX>rect.left+rect.width/2:e.clientY>rect.top+rect.height/2):false;
    const [item]=arr.splice(si,1);
    const ti=arr.findIndex(x=>x.id===target.id);
    if(ti<0)arr.push(item); else arr.splice(after?ti+1:ti,0,item);
    domainDispatch({type:'SET_STATE',state:{...domain}});
    persistOrderOf(src,arr);
  },[ui.dragNode,uiDispatch,domain,domainDispatch,getArr,planDrop,containerOf,moveNodeTo,persistOrderOf]);

  /* ---------- 当前节点（侧栏选中项）的编辑 / 删除 ----------
   * 右侧筛选行新增的「编辑 / 删除」按钮作用于「当前选中的节点」，
   * 与原来侧栏行内按钮一致：文件=重命名/删除文件，目录=重命名/删除目录，
   * 子目录=重命名/删除子目录，项目=重命名/删除项目。 */
  // 把 currentSel 转换成 deleteNode(type,prid,pid,vid,fid) 所需参数
  const selDelArgs=useCallback((sel)=>{
    if(!sel||sel.type==='all') return null;
    const prid=sel.prid;
    if(sel.type==='project')  return ['project',prid,null,null,null];
    if(sel.type==='platform') return ['platform',prid,sel.pid,null,null];
    if(sel.type==='version')  return ['version',prid,sel.pid,sel.vid,null];
    if(sel.type==='file')     return ['file',prid,sel.pid||null,sel.vid||null,sel.fid];
    return null;
  },[ ]);
  // 编辑名称：按节点类型定位实体并弹出重命名
  const editCurrent=useCallback(()=>{
    const sel=ui.currentSel; if(!sel||sel.type==='all') return;
    let name='';
    if(sel.type==='project'){ const pr=findProject(domain,sel.prid); if(!pr)return; name=pr.name;
      prompt('重命名','新名称',name,n=>renameNode('project',sel.prid,null,null,null,n)); return; }
    if(sel.type==='platform'){ const p=findPlatform(domain,sel.prid,sel.pid); if(!p)return; name=p.name;
      prompt('重命名','新名称',name,n=>renameNode('platform',sel.prid,sel.pid,null,null,n)); return; }
    if(sel.type==='version'){ const v=findVersion(domain,sel.prid,sel.pid,sel.vid); if(!v)return; name=v.name;
      prompt('重命名','新名称',name,n=>renameNode('version',sel.prid,sel.pid,sel.vid,null,n)); return; }
    if(sel.type==='file'){ const f=findFile(domain,sel.prid,sel.pid||null,sel.vid||null,sel.fid); if(!f)return;
      openDialog({kind:'editFile',title:'编辑用例文件',file:{prid:sel.prid,pid:sel.pid||null,vid:sel.vid||null,fid:sel.fid,name:f.name}}); return; }
  },[ui.currentSel,domain,prompt,renameNode,openDialog]);
  // 删除：按节点类型给出对应确认文案
  const deleteCurrent=useCallback(()=>{
    const sel=ui.currentSel; const args=selDelArgs(sel); if(!args) return;
    const [type,prid,pid,vid,fid]=args;
    let label=''; let msg='';
    if(type==='project'){ const pr=findProject(domain,prid); if(!pr)return; label=pr.name; msg='删除项目「'+label+'」及其下所有内容？'; }
    else if(type==='platform'){ const p=findPlatform(domain,prid,pid); if(!p)return; label=p.name; msg='删除「'+label+'」及其下所有内容？'; }
    else if(type==='version'){ const v=findVersion(domain,prid,pid,vid); if(!v)return; label=v.name; msg='删除「'+label+'」及其下所有用例？'; }
    else { const f=findFile(domain,prid,pid,vid,fid); if(!f)return; label=f.name; msg='删除文件「'+label+'」及其下所有用例？'; }
    confirm('删除',msg,()=>deleteNode(type,prid,pid,vid,fid));
  },[ui.currentSel,domain,selDelArgs,confirm,deleteNode]);
  // 是否允许编辑 / 删除（未选中具体节点时禁用）
  const canEditCurrent=!!(ui.currentSel&&ui.currentSel.type!=='all');

  /* ---------- 用例 CRUD ---------- */
  const saveCase=useCallback((prid,pid,vid,fid,c)=>{
    const next={...domain};
    const f=findFile(next,prid,pid,vid,fid); if(!f)return;
    const i=f.cases.findIndex(x=>x.id===c.id);
    if(i>=0) f.cases[i]={...f.cases[i],...c};
    else f.cases.push(toCaseObj(next,c));
    ensureCaseNos(f.cases);
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer) persistFile(f,prid,pid,vid,fid);
    toast('用例已保存','success');
  },[domain,useServer,domainDispatch,persistFile,toast]);

  const openCaseForm=useCallback((row)=>{
    const editing=!!(row&&row.c&&row.c.id);
    const loc={prid:row.prid,pid:row.pid||null,vid:row.vid||null,fid:row.fid};
    openDialog({
      kind:'caseForm',title:editing?'编辑用例':'新增用例',editing,loc,
      case:editing?{...row.c}:{},
      onSave:(form,targetLoc)=>{
        if(editing) editCase(loc,targetLoc,{...row.c,...form});
        else{
          const base=domainRef.current;
          const next={...base,_uid:base._uid};
          const tgt=targetLoc&&targetLoc.fid?targetLoc:loc;
          const f=findFile(next,tgt.prid,tgt.pid,tgt.vid,tgt.fid); if(!f)return;
          f.cases.push(toCaseObj(next,form)); ensureCaseNos(f.cases);
          domainDispatch({type:'SET_STATE',state:next});
          if(useServer) persistFile(f,tgt.prid,tgt.pid,tgt.vid,tgt.fid);
          toast('用例已新增','success');
        }
      },
    });
  },[openDialog,editCase,domainDispatch,useServer,persistFile,toast]);

  const deleteCaseNow=useCallback((row)=>{
    if(!row||!row.c)return;
    const next={...domain};
    const f=findFile(next,row.prid,row.pid,row.vid,row.fid); if(!f)return;
    if(!trashAdd({kind:'case',name:row.c.name,prid:row.prid,pid:row.pid,vid:row.vid,fid:row.fid,c:{...row.c}}))
      toast('回收站空间不足，该删除无法恢复','warning');
    f.cases=f.cases.filter(x=>x.id!==row.c.id);
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer) persistFile(f,row.prid,row.pid,row.vid,row.fid);
    uiDispatch({type:'REMOVE_CASES',keys:[rowKey(row)]});
    toast('用例已删除','success');
  },[domain,domainDispatch,useServer,persistFile,uiDispatch,toast]);
  const deleteCase=useCallback((row)=>{
    if(!row||!row.c)return;
    confirm('删除用例','确定删除该用例「'+row.c.name+'」？可在回收站恢复。',()=>deleteCaseNow(row));
  },[confirm,deleteCaseNow]);

  const batchSetStatus=useCallback((status)=>{
    const keys=[...ui.selectedCases];
    const next={...domain};
    const byFile=new Map();
    let done=0;
    const now=Date.now();
    next.projects.forEach(pr=>eachProjectFile(pr,(f,loc)=>{
      f.cases.forEach(c=>{
        const k=rowKey({prid:pr.id,pid:loc.pid,vid:loc.vid,fid:f.id,c});
        if(keys.includes(k)){ c.status=status; if(status!=='未执行'){ c.executedAt=now; done++; } const id=pr.id+'|'+(loc.pid||'')+'|'+(loc.vid||'')+'|'+f.id; byFile.set(id,{f,loc,prid:pr.id}); }
      });
    }));
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer) byFile.forEach(({f,loc,prid})=>persistFile(f,prid,loc.pid,loc.vid,f.id));
    if(done) bumpExecDaily(done);
    uiDispatch({type:'CLEAR_CASES'});
    toast('批量状态已更新','success');
  },[domain,ui.selectedCases,domainDispatch,useServer,persistFile,uiDispatch,toast]);

  const batchDelete=useCallback(()=>{
    if(!ui.selectedCases.size)return;
    confirm('批量删除','确定删除选中的 '+ui.selectedCases.size+' 条用例？可在回收站恢复。',()=>{
      const keys=[...ui.selectedCases];
      const next={...domain};
      const byFile=new Map();
      const rows=[];
      next.projects.forEach(pr=>eachProjectFile(pr,(f,loc)=>{
        f.cases.forEach(c=>{
          if(keys.includes(rowKey({prid:pr.id,pid:loc.pid,vid:loc.vid,fid:f.id,c})))
            rows.push({prid:pr.id,pid:loc.pid,vid:loc.vid,fid:f.id,c:{...c}});
        });
        const before=f.cases.length;
        f.cases=f.cases.filter(c=>!keys.includes(rowKey({prid:pr.id,pid:loc.pid,vid:loc.vid,fid:f.id,c})));
        if(f.cases.length!==before) byFile.set(f.id,{f,loc,prid:pr.id});
      }));
      if(rows.length&&!trashAdd({kind:'cases',name:'批量删除 '+rows.length+' 条用例',rows}))
        toast('回收站空间不足，部分删除无法恢复','warning');
      domainDispatch({type:'SET_STATE',state:next});
      if(useServer) byFile.forEach(({f,loc,prid})=>persistFile(f,prid,loc.pid,loc.vid,f.id));
      uiDispatch({type:'CLEAR_CASES'});
      toast('已删除选中用例','success');
    });
  },[ui.selectedCases,confirm,domain,domainDispatch,useServer,persistFile,uiDispatch,toast]);

  /* ---------- 执行页 ---------- */
  const openExecution=useCallback((row)=>{
    if(!row||!row.c)return;
    openDialog({kind:'execution',title:'执行用例：'+row.c.name,row});
  },[openDialog]);
  const saveExec=useCallback((row,status,note)=>{
    const next={...domain};
    const f=findFile(next,row.prid,row.pid,row.vid,row.fid); if(!f)return;
    const c=f.cases.find(x=>x.id===row.c.id); if(!c)return;
    c.status=status; c.note=note;
    if(status&&status!=='未执行'){ c.executedAt=Date.now(); bumpExecDaily(1); }
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer) persistFile(f,row.prid,row.pid,row.vid,row.fid);
  },[domain,domainDispatch,useServer,persistFile]);
  const execAssetRel=useCallback((row,name)=>{
    const base=row.vid?relPathOfDir(domain,'version',row.prid,row.pid,row.vid)
      :(row.pid?relPathOfDir(domain,'platform',row.prid,row.pid):relPathOfDir(domain,'project',row.prid));
    return base+'/'+encSeg('_assets')+'/'+encSeg(name);
  },[domain]);
  const uploadExecImage=useCallback(async(row,file)=>{
    if(!useServer){ toast('粘贴图片需要本地服务模式','warning'); return null; }
    let ext=(file.type||'').split('/')[1]||'png'; if(ext==='jpeg')ext='jpg';
    const name='img-'+row.c.id+'-'+Date.now()+'.'+ext;
    try{
      await apiPutAsset(execAssetRel(row,name),file,file.type||'image/png');
      return name;
    }catch(e){ toast('图片保存失败：'+e.message,'danger'); return null; }
  },[useServer,toast,execAssetRel]);

  /* ---------- 导入 ---------- */
  const readCSVs=useCallback(async(files)=>{
    const csvs=Array.from(files||[]).filter(f=>/\.csv$/i.test(f.name));
    if(!csvs.length){ toast('未找到 CSV 文件','warning'); return null; }
    // 保持与 csvs 相同顺序，避免并发读取完成顺序不同导致内容与文件名错配
    const contents=await Promise.all(csvs.map(f=>new Promise(resolve=>readTextSmart(f,resolve))));
    // 修复表只能覆盖已知短语；仍有替换字符说明原文损坏无法逆转，需要人工核对
    const left=contents.reduce((a,t)=>a+countMojibake(t),0);
    if(left>0) toast(`导入内容中有 ${left} 处乱码无法自动修复，请在导入后手工核对`,'warning');
    return {csvs,contents};
  },[toast]);

  const importCSVs=useCallback(async(files)=>{
    const data=await readCSVs(files); if(!data)return;
    openDialog({kind:'importCSV',title:'导入 CSV（选择目录）',...data});
  },[readCSVs,openDialog]);

  const applyImportPayload=useCallback(async(payload,summaryText,isReplace=true,options)=>{
    const opts=options||{};
    const dirSpecs=Array.isArray(opts.dirs)?opts.dirs:[];   // [{platform, version}] 需创建的（可能为空的）目录；version 可为 'a/b/c' 深层路径
    const dirProjName=opts.projectName||null;
    const silentProgress=!!opts.noStartProgress;             // true = 外层统一管进度，本函数不再报告任何百分比
    if(!silentProgress) startProgress('准备导入…');
    const reportPct=(phase,pct,msg)=>{ if(!silentProgress) updateProgress(phase,pct,msg); };
    try{
    const snapshots=payload.map(item=>{
      const old=fileByRelPath(domain,item.relPath);
      return {rel:item.relPath,oldCases:old?JSON.parse(JSON.stringify(old.cases)):null};
    });
    reportPct(0,5,'解析导入项 ('+payload.length+' 个文件)');
    let state=domain;
    let serverOK=false;
    if(useServer){
      try{
        reportPct(1,12,'创建服务端目录…');
        if(dirSpecs.length){
          const mk=[];
          dirSpecs.forEach(({platform,version})=>{
            const pn=dirProjName||(payload[0]?decodeURIComponent(payload[0].relPath.split('/')[0]):'');
            if(!pn) return;
            const vSegs=version?String(version).split('/').filter(Boolean).map(encSeg):[];
            mk.push([encSeg(pn),encSeg(platform)].concat(vSegs).join('/'));
          });
          for(const rel of new Set(mk)){
            if(!await apiMkdir(rel)) throw new Error('服务端创建目录失败');
          }
        }
        reportPct(1,22,'上传文件到服务端…');
        if(payload.length) await apiImportFiles(payload);
        reportPct(1,35,'同步服务端数据…');
        state=await loadServer(); domainDispatch({type:'SET_STATE',state}); serverOK=true;
      }
      catch(e){ throw new Error(`服务端导入未确认，请核对平台文件后重试：${e.message||'网络连接失败'}`); }
    }
    if(!serverOK){
      reportPct(2,42,'创建目录结构…');
      const next={...domain,_uid:domain._uid};
      const ensureFolderChain=(p,nameSegs)=>{
        let list=p.versions||[],node=null;
        for(const seg of nameSegs){
          node=(list||[]).find(x=>x.name===seg)||null;
          if(!node){ node={id:nid(next),name:seg,files:[],folders:[]}; list.push(node); }
          if(!node.folders) node.folders=[];
          list=node.folders;
        }
        return node;
      };
      if(dirSpecs.length){
        const pn=dirProjName||(payload[0]?decodeURIComponent(payload[0].relPath.split('/')[0]):'');
        if(pn){
          const pr=getOrCreateProject(next,pn);
          dirSpecs.forEach(({platform,version})=>{
            const p=getOrCreatePlatform(next,pr,platform);
            if(version) ensureFolderChain(p,String(version).split('/').filter(Boolean));
          });
        }
      }
      const total=payload.length;
      for(let i=0;i<total;i++){
        const item=payload[i];
        const segs=item.relPath.split('/');
        const pr=getOrCreateProject(next,decodeURIComponent(segs[0]));
        const p=getOrCreatePlatform(next,pr,decodeURIComponent(segs[1]));
        let f;
        if(segs.length>=4){
          const dirSegs=segs.slice(2,-1).map(decodeURIComponent);
          const v=ensureFolderChain(p,dirSegs);
          f=getOrCreateFile(next,v,decodeURIComponent(segs[segs.length-1]).replace(/\.csv$/i,''));
        }else f=getOrCreateFile(next,p,decodeURIComponent(segs[2]).replace(/\.csv$/i,''));
        if(isReplace){
          f.cases=parseCSVText(item.text).filter(c=>c.name).map(c=>toCaseObj(next,c));
          ensureCaseNos(f.cases);
        }else f.cases.push(...parseCSVText(item.text).filter(c=>c.name).map(c=>toCaseObj(next,c)));
        if(total>0) reportPct(2,42+Math.round((i+1)/total*45),'导入中 '+Math.round((i+1)/total*100)+'% ('+(i+1)+'/'+total+')');
      }
      state=next;
      domainDispatch({type:'SET_STATE',state:next});
    }
    reportPct(3,94,'计算差异对比…');
    const diffs=[];
    snapshots.forEach(sn=>{
      if(!sn.oldCases)return;
      const f=fileByRelPath(state,sn.rel);
      let display; try{ display=decodeURIComponent(sn.rel); }catch(e){ display=sn.rel; }
      diffs.push({rel:sn.rel,display,...diffCases(sn.oldCases,f?f.cases:[])});
    });
    const extra=dirSpecs.length?('，'+dirSpecs.length+' 个文件夹'):'';
    const summary=summaryText+'：'+payload.length+' 个文件'+extra+(serverOK?'已保存到平台。':'已导入（本地模式，未上传到平台）。');
    reportPct(3,100,'导入完成');
    return {diffs,summary,newCount:payload.length-diffs.length};
    }catch(e){
      return {error:e.message||'导入失败，请核对平台文件后重试'};
    }finally{
      if(!silentProgress) finishProgress();
    }
  },[domain,useServer,domainDispatch,startProgress,updateProgress,finishProgress]);

  const importFiles=useCallback(async({csvs,contents,projectName,platformName,versionName,fileNames})=>{
    const dirSegs=[encSeg(projectName),encSeg(platformName)];
    if(versionName) String(versionName).split('/').filter(Boolean).forEach(s=>dirSegs.push(encSeg(s)));
    const names=(fileNames&&fileNames.length?fileNames:csvs.map(f=>f.name.replace(/\.csv$/i,'')))
      .map((n,i)=>String(n==null?'':n).trim()||csvs[i].name.replace(/\.csv$/i,''));
    const payload=csvs.map((f,i)=>({relPath:dirSegs.concat(encSeg(names[i]+'.csv')).join('/'),text:contents[i]||''}));
    return applyImportPayload(payload,'导入完成',true);
  },[applyImportPayload]);

  // 导入弹窗内新增目录：按层级即时创建项目 / 目录 / 子目录（可任意深度），返回新节点位置
  //   {prid 为空} → 新建项目；{pid 为空} → 在项目下新建目录；否则在 pid 下 parentVid(''=第一层子目录) 处新建子目录
  const createImportDir=useCallback(({prid,pid,parentVid,name})=>{
    const nm=String(name||'').trim();
    if(!nm) return {error:'请输入名称'};
    const next={...domain,_uid:domain._uid};
    let result=null;
    if(!prid){
      if(domain.projects.some(p=>p.name===nm)) return {error:'已存在同名项目'};
      const pr=getOrCreateProject(next,nm);
      result={prid:pr.id,pid:null,vid:null};
      if(useServer) apiMkdir(encSeg(pr.name)).catch(()=>{});
    }else{
      const pr=findProject(next,prid);
      if(!pr) return {error:'项目不存在'};
      if(!pid){
        const p=getOrCreatePlatform(next,pr,nm);
        result={prid,pid:p.id,vid:null};
        if(useServer) apiMkdir(encSeg(pr.name)+'/'+encSeg(p.name)).catch(()=>{});
      }else{
        const p=findPlatform(next,prid,pid);
        if(!p) return {error:'目录不存在'};
        if(!parentVid){
          const v=getOrCreateVersion(next,p,nm);
          result={prid,pid,vid:v.id};
          if(useServer) apiMkdir(encSeg(pr.name)+'/'+encSeg(p.name)+'/'+encSeg(v.name)).catch(()=>{});
        }else{
          const base=findVersion(next,prid,pid,parentVid);
          if(!base) return {error:'上级子目录不存在'};
          const f=getOrCreateFolder(next,base,nm);
          const newVid=parentVid+'/'+f.id;
          result={prid,pid,vid:newVid};
          if(useServer){
            const names=dirNamesOfVid(next,prid,pid,newVid);
            if(names) apiMkdir(encSeg(pr.name)+'/'+encSeg(p.name)+'/'+names.map(encSeg).join('/')).catch(()=>{});
          }
        }
      }
    }
    domainDispatch({type:'SET_STATE',state:next});
    return result;
  },[domain,useServer,domainDispatch]);

  const showImportResult=useCallback((result)=>{
    if(!result)return;
    if(result.error){ toast(result.error,'danger'); return; }
    openDialog({kind:'importResult',title:result.diffs&&result.diffs.length?'导入覆盖对比':'导入完成',result});
  },[openDialog,toast]);

  // 统一入口：打开导入面板（可预置拖入的文件 / 文件夹）
  const openImport=useCallback(()=>openDialog({kind:'import',title:'导入'}),[openDialog]);
  const openImportWith=useCallback((payload)=>{
    let files=[],dirs=[];
    if(Array.isArray(payload)) files=payload;
    else if(payload&&typeof payload==='object'){ files=Array.from(payload.files||[]); dirs=Array.from(payload.dirs||[]); }
    openDialog({kind:'import',title:'导入',seedFiles:files,seedDirs:dirs});
  },[openDialog]);

  // 按文件夹层级导入到指定项目：relPath = 项目/目录/子目录/文件
  // dirs：拖动时收集到的目录相对路径（可仅导入空文件夹，不强制要求 CSV）
  // 当 domain.projects 为空时，自动用拖入文件的根目录名作为项目名：
  //   1 个根目录 → 创建 1 个项目
  //   多个根目录 → 每个根目录各创建 1 个项目
  const importFolderInto=useCallback(async(files,projectName,dirs)=>{
    const list=Array.from(files||[]);
    const dirList=Array.from(dirs||[]);
    const csvs=list.filter(f=>/\.csv$/i.test(f.name));
    if(!csvs.length&&!dirList.length) return {error:'没有可导入的文件或文件夹'};
    startProgress('准备中…');
    let maxPct=0;                                      // 单调上限：任何新值都 ≥ 上一个
    const emitPct=(pct,msg)=>{
      const safe=Math.max(0,Math.min(100,pct));
      if(safe>=maxPct){ maxPct=safe; updateProgress(0,safe,msg); }
    };
    try{
    emitPct(2,'分析目录结构…');
    // 所有路径的首段 = 顶层根目录（即拖入时最外层的文件夹名）
    const allRels=list.map(f=>f.__relPath||f.webkitRelativePath||f.name).concat(dirList);
    const firsts=allRels.map(r=>String(r).split('/')[0]).filter(Boolean);
    const uniqueRoots=[...new Set(firsts)];
    const autoProj=!domain.projects.length;                    // 无项目时自动建项目
    const multiProj=autoProj&&uniqueRoots.length>1;            // 多根目录 → 多项目

    const groups=multiProj
      ? uniqueRoots.map(root=>({ projName:root, rels:[], dirs:[] }))
      : [{ projName: projectName||(uniqueRoots.length===1?uniqueRoots[0]:(domain.projects[0]?.name||'导入项目')), rels:[], dirs:[] }];

    if(multiProj){
      const findGroup=first=>groups.find(g=>g.projName===first);
      list.forEach(f=>{
        const first=String(f.__relPath||f.webkitRelativePath||f.name).split('/')[0];
        const g=findGroup(first); if(g) g.rels.push(f);
      });
      dirList.forEach(d=>{
        const first=String(d).split('/')[0];
        const g=findGroup(first); if(g) g.dirs.push(d);
      });
    }else{
      groups[0].rels=list; groups[0].dirs=dirList;
    }

    const totalGroups=groups.length;
    const allFilePlacements=[];
    const allDirSpecs=[];
    const allMappings=[];

    for(let gi=0;gi<totalGroups;gi++){
      const g=groups[gi];
      const projName=g.projName;
      if(!projName) continue;
      const gCsvs=g.rels.filter(f=>/\.csv$/i.test(f.name));
      const gDirs=g.dirs;
      let root=null;
      if(multiProj){ root=projName; }
      else{
        const gFirsts=g.rels.map(f=>String(f.__relPath||f.webkitRelativePath||f.name).split('/')[0])
          .concat(gDirs.map(d=>String(d).split('/')[0]));
        if(gFirsts.length&&gFirsts.every(s=>s===gFirsts[0])) root=gFirsts[0];
      }
      const mapSegs=rel=>{ let segs=String(rel).split('/').filter(Boolean); if(root&&segs[0]===root) segs=segs.slice(1); return segs; };
      const dirSpecs=[];
      const dirSeen=new Set();
      const addDirSpec=(segs)=>{
        if(!segs.length) return;
        const key=segs.join('|');
        if(dirSeen.has(key)) return; dirSeen.add(key);
        dirSpecs.push({platform:segs[0],version:segs.length>1?segs.slice(1).join('/'):null});
      };
      gDirs.forEach(d=>addDirSpec(mapSegs(d)));
      const filePlacements=gCsvs.map(f=>{
        const segs=mapSegs(f.__relPath||f.webkitRelativePath||f.name);
        const dirSegs=segs.slice(0,-1);
        addDirSpec(dirSegs);
        return {file:f, segs, projName};
      });
      if(!dirSpecs.length&&!gCsvs.length&&gDirs.length){
        let segs=mapSegs(gDirs[0]);
        if(!segs.length) segs=[String(gDirs[0]).split('/').filter(Boolean)[0]].filter(Boolean);
        addDirSpec(segs);
      }
      allDirSpecs.push({projName, dirSpecs});
      allFilePlacements.push(...filePlacements);
      allMappings.push({projName});
    }

    emitPct(15,'读取 '+allFilePlacements.length+' 个文件…');
    const total=allFilePlacements.length;
    const payloadsByProj=new Map();
    await Promise.all(allFilePlacements.map((fp,idx)=>new Promise(resolve=>{
      const fname=fp.segs[fp.segs.length-1];
      const dirSegs=fp.segs.slice(0,-1);
      readTextSmart(fp.file,text=>{
        const relParts=[fp.projName].concat(dirSegs).concat(fname);
        const relPath=relParts.map(encSeg).join('/');
        if(!payloadsByProj.has(fp.projName)) payloadsByProj.set(fp.projName,[]);
        payloadsByProj.get(fp.projName).push({relPath,text});
        emitPct(15+Math.round((idx+1)/Math.max(total,1)*35),'读取文件 '+(idx+1)+'/'+Math.max(total,1));
        resolve();
      });
    })));

    emitPct(50,'写入数据…');
    const results=[];
    let gi=0;
    for(const mp of allMappings){
      const projName=mp.projName;
      if(!projName) continue;
      const payload=payloadsByProj.get(projName)||[];
      const dirSpecs=(allDirSpecs.find(x=>x.projName===projName)||{}).dirSpecs||[];
      emitPct(50+Math.round((gi+1)/Math.max(totalGroups,1)*45),'导入项目 '+projName+'…');
      const r=await applyImportPayload(payload,'文件夹导入完成',true,{dirs:dirSpecs,projectName:projName,noStartProgress:true});
      if(r?.error){ finishProgress(); return r; }
      if(r) results.push({...r, projName});
      gi++;
    }

    emitPct(100,'导入完成');
    finishProgress();
    if(results.length===0) return {error:'没有可导入的文件或文件夹'};
    if(results.length===1) return results[0];
    const mergedDiffs=results.flatMap(r=>r.diffs||[]);
    const mergedSummary=results.map(r=>`「${r.projName}」: ${r.summary||''}`).join(' · ');
    const mergedNew=results.reduce((a,r)=>a+(r.newCount||0),0);
    return {diffs:mergedDiffs,summary:mergedSummary,newCount:mergedNew};
    }catch(e){ finishProgress(); throw e; }
  },[domain,applyImportPayload,startProgress,updateProgress,finishProgress]);

  const importFolder=useCallback(async(files,dirs)=>{
    const result=await importFolderInto(files,null,dirs);
    if(result&&result.error){ toast(result.error,'warning'); return; }
    showImportResult(result);
  },[importFolderInto,showImportResult,toast]);

  // 把拖入树里选中的文件夹（可含子文件夹）原样创建到项目下：保留所选文件夹自身的名称
  // paths：相对拖入根目录的路径数组，如 ['登录','登录/子目录']
  const importDirsAsFolders=useCallback(async(paths,projectName)=>{
    const list=Array.from(paths||[]).map(p=>String(p).split('/').filter(Boolean)).filter(s=>s.length);
    if(!list.length) return {error:'未选择文件夹'};
    const projName=projectName||((ui.currentSel.type!=='all'&&ui.currentSel.prid)
      ? (findProject(domain,ui.currentSel.prid)?.name||'导入项目')
      : (domain.projects[0]?.name||'导入项目'));
    const dirSpecs=list.map(segs=>({platform:segs[0],version:segs.length>1?segs.slice(1).join('/'):null}));
    const seen=new Set();
    const uniq=dirSpecs.filter(s=>{const k=s.platform+'|'+(s.version||'');if(seen.has(k))return false;seen.add(k);return true;});
    const res=await applyImportPayload([],'文件夹创建完成',true,{dirs:uniq,projectName:projName});
    return res;
  },[ui.currentSel,domain,applyImportPayload]);

  // 按自定义层级导入：relOf(file) 返回项目下的相对路径（不含项目名），如 "目录/子目录/文件.csv"
  const importByRelPaths=useCallback(async(files,projectName,relOf)=>{
    const csvs=Array.from(files||[]).filter(f=>/\.csv$/i.test(f.name));
    if(!csvs.length) return {error:'未找到 CSV 文件'};
    const projName=projectName||((ui.currentSel.type!=='all'&&ui.currentSel.prid)
      ? (findProject(domain,ui.currentSel.prid)?.name||'导入项目')
      : (domain.projects[0]?.name||'导入项目'));
    const payload=[];
    await Promise.all(csvs.map(f=>new Promise(resolve=>{
      const segs=String((relOf&&relOf(f))||'').split('/').filter(Boolean);
      if(!segs.length){ resolve(); return; }
      readTextSmart(f,text=>{
        payload.push({relPath:[encSeg(projName)].concat(segs.map(encSeg)).join('/'),text});
        resolve();
      });
    })));
    if(!payload.length) return {error:'没有可导入的文件'};
    return applyImportPayload(payload,'导入完成');
  },[ui.currentSel,domain,applyImportPayload]);

  /* ---------- 导出 / 备份 ---------- */
  const openExport=useCallback(()=>{
    openDialog({kind:'export',title:'导出'});
  },[openDialog]);
  // scope='all' 时忽略筛选，导出全部项目的用例
  const doExportView=useCallback((scope)=>{
    const all=scope==='all';
    const rows=all?collectCases(domain,{type:'all'}):selectView(domain,ui);
    const name=all?'全部项目':(selName(domain,ui.currentSel)||'当前视图');
    if(!exportView(rows,name)){ toast('当前范围无数据可导出','warning'); return false; }
    closeDialog();
    toast('用例文档已导出','success');
    return true;
  },[domain,ui,toast,closeDialog]);
  const doExportProjects=useCallback((ids)=>{
    const wanted=Array.isArray(ids)?ids:[ids];
    const projects=ids==='__ALL__'?domain.projects.slice():domain.projects.filter(p=>wanted.includes(p.id));
    if(!projects.length){ toast('无项目可导出','warning'); return; }
    const base=projects.length===1?projects[0].name:'全部项目';
    if(!exportProjects(projects,safeFileName(base))){ toast('压缩包内无内容可导出','warning'); return; }
    closeDialog();
    toast('压缩包已导出','success');
  },[domain.projects,closeDialog,toast]);
  const doBackup=useCallback(()=>{
    backupJSON(domain);
    closeDialog();
    toast('备份 JSON 已导出','success');
  },[domain,closeDialog,toast]);
  const doRestore=useCallback((text)=>{
    try{
      const r=restoreJSONText(text,domain);
      domainDispatch({type:'SET_STATE',state:r.state});
      toast(r.migrated?'恢复成功（已迁移为单项目）':'恢复成功','success');
      return true;
    }catch(e){ toast('恢复失败：'+e.message,'danger'); return false; }
  },[domain,domainDispatch,toast]);

  const persistOrder=useCallback((type,key,names)=>{
    if(useServer&&key) apiOrder(key,names).catch(()=>{});
  },[useServer]);

  const reload=useCallback(async()=>{
    if(useServer){const s=await loadServer();domainDispatch({type:'SET_STATE',state:s});}
  },[useServer,domainDispatch]);

  // 从总览屏跳转到项目；attrs 带 fid 时精确选中侧栏文件节点并展开祖先目录，
  // 带 q 时以该文本填充搜索框（如模块名），落地即为筛选后的用例列表
  const jumpProject=useCallback((prid,attrs={})=>{
    if(attrs.fid){
      selectNode({type:'file',prid,pid:attrs.pid||null,vid:attrs.vid||null,fid:attrs.fid});
      const keys=['pr:'+prid];
      if(attrs.pid) keys.push('p:'+attrs.pid);
      if(attrs.vid) keys.push('v:'+attrs.vid);
      uiDispatch({type:'EXPAND_NODES',keys});
    }else{
      selectNode({type:'project',prid});
    }
    // 跳转语义是"从总览屏出发看一个明确范围"：未带 q 时清空搜索，避免残留上次的关键词
    uiDispatch({type:'SET_SEARCH',value:attrs.q||''});
    if(attrs.pri) uiDispatch({type:'SET_PRI',value:attrs.pri});
    if(attrs.st) uiDispatch({type:'SET_ST',value:attrs.st});
  },[selectNode,uiDispatch]);

  /* ---------- 回收站 ---------- */
  const openTrash=useCallback(()=>openDialog({kind:'trash',title:'回收站'}),[openDialog]);

  const restoreTrashEntry=useCallback(async(entry)=>{
    if(!entry) return;
    const next={...domain,_uid:domain._uid};
    let fail=null;
    // 恢复后需要写回服务端的文件 / 目录集合（去重）
    const files=new Map();
    const dirs=new Set();
    const markFile=(f,prid,pid,vid)=>{ if(f) files.set(prid+'|'+(pid||'')+'|'+(vid||'')+'|'+f.id,{f,prid,pid:pid||null,vid:vid||null,fid:f.id}); };
    const walkVersion=(v,prid,pid,vidPath)=>{
      (v.files||[]).forEach(f=>markFile(f,prid,pid,vidPath));
      (v.folders||[]).forEach(ch=>walkVersion(ch,prid,pid,vidPath+'/'+ch.id));
    };

    if(entry.kind==='node'){
      const {type,node,loc}=entry;
      if(type==='project'){
        if(next.projects.some(p=>p.id===node.id||p.name===node.name)) fail='已存在同名项目';
        else next.projects.push(node);
      }else{
        const pr=findProject(next,loc.prid);
        if(!pr) fail='原项目已不存在';
        else if(type==='platform'){
          if(pr.platforms.some(p=>p.id===node.id||p.name===node.name)) fail='已存在同名目录';
          else pr.platforms.push(node);
        }else if(type==='version'){
          const p=findPlatform(next,loc.prid,loc.pid);
          const dupArr=loc.parentVid?(p?findVersion(next,loc.prid,loc.pid,loc.parentVid):null):(p?p.versions:null);
          if(!p) fail='原目录已不存在';
          else if(!dupArr&&loc.parentVid) fail='上级目录已不存在';
          else if(dupArr.some(v=>v.id===node.id||v.name===node.name)) fail='已存在同名子目录';
          else if(!loc.parentVid) p.versions.push(node);
          else{ const parent=findVersion(next,loc.prid,loc.pid,loc.parentVid); (parent.folders=parent.folders||[]).push(node); }
        }else if(type==='file'){
          let arr=null;
          if(loc.vid){ const v=findVersion(next,loc.prid,loc.pid,loc.vid); if(v) arr=(v.files=v.files||[]); }
          else if(loc.pid){ const p=findPlatform(next,loc.prid,loc.pid); if(p) arr=(p.files=p.files||[]); }
          else arr=(pr.files=pr.files||[]);
          if(!arr) fail='原目录已不存在';
          else if(arr.some(f=>f.id===node.id||f.name===node.name)) fail='已存在同名文件';
          else arr.push(node);
        }
      }
      if(!fail){
        if(type==='file'){
          markFile(node,loc.prid,loc.pid,loc.vid);
        }else{
          // 目录节点自身（含空目录）也要在磁盘上重建：apiMkdir 会递归创建父目录
          const dirRel=type==='project'?relPathOfDir(next,'project',node.id,null,null)
            :type==='platform'?relPathOfDir(next,'platform',loc.prid,node.id,null)
            :relPathOfDir(next,'version',loc.prid,loc.pid,loc.parentVid?loc.parentVid+'/'+node.id:node.id);
          if(dirRel) dirs.add(dirRel);
          if(type==='project') eachProjectFile(node,(f,l)=>markFile(f,node.id,l.pid,l.vid));
          else if(type==='platform'){
            // 平台条目的 loc.pid 为 null，子文件定位必须用平台自身 id
            (node.files||[]).forEach(f=>markFile(f,loc.prid,node.id,null));
            (node.versions||[]).forEach(v=>walkVersion(v,loc.prid,node.id,v.id));
          }
          else if(type==='version') walkVersion(node,loc.prid,loc.pid,loc.parentVid?loc.parentVid+'/'+node.id:node.id);
        }
      }
    }else{
      // case / cases：恢复到原文件
      const rows=entry.rows||(entry.c?[{prid:entry.prid,pid:entry.pid,vid:entry.vid,fid:entry.fid,c:entry.c}]:[]);
      let restored=0,missing=0;
      rows.forEach(r=>{
        const f=findFile(next,r.prid,r.pid||null,r.vid||null,r.fid);
        if(!f){ missing++; return; }
        const c={...r.c};
        if(f.cases.some(x=>x.id===c.id)) c.id=nid(next);   // 同文件已有同 id（曾恢复过）时换新 id
        f.cases.push(c); restored++;
        markFile(f,r.prid,r.pid,r.vid);
      });
      if(!restored) fail=missing?'原文件已不存在，无法恢复':'无可恢复内容';
      else if(missing) toast(missing+' 条所在文件已不存在，已恢复其余 '+restored+' 条','warning');
    }
    if(fail){ toast('恢复失败：'+fail,'warning'); return; }

    domainDispatch({type:'SET_STATE',state:next});
    trashRemove(entry.id);
    // 服务端模式：把恢复的目录 / 文件写回磁盘（apiMkdir 会递归创建父目录）
    if(useServer){
      try{ for(const d of dirs) await apiMkdir(d); }
      catch(e){ console.warn('恢复目录写回失败',e); }
      for(const it of files.values()){
        const rel=relPathOfFile(next,it.prid,it.pid,it.vid,it.fid,findFile);
        if(!rel) continue;
        try{
          const dir=rel.split('/').slice(0,-1).join('/');
          if(dir) await apiMkdir(dir);
          await apiPutFile(rel,toCSV(it.f.cases.map(c=>({c})),true));
        }catch(e){ console.warn('恢复写回失败',rel,e); }
      }
    }
    toast('已恢复「'+(entry.name||'内容')+'」','success');
  },[domain,useServer,domainDispatch,toast]);

  const removeTrashEntry=useCallback((id)=>{ trashRemove(id); },[]);
  const clearTrash=useCallback(()=>{ trashClear(); toast('回收站已清空','success'); },[toast]);

  /* ---------- 用例移动 / 复制 ---------- */
  const openMoveCases=useCallback((mode)=>{
    if(!ui.selectedCases.size){ toast('请先勾选要'+(mode==='copy'?'复制':'移动')+'的用例','warning'); return; }
    openDialog({kind:'moveCases',title:mode==='copy'?'复制用例到…':'移动用例到…',mode});
  },[ui.selectedCases.size,openDialog,toast]);

  // target: {prid,pid,vid,fid} 目标用例文件；mode: 'move'|'copy'
  const doMoveCases=useCallback((target,mode)=>{
    const keys=[...ui.selectedCases]; if(!keys.length) return false;
    const next={...domain,_uid:domain._uid};
    const tf=findFile(next,target.prid,target.pid||null,target.vid||null,target.fid);
    if(!tf){ toast('目标文件不存在','warning'); return false; }
    const touched=new Map();   // 移动模式下被修改的源文件
    let done=0,skipped=0;
    keys.forEach(k=>{
      const seg=String(k).split('|');
      const prid=seg[0],pid=seg[1]||null,vid=seg[2]||null,fid=seg[3],cid=seg[4];
      const f=findFile(next,prid,pid,vid,fid);
      if(!f||f===tf){ skipped++; return; }
      const i=f.cases.findIndex(x=>x.id===cid); if(i<0){ skipped++; return; }
      if(mode==='copy') tf.cases.push({...f.cases[i],id:nid(next)});
      else{ touched.set(k,{f,prid,pid,vid,fid}); tf.cases.push(f.cases.splice(i,1)[0]); }
      done++;
    });
    if(!done){ toast('未执行：目标不能是用例所在的文件','warning'); return false; }
    // 目标文件里可能已有相同编号：冲突的置 0，交由 ensureCaseNos 统一分配下一个号
    const seen=new Set();
    tf.cases.forEach(c=>{ const n=parseInt(c.no,10)||0; if(!n||seen.has(n)) c.no=0; else seen.add(n); });
    ensureCaseNos(tf.cases);
    touched.forEach(({f})=>ensureCaseNos(f.cases));
    domainDispatch({type:'SET_STATE',state:next});
    if(useServer){
      touched.forEach(({f,prid,pid,vid,fid})=>persistFile(f,prid,pid,vid,fid));
      persistFile(tf,target.prid,target.pid||null,target.vid||null,target.fid);
    }
    uiDispatch({type:'CLEAR_CASES'});
    toast((mode==='copy'?'已复制 ':'已移动 ')+done+' 条'+(skipped?'，'+skipped+' 条在目标文件中已跳过':''),'success');
    return true;
  },[domain,ui.selectedCases,useServer,domainDispatch,uiDispatch,persistFile,toast]);

  /* ---------- 全局搜索 ---------- */
  const openGlobalSearch=useCallback(()=>openDialog({kind:'globalSearch',title:'全局搜索'}),[openDialog]);
  // 从搜索结果落地：清筛选 → 选中目标文件并展开祖先 → 以关键词填充搜索框（表格内可见匹配行）
  const jumpToSearchResult=useCallback((loc,q)=>{
    uiDispatch({type:'RESET_FILTERS'});
    jumpProject(loc.prid,{fid:loc.fid,pid:loc.pid,vid:loc.vid,q:q||''});
    closeDialog();
  },[jumpProject,uiDispatch,closeDialog]);

  /* ---------- 新增（文件夹 / 用例） ---------- */
  // 在指定用例文件新增用例；文件不存在时先按名称建一个，再打开用例表单
  const newCaseAt=useCallback((loc)=>{
    let fid=loc.fid||null;
    if(!fid){
      fid=addFile(loc.prid,loc.pid||null,loc.vid||null,String(loc.fileName||'').trim()||'用例');
      if(!fid){ toast('用例文件创建失败','danger'); return; }
    }
    // 同步切到目标文件，保存后可直接在表格里看到新增的用例
    selectNode({type:'file',prid:loc.prid,pid:loc.pid||null,vid:loc.vid||null,fid});
    openCaseForm({prid:loc.prid,pid:loc.pid||null,vid:loc.vid||null,fid});
  },[addFile,openCaseForm,selectNode,toast]);

  // 顶栏「＋ 新增」：已选中具体用例文件时直接进入用例表单，否则打开「新建文件夹 / 新增用例」选择弹窗
  const openNewItem=useCallback(()=>{
    const sel=ui.currentSel||{type:'all'};
    if(sel.type==='file'&&sel.fid&&findFile(domain,sel.prid,sel.pid||null,sel.vid||null,sel.fid)){
      newCaseAt({prid:sel.prid,pid:sel.pid||null,vid:sel.vid||null,fid:sel.fid});
      return;
    }
    openDialog({kind:'newItem',title:'新增'});
  },[ui.currentSel,domain,newCaseAt,openDialog]);

  // 稳定引用：memo 化的 Sidebar / CaseTable 依赖 actions 引用不变才能跳过重渲。
  // 这里用一个只创建一次的容器，每次渲染把新函数原地写入（调用点永远拿到最新实现），
  // 引用地址始终不变。注意：不要在别处对 actions 取快照并长期持有。
  const api=useRef(null);
  if(!api.current) api.current={};
  Object.assign(api.current,{
    domain,ui,toast,closeToast,startProgress,updateProgress,finishProgress,openDialog,replaceDialog,patchDialog,closeDialog,closeAllDialogs,confirm,prompt,
    selectNode,setFilter,setPageSelection,toggleCollapse,afterMutate,writeFileToPath,
    editCurrent,deleteCurrent,canEditCurrent,
    addProject,addPlatform,addVersion,addFolder,addFile,renameNode,deleteNode,
    onDragStart,onDragOver,onDrop,onDragEnd,
    saveCase,openCaseForm,deleteCase,deleteCaseNow,batchSetStatus,batchDelete,editFile,editCase,
    openExecution,saveExec,execAssetRel,uploadExecImage,
    readCSVs,importCSVs,importFolder,importFolderInto,importDirsAsFolders,importFiles,importByRelPaths,applyImportPayload,showImportResult,createImportDir,
    openImport,openImportWith,
    doExportView,openExport,doExportProjects,doBackup,doRestore,persistOrder,reload,jumpProject,
    openNewItem,newCaseAt,
    toggleSort,
    openTrash,restoreTrashEntry,removeTrashEntry,clearTrash,
    openMoveCases,doMoveCases,
    openGlobalSearch,jumpToSearchResult,
    persistFile,
  });
  return api.current;
}
