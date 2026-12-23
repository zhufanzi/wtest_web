import React from 'react';
import {
  Alert, Button, Chip, Input, Select, ListBox, ListBoxItem,
} from '@heroui/react';
import { AppProvider, useApp, useToast, useImportProgress } from './app/AppProvider.jsx';
import { AuthProvider, useAuth } from './app/AuthProvider.jsx';
import { useActions } from './hooks/useActions.js';
import { selectView, selName } from './app/selectors.js';
import { STATUS_OPTS } from './lib/constants.js';
import { collectCases } from './lib/model.js';
import { padNo, readTextSmart } from './lib/csv.js';
import Sidebar from './components/layout/Sidebar.jsx';
import FilterBar from './components/layout/FilterBar.jsx';
import CaseTable from './components/table/CaseTable.jsx';
import StatsPage from './components/statistics/StatsPage.jsx';
import DialogHost from './components/dialogs/DialogHost.jsx';
import LoginPage from './components/auth/LoginPage.jsx';
import { filesFromDrop } from './lib/dropFiles.js';
import { IconImport, IconExport, IconSearch, IconSparkle } from './components/common/Icons.jsx';
import { PriorityBadge, StatusBadge } from './components/common/Badges.jsx';

function dragHasFiles(e){
  const dt=e.dataTransfer; if(!dt)return false;
  const types=dt.types?Array.from(dt.types):[];
  if(types.indexOf('Files')>=0)return true;
  const items=dt.items?Array.from(dt.items):[];
  return items.some(it=>it.kind==='file');
}

function ToastView({actions}){
  const toast=useToast();
  React.useEffect(()=>{
    if(!toast)return;
    const t=setTimeout(()=>actions.closeToast(),2600);
    return ()=>clearTimeout(t);
  },[toast,actions]);
  if(!toast)return null;
  const status={info:'accent',success:'success',warning:'warning',danger:'danger'}[toast.variant]||'default';
  return <div className="toast-wrap">
    <Alert status={status}>
      <Alert.Indicator/>
      <Alert.Content><Alert.Title>{toast.message}</Alert.Title></Alert.Content>
    </Alert>
  </div>;
}

/* ---------- 导入进度遮罩：全屏阻塞直到 finishProgress ---------- */
function ImportProgressView(){
  const prog=useImportProgress();
  if(!prog)return null;
  const pct=Math.max(0,Math.min(100,prog.percent||0));
  return <div className="ip-overlay">
    <div className="ip-card" role="status" aria-live="polite">
      <div className="ip-spinner" aria-hidden="true">
        <svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray="80 180"/></svg>
      </div>
      <div className="ip-title">正在导入，请稍后<span className="ip-dots"><span>.</span><span>.</span><span>.</span></span></div>
      <div className="ip-sub" role="status">{prog.message||'处理中…'}</div>
      <div className="ip-bar"><div className="ip-bar-fill" style={{width:pct+'%'}}/></div>
      <div className="ip-pct">{pct}%</div>
    </div>
  </div>;
}

