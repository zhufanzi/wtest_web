import React from 'react';
import ReactDOM from 'react-dom';
import { Button } from '@heroui/react';
import { useApp, useCollapseKey, useSidebarState, sidebarStore } from '../../app/AppProvider.jsx';
import logoUrl from '../../assets/logo-sidebar.png';
import { IconEdit, IconDelete, IconPlus, IconProject, IconFolder, IconDoc, IconHome } from '../common/Icons.jsx';
import LiquidCreateButton from './LiquidCreateButton.jsx';
import ThemeToggle from './ThemeToggle.jsx';

/* ---------- 拖拽落点高亮 store ----------
 * 高亮必须由「行自己订阅」：所有行都在 React.memo 分组里，若像原来那样放在 Sidebar 的
 * setState 上，dragover 只重渲 Sidebar 自身 → 分组 props 全部不变 → memo 全部命中 →
 * 行不重渲 → drop-* 类永远画不出来（实测：状态里已是 {key,mode}，行 DOM 仍无类）。
 * 行按自己的 nodeKey 订阅后，每次 dragover 只重渲「旧高亮行 + 新高亮行」两行，
 * 与 collapseStore（折叠目录只重渲该子树）是同一套路。 */
const dragHintStore=(()=>{
  let cur=null; const subs=new Set();
  return {
    get:()=>cur,
    set(next){
      const n=next&&next.key?next:null;
      if((!cur&&!n)||(cur&&n&&cur.key===n.key&&cur.mode===n.mode)) return;  // 同 key 同 mode 不通知
      cur=n; subs.forEach(fn=>fn());
    },
    subscribe(fn){ subs.add(fn); return ()=>{subs.delete(fn);}; },
  };
})();
// 行级订阅：命中当前高亮返回 mode，否则 null（字符串/null 快照，React 可安全比对）
function useRowHint(key){
  return React.useSyncExternalStore(dragHintStore.subscribe,
    ()=>{ const h=dragHintStore.get(); return h&&h.key===key?h.mode:null; },
    ()=>null);
}
// 上报入口：模块级稳定引用，行内 dragover / dragleave / drop 直接调用
const reportHint=(key,mode)=>dragHintStore.set(mode?{key,mode}:null);

// 行内操作按钮。侧栏里这类按钮有两百多个，原来每个都用 HeroUI Tooltip 包一层，
// 会有 Provider/Trigger/Content 三层 fiber；展开目录时集中挂载，是折叠掉帧的主要来源之一。
// 这里改用原生 title：零 JS 开销、无 fiber，浏览器原生气泡（有固定延迟，对图标按钮完全够用）。
// 注意 HeroUI Button 不透传 title 到 DOM，所以包一层 span 承载（span 不产生额外 fiber 成本）。
// 名称列的完整名称另由 NameLabel 自绘气泡负责（那里需要多行/定宽，原生 title 不够）。
function TipButton({label,children,onPress}){
  // 用原生 button 复用 HeroUI 的类名（最终 DOM 一致），省掉每个按钮约 8~10 个 fiber。
  // 侧栏展开时集中挂载 30+ 个图标按钮，4x CPU 降速下原实现实测 933ms，改用原生后显著降低。
  return <span className="tip-wrap" title={label}>
    <button type="button" className="button button--icon-only button--sm button--ghost hb-icon"
      aria-label={label} onClick={onPress}>{children}</button>
  </span>;
}

// 名称超出列宽被省略时，hover 用气泡显示全名
// 说明：HeroUI Tooltip 通过 FocusableProvider 注入 hover 事件，裸 span 不消费该 context，
// 所以这里自绘气泡（portal 到 body，避免被侧栏 overflow 裁掉）。
function NameLabel({text}){
  const ref=React.useRef(null);
  const [pos,setPos]=React.useState(null);

  const show=()=>{
    const el=ref.current;
    if(!el) return;
    if(el.scrollWidth<=el.clientWidth+1){ setPos(null); return; }   // 没被省略就不弹
    const r=el.getBoundingClientRect();
    // 水平方向夹到视口内（气泡最大 420px，半宽 210），顶部空间不足时翻到下方
    const x=Math.max(215,Math.min(r.left+r.width/2,window.innerWidth-215));
    setPos({x, y:r.top, below:r.top<72});
  };
  const hide=()=>setPos(null);

  React.useEffect(()=>{
    if(!pos) return;
    const onScroll=()=>setPos(null);
    window.addEventListener('scroll',onScroll,true);
    return ()=>window.removeEventListener('scroll',onScroll,true);
  },[pos]);

  return <span ref={ref} className="sb-label" onMouseEnter={show} onMouseLeave={hide}>{text}</span>;
}

