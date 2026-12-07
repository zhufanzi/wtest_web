import React from 'react';
import {
  Alert, Button, Chip, Select, ListBox, ListBoxItem,
} from '@heroui/react';
import { AppProvider, useApp, useToast, sidebarStore } from './app/AppProvider.jsx';
import { AuthProvider, useAuth } from './app/AuthProvider.jsx';
import { useActions } from './hooks/useActions.js';
import { selectView, selName } from './app/selectors.js';
import { STATUS_OPTS } from './lib/constants.js';
import Sidebar from './components/layout/Sidebar.jsx';
import FilterBar from './components/layout/FilterBar.jsx';
import CaseTable from './components/table/CaseTable.jsx';
import StatsPage from './components/statistics/StatsPage.jsx';
import DialogHost from './components/dialogs/DialogHost.jsx';
import LoginPage from './components/auth/LoginPage.jsx';
import { filesFromDrop } from './lib/dropFiles.js';
import { IconImport, IconExport, IconSearch } from './components/common/Icons.jsx';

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

function AppInner(){
  const {domain,ui,uiDispatch,ready,useServer}=useApp();
  const { user, isAuthenticated, logout } = useAuth();
  const actions=useActions();
  const actionsRef=React.useRef(actions); actionsRef.current=actions;
  const [dragOver,setDragOver]=React.useState(false);
  const [batchStatus,setBatchStatus]=React.useState('通过');
  // 首页总览不消费 view，跳过全量过滤（8335 条 × 每次筛选变化）；低配机器首屏能省下一个长任务。
  const view=React.useMemo(
    ()=>ui.currentSel.type==='all'?[]:selectView(domain,ui),
    // 只依赖真正影响结果集的字段：翻页、勾选、开关弹窗等不应重建全量视图
    [domain,ui.currentSel,ui.search,ui.priFilter,ui.stFilter,ui.sort]);

  // Ctrl/Cmd+K 打开全局搜索
  React.useEffect(()=>{
    const onKey=e=>{
      if((e.ctrlKey||e.metaKey)&&(e.key==='k'||e.key==='K')){ e.preventDefault(); actionsRef.current.openGlobalSearch(); }
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[]);

  React.useEffect(()=>{
    // 弹窗内自带拖拽处理：此时不显示全屏「松开即可导入」遮罩，避免关窗后残留
    const inDialog=()=>document.body.dataset.dialogOpen==='1';
    const over=e=>{ if(inDialog())return; if(!dragHasFiles(e))return; e.preventDefault(); setDragOver(true); };
    const leave=e=>{ if(!e.relatedTarget)setDragOver(false); };
    const drop=async e=>{
      if(inDialog()){ setDragOver(false); return; }
      if(!dragHasFiles(e))return;
      e.preventDefault(); setDragOver(false);
      const items=e.dataTransfer&&e.dataTransfer.items?Array.from(e.dataTransfer.items):[];
      const hasFolder=items.some(it=>it.webkitGetAsEntry&&it.webkitGetAsEntry()&&it.webkitGetAsEntry().isDirectory);
      if(hasFolder){
        // 文件夹必须走 entries 递归读取：dataTransfer.files 对目录来说是空的，
        // 直接拿会得到空列表，误报「未找到 CSV 文件」（空文件夹也会被拒）。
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
          <button type="button" className="ph-burger" aria-label="收起或展开侧栏" title="收起 / 展开侧栏"
            onClick={()=>sidebarStore.toggle()}>
            <span/><span/><span/>
          </button>
          <div className="ph-title-wrap">
            <h1 className="ph-title">{crumbTitle}</h1>
          </div>
          <div className="ph-acts">
            {showTable&&<Chip size="sm" variant="soft">{view.length} 条 · 已执行 {executed}</Chip>}
            {!useServer&&<Chip size="sm" color="warning" variant="soft">本地模式</Chip>}
            <Button size="sm" variant="primary" onPress={actions.openGlobalSearch} title="全局搜索（Ctrl+K）"><IconSearch size={14}/> 搜索</Button>
            <Button size="sm" variant="primary" onPress={actions.openImport}><IconImport size={14}/> 导入</Button>
            <Button size="sm" variant="tertiary" onPress={actions.openExport}><IconExport size={14}/> 导出</Button>
            <div className="ph-user-area">
              <Chip size="sm" variant="soft" color="primary" className="ph-user-chip">👤 {user?.username}</Chip>
              <Button size="sm" variant="ghost" onPress={logout}>退出</Button>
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
  </div>;
}

export default function App(){
  return <AuthProvider><AppProvider><AppInner/></AppProvider></AuthProvider>;
}
