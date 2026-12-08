import React from 'react';
import { Table, Checkbox } from '@heroui/react';
import { COL_NAMES } from '../../lib/constants.js';
import { rowKey } from '../../lib/model.js';
import { padNo } from '../../lib/csv.js';
import { PriorityBadge, StatusBadge } from '../common/Badges.jsx';
import { IconEdit, IconDelete, IconExecute } from '../common/Icons.jsx';
import emptyTestcase from '../../assets/empty-testcase-table.svg';

// 各列最小可读宽度（px）：宽度不足时优先保证这些列，超出容器则横向滚动
const MIN_W = {0:32,1:38,2:46,3:54,4:100,5:68,6:62,7:62,8:62,9:80,10:100,11:100,12:56,13:72};

// 单元格渲染（顶层函数，非组件内闭包）：避免每次 render 都创建新函数，
// 也让 BodyRow 能复用同一份实现。
function cellOf(x,i,actions){
  const c=x.c;
  switch(i){
    case 1: return padNo(c.no);
    case 2: return <PriorityBadge priority={c.priority}/>;
    case 3: return <StatusBadge status={c.status}/>;
    case 4: return <span style={{fontWeight:500}}>{c.name}</span>;
    case 5: return c.module||'';
    case 6: return c.scenario||'';
    case 7: return c.type||'';
    case 8: return c.phase||'';
    case 9: return <span style={{whiteSpace:'pre-wrap'}}>{c.precondition||''}</span>;
    case 10: return <span style={{whiteSpace:'pre-wrap'}}>{c.steps||''}</span>;
    case 11: return <span style={{whiteSpace:'pre-wrap'}}>{c.expected||''}</span>;
    case 12: return c.req||'';
    case 13: return <div className="row-acts">
      {/* 原生 button 复用 HeroUI 类名（最终 DOM 一致）：50 行 × 3 个按钮 = 150 个组件，
          换成原生后每个省 8~10 个 fiber，首屏表格挂载明显更快（低配 4x 降速实测差异显著）。 */}
      <button type="button" className="button button--icon-only button--sm button--ghost hb-icon hb-icon-sm" aria-label="执行用例" onClick={()=>actions.openExecution(x)}><IconExecute size={15}/></button>
      <button type="button" className="button button--icon-only button--sm button--ghost hb-icon hb-icon-sm" aria-label="编辑" onClick={()=>actions.openCaseForm(x)}><IconEdit size={15}/></button>
      <button type="button" className="button button--icon-only button--sm button--ghost hb-icon hb-icon-sm" aria-label="删除" onClick={()=>actions.deleteCase(x)}><IconDelete size={15}/></button>
    </div>;
    default: return '';
  }
}

// 行渲染抽成独立 memo 组件：翻页/勾选/折叠侧栏时，只有真正受影响的行走一次 render，
// 避免每次全表 50 行 × 14 列重建（折叠侧栏卡顿的主因就在这）。
//
// 文字可选中之后带来一个副作用：行上的 onAction 是「鼠标松开即执行」，用户拖选文字一松手
// 就会弹出执行窗。这里记录按下/松开位置，位移超过阈值（说明在拖选而非点击）就跳过 onAction。
const DRAG_SLOP = 4;
const BodyRow = React.memo(function BodyRow({x, vis, widths, actions}){
  const key = rowKey(x);
  const pressRef = React.useRef(null);
  return <Table.Row id={key}
    onMouseDown={e=>{ pressRef.current = { x: e.clientX, y: e.clientY, moved: false }; }}
    onMouseMove={e=>{
      const p = pressRef.current;
      if (p && !p.moved && (Math.abs(e.clientX-p.x) > DRAG_SLOP || Math.abs(e.clientY-p.y) > DRAG_SLOP)) p.moved = true;
    }}
    onAction={()=>{
      const p = pressRef.current;
      pressRef.current = null;
      if (p && p.moved) return;              // 拖选文字，不是点击行
      actions.openExecution(x);
    }}
  >
    <Table.Cell className="ct ct-sel">
      <Checkbox slot="selection" aria-label="选择该用例">
        <Checkbox.Content><Checkbox.Control><Checkbox.Indicator/></Checkbox.Control></Checkbox.Content>
      </Checkbox>
    </Table.Cell>
    {vis.map((c,idx)=><Table.Cell key={c.i} className={'ct ct-'+c.i}>{cellOf(x,c.i,actions)}</Table.Cell>)}
  </Table.Row>;
});