/* ---------- 行组件 ---------- */

// 拖拽落点高亮的 key（与折叠 key 同构，便于复用一个 dragHint 状态）
const nodeKey=n=>n?(n.type==='project'?'pr:'+n.prid:n.type==='platform'?'p:'+n.pid:n.type==='version'?'v:'+n.vid:'f:'+n.id):null;

// dragleave 在指针进入行内子元素（图标/文字）时也会触发，会把高亮闪掉。
// 只有真正离开这一行（relatedTarget 不在 currentTarget 内）才清高亮。
const leaveRow=(e,onHint,key)=>{
  const to=e.relatedTarget;
  if(to&&e.currentTarget&&e.currentTarget.contains(to)) return;
  onHint(key,null);
};

// 落点反馈的 class：into=整行描边（移入），order=插入线（排序，指针在上半区画顶部、下半区画底部）
const hintClass=h=>!h?'':h==='into'?' drop-into':h==='order-after'?' drop-order drop-after':' drop-order';
// 排序落点细分：指针在目标行下半区时，插入位置在其下方
const sideOf=(e,mode)=>{
  if(mode!=='order') return mode;
  const r=e.currentTarget&&e.currentTarget.getBoundingClientRect?e.currentTarget.getBoundingClientRect():null;
  return r&&e.clientY>r.top+r.height/2?'order-after':'order';
};

// 文件行（叶子）：点击选中，激活态为蓝色胶囊
// 用 memo 包一层：折叠某个目录时，其余 78 个文件行不必重建（含各自 2 个操作按钮）。
const FileRow = React.memo(function FileRow({f,prid,pid,vid,active,actions}){
  const node={type:'file',prid,pid:pid||null,vid:vid||null,id:f.id};
  const hint=useRowHint(nodeKey(node));   // 行自己订阅高亮：memo 分组不会因高亮变化而重渲
  return <div
    className={'sb-item sb-file sb-kind-file'+(active?' active':'')+hintClass(hint)}
    data-node-key={nodeKey(node)}
    draggable
    onDragStart={e=>actions.onDragStart(e,node)}
    onDragOver={e=>reportHint(nodeKey(node),sideOf(e,actions.onDragOver(e,node)))}
    onDragLeave={e=>leaveRow(e,reportHint,nodeKey(node))}
    onDrop={e=>{ reportHint(nodeKey(node),null); actions.onDrop(e,node); }}
    onDragEnd={actions.onDragEnd}
    onClick={()=>actions.selectNode({type:'file',prid,pid:pid||null,vid:vid||null,fid:f.id})}
  >
    <span className="sb-ico"><IconDoc size={17}/></span>
    <NameLabel text={f.name}/>
    {/* 文件的编辑 / 删除已移至右侧筛选行的「列设置」左侧，此处不再显示行内按钮 */}
  </div>;
});


// 分组头（项目 / 目录 / 子目录）：单击即选中并开/关折叠（统一为单击；箭头只切换折叠不选中）
function SecRow({icon,label,open,active,draggable,node,actions,children,indent,onClick,onToggle,onDwell,kind}){
  const hint=useRowHint(draggable&&node?nodeKey(node):null);   // 行自己订阅高亮（见 dragHintStore 注释）
  return <div
    className={'sb-sec-h'+(kind?' '+kind:'')+(active?' active':'')+hintClass(hint)}
    data-node-key={draggable?nodeKey(node):undefined}
    style={indent?{marginLeft:indent}:undefined}
    draggable={!!draggable}
    onDragStart={draggable?e=>actions.onDragStart(e,node):undefined}
    onDragOver={draggable?e=>{ const m=sideOf(e,actions.onDragOver(e,node)); reportHint(nodeKey(node),m); if(onDwell)onDwell(nodeKey(node),m,open); }:undefined}
    onDragLeave={draggable?e=>{ leaveRow(e,reportHint,nodeKey(node)); if(onDwell&&!e.relatedTarget?.closest?.('.sb-sec-h')) onDwell(nodeKey(node),null,open); }:undefined}
    onDrop={draggable?e=>{ reportHint(nodeKey(node),null); actions.onDrop(e,node); }:undefined}
    onDragEnd={draggable?actions.onDragEnd:undefined}
    onClick={onClick}
    title={label}
  >
    <span className={'sb-twist'+(open?' open':'')} onClick={e=>{e.stopPropagation();onToggle();}}>›</span>
    <span className="sb-ico">{icon}</span>
    <NameLabel text={label}/>
    <span className="acts" onClick={e=>e.stopPropagation()}>{children}</span>
  </div>;
}