function AppInner(){
  const {domain,ui,uiDispatch,ready,useServer}=useApp();
  const { user, isAuthenticated, logout } = useAuth();
  const actions=useActions();
  const actionsRef=React.useRef(actions); actionsRef.current=actions;
  const [dragOver,setDragOver]=React.useState(false);
  const [userMenuOpen,setUserMenuOpen]=React.useState(false);
  const userAreaRef=React.useRef(null);
  const [batchStatus,setBatchStatus]=React.useState('通过');
  // 原地全局搜索状态
  const [gopen,setGopen]=React.useState(false);
  const [gclosing,setGclosing]=React.useState(false);
  const [gq,setGq]=React.useState('');
  const gInputRef=React.useRef(null);
  const gBoxRef=React.useRef(null);

  // 全局搜索结果（原地展开时复用）
  const MAX_G=100;
  const gresults=React.useMemo(()=>{
    const kw=gq.trim().toLowerCase();
    if(!kw) return [];
    const rows=collectCases(domain,{type:'all'});
    const out=[];
    for(const x of rows){
      const c=x.c;
      const hay=(c.name+' '+c.steps+' '+c.expected+' '+c.module+' '+c.scenario+' '+(c.req||'')+' '+(c.no||'')).toLowerCase();
      if(hay.includes(kw)){ out.push(x); if(out.length>=MAX_G) break; }
    }
    return out;
  },[domain,gq]);

  const openSearch=React.useCallback(()=>{ setGclosing(false); setGopen(true); setTimeout(()=>gInputRef.current&&gInputRef.current.focus(),180); },[]);
  const closeSearch=React.useCallback(()=>{ setGclosing(true); },[]);
  // 保留输入框直到退场动画完成；重新打开或卸载时取消待关闭计时。
  React.useEffect(()=>{
    if(!gclosing)return;
    const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer=setTimeout(()=>{ setGopen(false); setGclosing(false); setGq(''); },reducedMotion?0:220);
    return ()=>clearTimeout(timer);
  },[gclosing]);

  // 用户菜单点击外部或按 ESC 关闭
  React.useEffect(()=>{
    if(!userMenuOpen)return;
    const onPointerDown=e=>{
      if(userAreaRef.current&&!userAreaRef.current.contains(e.target)) setUserMenuOpen(false);
    };
    const onKeyDown=e=>{ if(e.key==='Escape') setUserMenuOpen(false); };
    window.addEventListener('mousedown',onPointerDown);
    window.addEventListener('keydown',onKeyDown);
    return ()=>{
      window.removeEventListener('mousedown',onPointerDown);
      window.removeEventListener('keydown',onKeyDown);
    };
  },[userMenuOpen]);

  // Ctrl/Cmd+K 原地展开搜索；ESC 关闭；点击外部关闭
  React.useEffect(()=>{
    const onKey=e=>{
      if((e.ctrlKey||e.metaKey)&&(e.key==='k'||e.key==='K')){ e.preventDefault(); openSearch(); }
      else if(e.key==='Escape'&&gopen){ e.preventDefault(); closeSearch(); }
    };
    const onClick=e=>{
      if(!gopen)return;
      if(gBoxRef.current&&!gBoxRef.current.contains(e.target)) closeSearch();
    };
    window.addEventListener('keydown',onKey);
    window.addEventListener('mousedown',onClick);
    return ()=>{
      window.removeEventListener('keydown',onKey);
      window.removeEventListener('mousedown',onClick);
    };
  },[gopen,openSearch,closeSearch]);
  const view=React.useMemo(
    ()=>ui.currentSel.type==='all'?[]:selectView(domain,ui),
    // 只依赖真正影响结果集的字段：翻页、勾选、开关弹窗等不应重建全量视图
    [domain,ui.currentSel,ui.search,ui.priFilter,ui.stFilter,ui.sort]);

  React.useEffect(()=>{
    // 弹窗内自带拖拽处理：此时不显示全屏「松开即可导入」遮罩，避免关窗后残留
    const inDialog=()=>document.body.dataset.dialogOpen==='1';
    const over=e=>{ if(inDialog())return; if(!dragHasFiles(e))return; e.preventDefault(); setDragOver(true); };
    const leave=e=>{ if(!e.relatedTarget)setDragOver(false); };
    const drop=async e=>{
      if(inDialog()){ setDragOver(false); return; }
      if(!dragHasFiles(e))return;
      e.preventDefault(); setDragOver(false);
      const filesArr=Array.from(e.dataTransfer.files||[]);
      const jsonFiles=filesArr.filter(f=>/\.json$/i.test(f.name));
      const csvFiles=filesArr.filter(f=>/\.csv$/i.test(f.name));
      const items=e.dataTransfer&&e.dataTransfer.items?Array.from(e.dataTransfer.items):[];
      const hasFolder=items.some(it=>it.webkitGetAsEntry&&it.webkitGetAsEntry()&&it.webkitGetAsEntry().isDirectory);

      // 1) 有 JSON 备份文件 → 恢复（支持同时混 CSV/文件夹，JSON 先处理）
      if(jsonFiles.length){
        const jf=jsonFiles[0];   // 多 JSON 时取第一个，避免歧义
        readTextSmart(jf,text=>{
          if(!text){ actionsRef.current.toast('读取备份文件失败','danger'); return; }
          const run=()=>{ actionsRef.current.doRestore(text); };
          actionsRef.current.confirm('恢复备份','将用「'+jf.name+'」的内容覆盖当前全部项目与用例，此操作不可撤销。确定继续？',run);
        });
        // 若同时还有 CSV 或文件夹，也一并处理
        if(hasFolder){
          try{
            const {files,dirs}=await filesFromDrop(e.dataTransfer);
            // 去掉已经处理过的 JSON
            const nonJson=files.filter(f=>!/\.json$/i.test(f.name));
            if(nonJson.length||dirs.length) actionsRef.current.openImportWith({files:nonJson,dirs});
          }catch(err){ actionsRef.current.toast('读取拖入文件夹失败：'+(err&&err.message||err),'danger'); }
        }else if(csvFiles.length){
          actionsRef.current.importCSVs(csvFiles);
        }
        return;
      }

      // 2) 有文件夹 → 走递归读取
      if(hasFolder){
        try{
          const {files,dirs}=await filesFromDrop(e.dataTransfer);
          actionsRef.current.openImportWith({files,dirs});
        }catch(err){ actionsRef.current.toast('读取拖入文件夹失败：'+(err&&err.message||err),'danger'); }
      }else{
        actionsRef.current.importCSVs(e.dataTransfer.files);
      }
    };
    // 弹窗内拖放完成/弹窗卸载时，统一清掉可能已显示的遮罩
    const dragOff=()=>setDragOver(false);
    window.addEventListener('dragover',over);
    window.addEventListener('dragleave',leave);
    window.addEventListener('drop',drop);
    window.addEventListener('tc:drag-off',dragOff);
    return ()=>{
      window.removeEventListener('dragover',over);
      window.removeEventListener('dragleave',leave);
      window.removeEventListener('drop',drop);
      window.removeEventListener('tc:drag-off',dragOff);
    };
  },[]);

  if(!ready) return <div style={{height:'100%',display:'flex',alignItems:'center',justifyContent:'center',color:'#86868b'}}>正在加载…</div>;

  // 未登录显示登录页
  if(!isAuthenticated) return <LoginPage/>;

  const sel=ui.currentSel;
  const showTable=sel.type!=='all';
  const totalPages=Math.max(1,Math.ceil(view.length/ui.pageSize));
  const page=Math.min(Math.max(1,ui.page),totalPages);
  let executed=0;
  for(const r of view){ if(r.c.status&&r.c.status!=='未执行') executed++; }
  // 页头标题：表格视图显示当前节点名，首页显示「数据总览」
  const crumbTitle=showTable?selName(domain,sel):'数据总览';

  return <div className="app-shell">
    <div className="app-body">
      <Sidebar actions={actions}/>
      <main className="main">
        <header className="page-head">
          <div className="ph-title-wrap">
            <h1 className="ph-title">{crumbTitle}</h1>
          </div>
          <div className="ph-acts">
            {showTable&&<Chip size="sm" variant="soft">{view.length} 条 · 已执行 {executed}</Chip>}
            {/* 原地展开搜索：按钮 → 输入框 → 下拉结果 */}
            <div className={'ph-gsearch'+(gopen?' open':'')+(gclosing?' closing':'')} ref={gBoxRef}>
              {!gopen
                ? <Button size="sm" variant="primary" onPress={openSearch} title="全局搜索（Ctrl+K）"><IconSearch size={18}/> 搜索</Button>
                : <>
                    <div className="ph-gsearch-input">
                      <IconSearch size={18}/>
                      <input ref={gInputRef} size="sm" autoFocus
                        placeholder="请输入想要搜索的内容"
                        value={gq} onChange={e=>setGq(e.target.value)}
                        onKeyDown={e=>{ if(e.key==='Enter'&&gresults.length){ actionsRef.current.jumpToSearchResult({prid:gresults[0].prid,pid:gresults[0].pid,vid:gresults[0].vid,fid:gresults[0].fid},gq.trim()); closeSearch(); }}}/>
                      <button type="button" className="ph-gsearch-close" onClick={()=>{ setGq(''); gInputRef.current&&gInputRef.current.focus(); }} title="清空搜索内容" aria-label="清空搜索内容">✕</button>
                    </div>
                    {gq.trim()&&<div className="ph-gsearch-results">
                      {!gresults.length&&<div className="ph-gsearch-empty">没有匹配的用例</div>}
                      {gresults.map(x=>{
                        const c=x.c;
                        return <div key={x.prid+'|'+(x.pid||'')+'|'+(x.vid||'')+'|'+x.fid+'|'+c.id}
                          className="ph-gsearch-item" onClick={()=>{ actionsRef.current.jumpToSearchResult({prid:x.prid,pid:x.pid,vid:x.vid,fid:x.fid},gq.trim()); closeSearch(); }}>
                          <span className="gsearch-no">{padNo(c.no)}</span>
                          <PriorityBadge priority={c.priority}/>
                          <StatusBadge status={c.status}/>
                          <span className="gsearch-name">{c.name}</span>
                          {c.module&&<Chip size="sm" variant="soft">{c.module}</Chip>}
                          {c.scenario&&<Chip size="sm" variant="soft" color="accent">{c.scenario}</Chip>}
                        </div>;
                      })}
                    </div>}
                  </>}
            </div>
            <Button size="sm" variant="secondary" onPress={()=>actions.openDialog({kind:'ai',target:ui.currentSel})} title="用 AI 从需求文档生成测试用例"><IconSparkle size={14}/> AI 生成</Button>
            <Button size="sm" variant="primary" onPress={actions.openImport}><IconImport size={14}/> 导入</Button>
            <Button size="sm" variant="tertiary" onPress={actions.openExport}><IconExport size={14}/> 导出</Button>
            <div className="ph-user-area" ref={userAreaRef}>
              <button type="button" className="ph-user-trigger" aria-haspopup="menu" aria-expanded={userMenuOpen}
                onClick={()=>setUserMenuOpen(open=>!open)}>
                <span className="ph-user-avatar" aria-hidden="true">{user?.avatar ? <img src={user.avatar} alt=""/> : (user?.display_name||user?.username||'?').slice(0,1).toUpperCase()}</span>
                <span className="ph-user-name">{user?.display_name||user?.username}</span>
                <span className="ph-user-chevron" aria-hidden="true">▾</span>
              </button>
              {userMenuOpen&&<div className="ph-user-menu" role="menu">
                <div className="ph-user-menu-name">{user?.display_name||user?.username}</div>
                <button type="button" role="menuitem" className="ph-user-menu-item" onClick={()=>{setUserMenuOpen(false);actions.openDialog({kind:'profile'});}}>个人信息</button>
                <button type="button" role="menuitem" className="ph-user-menu-item" onClick={()=>{setUserMenuOpen(false);actions.openDialog({kind:'apiKey'});}}>我的 API</button>
                <button type="button" role="menuitem" className="ph-user-menu-item" onClick={()=>{setUserMenuOpen(false);actions.openDialog({kind:'password'});}}>修改密码</button>
                <div className="ph-user-menu-divider"/>
                <button type="button" role="menuitem" className="ph-user-logout" onClick={()=>{
                  setUserMenuOpen(false);
                  actions.confirm('退出登录','确定要退出当前账号吗？',logout);
                }}>退出登录</button>
              </div>}
            </div>
          </div>
        </header>

        {/* 表格视图拆成两个独立模块卡片：筛选栏一张、表格主体一张（各自滚动/独立圆角） */}
        {showTable?<div className="table-modules">
          <section className="page-card card-filters">
            <FilterBar actions={actions} useServer={useServer}/>
          </section>
          <section className="page-card card-table">
            <div className="table-wrap">
              <CaseTable view={view} actions={actions} ui={ui}/>
            </div>
            {ui.selectedCases.size>0&&<div className="batch-bar">
              <Chip color="accent" variant="soft" size="sm">已选 {ui.selectedCases.size} 条</Chip>
              <Select aria-label="批量状态" selectedKey={batchStatus} onSelectionChange={k=>setBatchStatus(String(k))} style={{width:130}}>
                <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
                <Select.Popover><ListBox>{STATUS_OPTS.map(s=><ListBoxItem key={s} id={s}>{s}</ListBoxItem>)}</ListBox></Select.Popover>
              </Select>
              <Button size="sm" variant="primary" onPress={()=>actions.batchSetStatus(batchStatus)}>应用状态</Button>
              <Button size="sm" variant="secondary" onPress={()=>actions.openMoveCases('move')}>移动到…</Button>
              <Button size="sm" variant="secondary" onPress={()=>actions.openMoveCases('copy')}>复制到…</Button>
              <Button size="sm" variant="danger-soft" onPress={actions.batchDelete}>删除所选</Button>
              <Button size="sm" variant="ghost" onPress={()=>uiDispatch({type:'CLEAR_CASES'})}>清空选择</Button>
            </div>}
            <div className="pager">
              <Button size="sm" variant="ghost" isDisabled={page<=1} onPress={()=>uiDispatch({type:'SET_PAGE',page:page-1})}>‹ 上一页</Button>
              <span style={{fontSize:12,color:'#6b7280'}}>第 {page} / {totalPages} 页 · 共 {view.length} 条</span>
              <Button size="sm" variant="ghost" isDisabled={page>=totalPages} onPress={()=>uiDispatch({type:'SET_PAGE',page:page+1})}>下一页 ›</Button>
              <Select aria-label="每页条数" selectedKey={String(ui.pageSize)} onSelectionChange={k=>uiDispatch({type:'SET_PAGESIZE',value:Number(k)})} style={{width:110}}>
                <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
                <Select.Popover><ListBox>{[20,50,100,200].map(n=><ListBoxItem key={n} id={String(n)}>{n} 条/页</ListBoxItem>)}</ListBox></Select.Popover>
              </Select>
            </div>
          </section>
        </div>:<section className="page-card"><StatsPage actions={actions}/></section>}
      </main>
    </div>

    {dragOver&&<div className="drop-mask" onDragLeave={()=>setDragOver(false)}>
      <div className="drop-card">📥 松开鼠标即可导入文件 / 文件夹</div>
    </div>}
    <ToastView actions={actions}/>
    <DialogHost actions={actions}/>
    <ImportProgressView/>
  </div>;
}

export default function App(){
  return <AuthProvider><AppProvider><AppInner/></AppProvider></AuthProvider>;
}