function CaseTable({view,actions,ui}){
  const pageItems=view.slice((ui.page-1)*ui.pageSize,ui.page*ui.pageSize);
  const pageKeys=pageItems.map(rowKey);
  const selected=new Set(pageKeys.filter(k=>ui.selectedCases.has(k)));
  const vis=COL_NAMES.map((name,i)=>({i,name})).filter(c=>c.i>0&&!ui.hiddenCols.has(c.i));
  const sort=ui.sort;
  const hasFilters=!!((ui.search||'').trim()||ui.priFilter!=='all'||ui.stFilter!=='all');

  const anchorRef=React.useRef(null);
  const [avail,setAvail]=React.useState(0);
  React.useLayoutEffect(()=>{
    const el=anchorRef.current&&anchorRef.current.parentElement;
    if(!el)return;
    const update=()=>setAvail(el.clientWidth);
    update();
    let ro=null;
    if(typeof ResizeObserver!=='undefined'){ ro=new ResizeObserver(update); ro.observe(el); }
    window.addEventListener('resize',update);
    return ()=>{ if(ro)ro.disconnect(); window.removeEventListener('resize',update); };
  },[]);

  // 空间足够时按权重铺满容器；不足时按最小宽度渲染并允许横向滚动
  const selMin=MIN_W[0];
  const mins=vis.map(c=>MIN_W[c.i]||80);
  const weights=vis.map(c=>Math.max(1,ui.colW[c.i]||100));
  const sumMin=mins.reduce((a,b)=>a+b,0)+selMin;
  const sumW=weights.reduce((a,b)=>a+b,0)+Math.max(1,ui.colW[0]||34);
  const extra=Math.max(0,(avail||0)-sumMin);
  const tableW=(avail&&avail>=sumMin)?avail:sumMin;
  // 先按权重取整，再把舍入误差补给最宽的列，保证各列之和精确等于表格宽度（避免 1~2px 溢出触发滚动条）
  const raw=[selMin+extra*(Math.max(1,ui.colW[0]||34))/sumW,...weights.map((w,idx)=>mins[idx]+extra*w/sumW)];
  const parts=raw.map(v=>Math.floor(v));
  let diff=tableW-parts.reduce((a,b)=>a+b,0);
  const order=parts.map((_,i)=>i).sort((a,b)=>parts[b]-parts[a]);
  if(order.length)for(let i=0;diff>0;i=(i+1)%order.length,diff--)parts[order[i]]++;
  const selW=parts[0];
  const widths=parts.slice(1);

  const cell=(x,i)=>cellOf(x,i,actions);

  return <Table variant="primary" className={'case-table'+(!pageItems.length?' case-table--empty':'')}
    style={{'--ct-viewport-width':avail?`${avail}px`:'100%'}}>
    <Table.ScrollContainer>
      {/* 宽度锚点放进滚动容器：量的是滚动视口 clientWidth（不含滚动条），
          否则按根节点宽度分配列宽会比可视区多出滚动条宽度，触发多余横向滚动条 */}
      <span ref={anchorRef} style={{display:'none'}}/>
      <Table.Content
      aria-label="测试用例"
      selectionMode="multiple"
      selectedKeys={selected}
      style={{width:tableW, minWidth:sumMin}}
      onSelectionChange={keys=>{
        const set=keys==='all'?new Set(pageKeys):new Set([...keys].map(String));
        actions.setPageSelection(set,pageKeys);
      }}
    >
      <Table.Header>
        <Table.Column isRowHeader className="ct ct-sel" style={{width:selW}}>
          <Checkbox slot="selection" aria-label="全选">
            <Checkbox.Content><Checkbox.Control><Checkbox.Indicator/></Checkbox.Control></Checkbox.Content>
          </Checkbox>
        </Table.Column>
        {vis.map((c,idx)=><Table.Column key={c.i} id={String(c.i)} className={'ct ct-'+c.i} style={{width:widths[idx]}}>
          {/* 表头点击排序：无 → 升序 → 降序 → 无（「操作」列不参与） */}
          {c.i===13?c.name:<span className="ct-sort" onClick={()=>actions.toggleSort(c.i)}
            title="点击按该列排序">
            {c.name}
            <i className={'ct-sort-ind'+(sort&&sort.i===c.i?(sort.dir==='asc'?' up':' down'):'')}>
              {sort&&sort.i===c.i&&sort.dir==='desc'?'▼':'▲'}
            </i>
          </span>}
        </Table.Column>)}
      </Table.Header>
      <Table.Body renderEmptyState={()=><div className="ct-empty">
        <img className="ct-empty-illustration" src={emptyTestcase} width="264" height="196" alt="" aria-hidden="true" draggable={false}/>
        <div className="ct-empty-copy">
          <p className="ct-empty-title">{hasFilters?'未找到匹配的测试用例':'暂无测试用例'}</p>
          <p className="ct-empty-description">{hasFilters?'试试调整搜索关键词，或点击「重置」清除筛选条件':'点击右上角「导入」，或将 CSV 文件拖入页面，开始管理测试用例'}</p>
        </div>
      </div>}>
        {pageItems.map(x=><BodyRow key={rowKey(x)} x={x} vis={vis} widths={widths} actions={actions}/>)}
      </Table.Body>
      </Table.Content>
    </Table.ScrollContainer>
  </Table>;
}

// 折叠侧栏时 ui.collapsed / ui.sidebarWidth / ui.sidebarCollapsed 变化与表格无关，
// 这些字段被写进 ui 对象会让 CaseTable 跟着重渲；这里只把渲染真正用到的字段透传下去。
export default React.memo(CaseTable, (a,b)=>
  a.view===b.view &&
  a.actions===b.actions &&
  a.ui.page===b.ui.page &&
  a.ui.pageSize===b.ui.pageSize &&
  a.ui.colW===b.ui.colW &&
  a.ui.hiddenCols===b.ui.hiddenCols &&
  a.ui.sort===b.ui.sort &&
  a.ui.search===b.ui.search &&
  a.ui.priFilter===b.ui.priFilter &&
  a.ui.stFilter===b.ui.stFilter &&
  a.ui.selectedCases===b.ui.selectedCases
);