function Kids({open,top,children}){
  if(!open) return null;
  // 空分组不渲染容器：.sb-kids.l1 带浅底与描边，空内容会留下一个「空胶囊」框
  const items=React.Children.toArray(children).filter(Boolean);
  if(!items.length) return null;
  return <div className={'sb-kids'+(top?' l1':'')}>{items}</div>;
}

/* ---------- 折叠状态订阅 ----------
 * collapsed 单独放在 CollapseCtx（见 AppProvider）。节点组件自己订阅，
 * 于是「折叠一个目录」只重渲该节点及其子树，而不是整棵侧栏树。
 */
function useOpen(key){
  const collapsed=useCollapseKey(key);
  return !collapsed;
}

// 文件行构造（提到组件外，避免每次渲染重建闭包）
function fileRowOf(f,prid,pid,vid,sel,actions){
  const active=sel.type==='file'&&sel.prid===prid&&(sel.pid||null)===(pid||null)&&(sel.vid||null)===(vid||null)&&sel.fid===f.id;
  return <FileRow key={f.id} f={f} prid={prid} pid={pid} vid={vid} active={active} actions={actions}/>;
}

/* ---------- 分组节点（项目 / 平台 / 版本）----------
 * 关键性能设计：每个分组是独立 memo 组件，自己订阅 CollapseCtx 判断开合。
 * 于是「折叠一个目录」只重渲该节点与它的子树，其余分组（memo 命中）完全跳过。
 * 改造前：collapsed 在 ui 里 → 整棵侧栏树重渲，实测 4x 降速下展开
 * 「类乌齐项目」（84 个节点）产生 1359ms 长任务。
 */
const ProjectSec = React.memo(function ProjectSec({pr,actions,sel,onDwell}){
  const key='pr:'+pr.id;
  const open=useOpen(key);
  const active=sel.type==='project'&&sel.prid===pr.id;
  const node={type:'project',prid:pr.id,pid:null,vid:null,id:pr.id};
  return <div className="sb-sec">
    <SecRow icon={<IconProject size={17}/>} label={pr.name} open={open} active={active}
      kind="sb-kind-project"
      draggable node={node} actions={actions}
      onDwell={onDwell}
      onClick={()=>{actions.selectNode({type:'project',prid:pr.id}); actions.toggleCollapse(key);}}
      onToggle={()=>actions.toggleCollapse(key)}
    >
      <TipButton label="重命名" onPress={()=>actions.prompt('重命名','新名称',pr.name,name=>actions.renameNode('project',pr.id,null,null,null,name))}><IconEdit size={15}/></TipButton>
      <TipButton label="删除" onPress={()=>actions.confirm('删除','删除项目「'+pr.name+'」及其下所有内容？',()=>actions.deleteNode('project',pr.id))}><IconDelete size={15}/></TipButton>
    </SecRow>
    <Kids open={open} top>
      {(pr.files||[]).map(f=>fileRowOf(f,pr.id,null,null,sel,actions))}
      {pr.platforms.map(p=><PlatformSec key={p.id} p={p} pr={pr} depth={2} actions={actions} sel={sel} onDwell={onDwell}/>)}
    </Kids>
  </div>;
});

const PlatformSec = React.memo(function PlatformSec({p,pr,depth,actions,sel,onDwell}){
  const key='p:'+p.id;
  const open=useOpen(key);
  const active=sel.type==='platform'&&sel.prid===pr.id&&sel.pid===p.id;
  const node={type:'platform',prid:pr.id,pid:p.id,vid:null,id:p.id};
  return <div className="sb-sec">
    <SecRow icon={<IconFolder size={17}/>} label={p.name} open={open} active={active}
      kind="sb-kind-folder"
      draggable node={node} actions={actions} indent={depth}
      onDwell={onDwell}
      onClick={()=>{actions.selectNode({type:'platform',prid:pr.id,pid:p.id}); actions.toggleCollapse(key);}}
      onToggle={()=>actions.toggleCollapse(key)}
    >
      <TipButton label="重命名" onPress={()=>actions.prompt('重命名','新名称',p.name,name=>actions.renameNode('platform',pr.id,p.id,null,null,name))}><IconEdit size={15}/></TipButton>
      <TipButton label="删除" onPress={()=>actions.confirm('删除','删除「'+p.name+'」及其下所有内容？',()=>actions.deleteNode('platform',pr.id,p.id))}><IconDelete size={15}/></TipButton>
    </SecRow>
    <Kids open={open}>
      {(p.files||[]).map(f=>fileRowOf(f,pr.id,p.id,null,sel,actions))}
      {p.versions.map(v=><VersionSec key={v.id} v={v} p={p} pr={pr} depth={depth+6} actions={actions} sel={sel} onDwell={onDwell}/>)}
    </Kids>
  </div>;
});

const VersionSec = React.memo(function VersionSec({v,p,pr,depth,actions,sel,onDwell}){
  const vid=v.id;   // 首层子目录：vid 路径即自身 id
  const key='v:'+vid;
  const open=useOpen(key);
  const active=sel.type==='version'&&sel.prid===pr.id&&sel.pid===p.id&&sel.vid===vid;
  const node={type:'version',prid:pr.id,pid:p.id,vid,id:v.id};
  return <div className="sb-sec">
    <SecRow icon={<IconFolder size={17}/>} label={v.name} open={open} active={active}
      kind="sb-kind-folder"
      draggable node={node} actions={actions} indent={depth}
      onDwell={onDwell}
      onClick={()=>{actions.selectNode({type:'version',prid:pr.id,pid:p.id,vid}); actions.toggleCollapse(key);}}
      onToggle={()=>actions.toggleCollapse(key)}
    >
      <TipButton label="重命名" onPress={()=>actions.prompt('重命名','新名称',v.name,name=>actions.renameNode('version',pr.id,p.id,vid,null,name))}><IconEdit size={15}/></TipButton>
      <TipButton label="删除" onPress={()=>actions.confirm('删除','删除「'+v.name+'」及其下所有用例？',()=>actions.deleteNode('version',pr.id,p.id,vid,null))}><IconDelete size={15}/></TipButton>
    </SecRow>
    <Kids open={open}>
      {v.files.map(f=>fileRowOf(f,pr.id,p.id,vid,sel,actions))}
      {(v.folders||[]).map(ch=><FolderSec key={ch.id} folder={ch} vidPath={vid+'/'+ch.id} p={p} pr={pr} depth={depth+6} actions={actions} sel={sel} onDwell={onDwell}/>)}
    </Kids>
  </div>;
});

/* 深层子目录（version 以下任意层级）：结构与 VersionSec 相同，vid 存 id 路径 */
const FolderSec = React.memo(function FolderSec({folder,vidPath,p,pr,depth,actions,sel,onDwell}){
  const key='v:'+vidPath;
  const open=useOpen(key);
  const active=sel.type==='version'&&sel.prid===pr.id&&sel.pid===p.id&&sel.vid===vidPath;
  const node={type:'version',prid:pr.id,pid:p.id,vid:vidPath,id:folder.id};
  return <div className="sb-sec">
    <SecRow icon={<IconFolder size={17}/>} label={folder.name} open={open} active={active}
      kind="sb-kind-folder"
      draggable node={node} actions={actions} indent={depth}
      onDwell={onDwell}
      onClick={()=>{actions.selectNode({type:'version',prid:pr.id,pid:p.id,vid:vidPath}); actions.toggleCollapse(key);}}
      onToggle={()=>actions.toggleCollapse(key)}
    >
      <TipButton label="重命名" onPress={()=>actions.prompt('重命名','新名称',folder.name,name=>actions.renameNode('version',pr.id,p.id,vidPath,null,name))}><IconEdit size={15}/></TipButton>
      <TipButton label="删除" onPress={()=>actions.confirm('删除','删除「'+folder.name+'」及其下所有用例？',()=>actions.deleteNode('version',pr.id,p.id,vidPath,null))}><IconDelete size={15}/></TipButton>
    </SecRow>
    <Kids open={open}>
      {(folder.files||[]).map(f=>fileRowOf(f,pr.id,p.id,vidPath,sel,actions))}
      {(folder.folders||[]).map(ch=><FolderSec key={ch.id} folder={ch} vidPath={vidPath+'/'+ch.id} p={p} pr={pr} depth={depth+6} actions={actions} sel={sel} onDwell={onDwell}/>)}
    </Kids>
  </div>;
});

/* ---------- 侧栏 ---------- */

export default function Sidebar({actions}){
  const {domain,ui}=useApp();
  const atHome=ui.currentSel.type==='all';
  // 宽度/折叠走独立 store：折叠不再改 ui → App/FilterBar/StatsPage 不重渲（原每次切换全页重渲是掉帧主因之一）
  const {width,collapsed}=useSidebarState();
  // 液态新增按钮展开时，两个入口会探出侧栏卡片，需要临时放开侧栏裁剪
  const [liquidOpen,setLiquidOpen]=React.useState(false);
  const asideRef=React.useRef(null);
  const [resizing,setResizing]=React.useState(false);
  // 展开态整树常驻：折叠只切显示，不再卸载/重建 84+ 节点（原展开瞬间 140~308ms 长任务）。
  // 初始为折叠时先不挂载，空闲时预挂载，保证第一次展开也不产生挂载长任务。
  const [treeMounted,setTreeMounted]=React.useState(!collapsed);
  React.useEffect(()=>{
    if(!collapsed){ setTreeMounted(true); return; }
    if(treeMounted) return;
    const w=window;
    const id=w.requestIdleCallback
      ? w.requestIdleCallback(()=>setTreeMounted(true),{timeout:3000})
      : setTimeout(()=>setTreeMounted(true),1500);
    return ()=>{ w.cancelIdleCallback?w.cancelIdleCallback(id):clearTimeout(id); };
  },[collapsed,treeMounted]);
  // 宽度动画/拖宽期间关闭两块玻璃的 backdrop-filter：宽度每帧变化都会触发 blur(26px) 重算。
  // 玻璃背后是平滑渐变，去模糊视觉上无差异，只省渲染成本。
  React.useEffect(()=>{
    const b=document.body;
    b.classList.add('sb-anim');
    const t=setTimeout(()=>b.classList.remove('sb-anim'),260);
    return ()=>{ clearTimeout(t); b.classList.remove('sb-anim'); };
  },[collapsed]);

  // 从首页跳转（或任何选中变化）后，把侧栏对应节点滚动到可视区中央。
  // 用 rAF 等 DOM 更新完成（EXPAND_NODES 展开祖先目录后才存在目标行）；
  // block:'center' 让节点位于滚动容器中部，配合已有的 .active 蓝色胶囊形成明确聚焦。
  const selKey=nodeKey(ui.currentSel.type==='file'?{...ui.currentSel,id:ui.currentSel.fid}:ui.currentSel);
  React.useEffect(()=>{
    if(!selKey||collapsed||atHome) return;
    let raf2;
    const raf1=requestAnimationFrame(()=>{
      raf2=requestAnimationFrame(()=>{
        const box=asideRef.current?.querySelector('.sb-tree');
        const target=box?.querySelector(`[data-node-key="${selKey}"]`);
        if(!box||!target) return;
        const t=target.getBoundingClientRect(), b=box.getBoundingClientRect();
        // 已在中部附近就不动，避免用户手动点击时列表跳动
        const center=t.top+t.height/2, mid=b.top+b.height/2;
        if(Math.abs(center-mid)<Math.min(40,b.height*0.1)) return;
        box.scrollTo({top:box.scrollTop+(center-mid),behavior:'smooth'});
      });
    });
    return ()=>{ cancelAnimationFrame(raf1); if(raf2)cancelAnimationFrame(raf2); };
  },[selKey,collapsed,atHome]);

  /* 拖拽落点高亮已迁移到文件头的 dragHintStore：行按自己的 nodeKey 订阅（useRowHint）。
     这里只负责「拖拽结束（含拖到侧栏外松手）时清空」——此时 ui.dragNode 变 null。 */
  React.useEffect(()=>{
    if(!ui.dragNode) dragHintStore.set(null);
  },[ui.dragNode]);

  /* 悬停自动展开：只有在「移入」一个已收起的分组时才自动展开，方便继续往深层拖。
   * 排序（order / order-after）时不能触发，否则拖动文件夹排序会被意外展开打断。 */
  const dwellRef=React.useRef({key:null,timer:null});
  const onDwell=React.useCallback((key,mode,open)=>{
    const st=dwellRef.current;
    const should=!!mode&&mode==='into'&&!open;
    if(st.key===key&&st.timer&&should) return;      // 同一行已在计时，不重排
    if(st.timer){ clearTimeout(st.timer); st.timer=null; }
    st.key=key;
    if(!should) return;
    st.timer=setTimeout(()=>{ actions.toggleCollapse(key); st.timer=null; },600);
  },[actions]);
  React.useEffect(()=>{
    if(ui.dragNode) return;
    const st=dwellRef.current;
    if(st.timer){ clearTimeout(st.timer); st.timer=null; }
    st.key=null;
  },[ui.dragNode]);

  // 拖拽调宽：过程中只直接改侧栏 DOM 宽度（rAF 节流：同一帧多次 pointermove 只写一次），
  // 避免每个 pointermove 都触发整树重渲染与 localStorage 写入；松手时一次性提交。
  // 注意：.sidebar 平时带 width .18s 过渡（用于折叠动画），拖拽中必须关掉，否则边缘始终滞后于指针。
  // 掉帧优化（实测 A/B）：冷启动狠卡的根因是布局失效范围过大——`.sidebar.resizing` 上的
  // `contain: layout style` 把重排限制在侧栏子树内；配合 rAF 节流后冷拖 avg 11ms/p95 20ms
  // （优化前 avg 78ms/p95 432ms）。注意不要用 will-change 预热合成层：侧栏带 backdrop-filter
  // + blend 高光，提升为独立图层后每次变宽都要整层重光栅化，实测反而 10 倍慢。
  const onResizeDown=e=>{
    if(e.button!==0) return;
    e.preventDefault();
    const startX=e.clientX, startW=width;
    const el=asideRef.current;
    const handle=e.currentTarget;
    let lastW=startW, raf=0, pendingW=0;
    const move=ev=>{
      pendingW=Math.max(170,Math.min(620,startW+ev.clientX-startX));
      if(!raf) raf=requestAnimationFrame(()=>{
        raf=0; lastW=pendingW;
        if(el) el.style.width=lastW+'px';
      });
      lastW=pendingW;
    };
    const finish=()=>{
      handle.removeEventListener('pointermove',move);
      handle.removeEventListener('pointerup',finish);
      handle.removeEventListener('pointercancel',finish);
      if(raf){ cancelAnimationFrame(raf); raf=0; }
      lastW=pendingW||lastW;
      setResizing(false);
      // 保持行内宽度为最终值，不清理：清空会先回弹到内容宽、再被 .18s 过渡拉回（松手回跳）。
      // React 随后以相同值重写 style，视觉无变化。
      if(el) el.style.width=lastW+'px';
      sidebarStore.setWidth(lastW);
      // 拖宽结束，宽度不再逐帧变化 → 恢复背景模糊（只在拖拽期间关）
      document.body.classList.remove('sb-anim');
    };
    try{ handle.setPointerCapture(e.pointerId); }catch(err){}
    handle.addEventListener('pointermove',move);
    handle.addEventListener('pointerup',finish);
    handle.addEventListener('pointercancel',finish);
    setResizing(true);
    // 拖宽同样是「宽度每帧变化」：期间关掉背景模糊，避免每帧重算 blur
    document.body.classList.add('sb-anim');
  };

  /* ----- 单一 aside，折叠/展开两套内容常驻，靠 CSS 切换显隐 -----
   * 原实现是两个 return：折叠时整棵侧栏树卸载、展开时重建（84+ 节点），
   * 实测每次切换 140~308ms 长任务，正好落在 180ms 宽度动画里 → 掉帧。
   * 现在切换只是 class + 宽度变化，React 侧只重渲 Sidebar 自身（store 订阅）。 */
  const sel=ui.currentSel;

  return <aside ref={asideRef}
    className={'sidebar sb2'+(resizing?' resizing':'')+(liquidOpen?' sb-liquid-open':'')}
    style={{width}}>

    {/* 折叠态：图标导航栏（mini rail） */}
    <div className="sb-rail">
      <div className="sb-brand-mini" title="测试用例管理平台"><img src={logoUrl} alt="测试用例管理平台"/></div>
      <Button isIconOnly size="sm" variant="ghost" className={'sb-rail-btn sb-rail-home'+(atHome?' active':'')} title="首页"
        onPress={()=>actions.selectNode({type:'all'})}><IconHome size={20}/></Button>
      <div className="sb-rail-sep"/>
      {domain.projects.map(pr=>{
        const active=ui.currentSel.type==='project'&&ui.currentSel.prid===pr.id;
        return <Button isIconOnly size="sm" variant="ghost" key={pr.id} className={'sb-rail-btn sb-kind-project'+(active?' active':'')} title={pr.name}
          onPress={()=>actions.selectNode({type:'project',prid:pr.id})}><IconProject size={17}/></Button>;
      })}
      {/* 底部新增入口（展开侧栏按钮已移除，改由页头汉堡按钮控制） */}
      <Button isIconOnly className="sb-rail-create" title="新增" onPress={()=>actions.openNewItem()}><IconPlus size={18}/></Button>
    </div>

    {/* 展开态面板（折叠时 display:none 保留 DOM，不卸载） */}
    {<div className="sb-panel">
    {/* 品牌区：对应设计图左上角的 Logo + 平台名 */}
    <div className="sb-brand">
      <div className="sb-logo"><img src={logoUrl} alt="测试用例管理平台"/></div>
      <div className="sb-brand-txt">
        <div className="sb-brand-name">测试用例</div>
        <div className="sb-brand-sub">管理平台</div>
      </div>
      <ThemeToggle/>
    </div>

    {/* 顶部独立区：首页入口 + 项目库标题 */}
    <div className="sb-top">
      <button type="button" className={'sb-item sb-home'+(atHome?' active':'')}
        onClick={()=>actions.selectNode({type:'all'})}>
        <span className="sb-ico"><IconHome size={20}/></span>
        <span className="sb-label">数据总览</span>
      </button>
      <div className="sb-libhead">
        <span className="sb-seclabel">项目库</span>
        <span className="acts">
          <TipButton label="新建项目" onPress={()=>actions.prompt('新建项目','项目名称','',n=>actions.addProject(n))}><IconPlus size={15}/></TipButton>
        </span>
      </div>
    </div>

    {/* 分组树：项目 → 目录 → 子目录 → 用例文件 */}
    <div className="sb-tree" onDragEnd={actions.onDragEnd}>
      {domain.projects.map(pr=>
        <ProjectSec key={pr.id} pr={pr} actions={actions} sel={sel} onDwell={onDwell}/>)}
    </div>

    {/* 回收站：删除的用例 / 目录可在此恢复 */}
    <button type="button" className="sb-item sb-trash" title="回收站：恢复已删除的用例或目录"
      onClick={()=>actions.openTrash()}>
      <span className="sb-ico"><IconDelete size={17}/></span>
      <span className="sb-label">回收站</span>
    </button>
    {/* 左下角新增入口（对应设计图 Create new task 卡片） */}
    <div className="sb-create is-liquid">
      <LiquidCreateButton
        onOpenChange={setLiquidOpen}
        onCreateProject={()=>actions.prompt('新建项目','项目名称','',n=>actions.addProject(n))}
        onCreateCase={()=>{
          // 已选中具体用例文件时直接进用例表单，否则打开「新增用例」页签
          const sel=ui.currentSel||{type:'all'};
          if(sel.type==='file'&&sel.fid) actions.openNewItem();
          else actions.openDialog({kind:'newItem',title:'新增用例',tab:'case'});
        }}
      />
    </div>
    <div className="side-resize" onPointerDown={onResizeDown}/>
    </div>}
  </aside>;
}
