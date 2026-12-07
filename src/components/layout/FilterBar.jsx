import React from 'react';
import { Input, ToggleButton, Button, Popover, Checkbox, Chip } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import { COL_NAMES } from '../../lib/constants.js';
import { IconSettings, IconSearch } from '../common/Icons.jsx';

const PRIS=['all','P0','P1','P2'];
const STS=['all','未执行','通过','失败','阻塞'];

export default function FilterBar({actions,useServer}){
  const {ui,uiDispatch}=useApp();

  // 列设置：第 0 列「选择」是结构性列（隐藏后无法勾选、无法批量操作），不进列表；「操作」列可隐藏但取消全选时保留
  const colList=React.useMemo(()=>COL_NAMES.map((name,i)=>({i,name})).filter(c=>c.i>0),[]);
  const shownCols=colList.filter(c=>!ui.hiddenCols.has(c.i)).length;
  const toggleColumn=i=>uiDispatch({type:'TOGGLE_COL',i});
  const showAllColumns=()=>uiDispatch({type:'SET_ALL_COLS'});
  const hideAllColumns=()=>uiDispatch({type:'SET_HIDDEN_COLS',cols:colList.filter(c=>c.name!=='操作').map(c=>c.i)});

  return <div className="filters">
    {/* 搜索框：放大镜图标绝对定位在输入框左侧（HeroUI v3 Input 不支持 startContent，会透传成 DOM 属性） */}
    <div style={{position:'relative',maxWidth:360,flex:1}}>
      <IconSearch size={22} style={{position:'absolute',left:8,top:'50%',transform:'translateY(-50%)',color:'#a0a0b1',pointerEvents:'none',zIndex:1}}/>
      <Input size="sm" placeholder="搜索 用例名称 / 步骤 / 预期 / 模块 / 场景…" value={ui.search} onChange={e=>uiDispatch({type:'SET_SEARCH',value:e.target.value})}
        style={{width:'100%',paddingLeft:38}}/>
    </div>
    <span style={{fontSize:12,color:'#86868b'}}>优先级</span>
    {PRIS.map(p=><ToggleButton key={p} size="sm" isSelected={ui.priFilter===p} onPress={()=>uiDispatch({type:'SET_PRI',value:p})}>{p==='all'?'全部':p}</ToggleButton>)}
    <span style={{width:1,height:20,background:'rgba(0,0,0,.08)'}}/>
    <span style={{fontSize:12,color:'#86868b'}}>状态</span>
    {STS.map(s=><ToggleButton key={s} size="sm" isSelected={ui.stFilter===s} onPress={()=>uiDispatch({type:'SET_ST',value:s})}>{s==='all'?'全部':s}</ToggleButton>)}
    <Button size="sm" className="filter-reset" title="清空搜索与筛选，刷新表格"
      onPress={()=>uiDispatch({type:'RESET_FILTERS'})}>重置</Button>
    {!useServer&&<Chip size="sm" color="warning" variant="soft">本地模式</Chip>}
    <div style={{marginLeft:'auto',display:'flex',alignItems:'center',gap:6,flex:'0 0 auto'}}>
      {/* 当前节点的编辑 / 删除（原侧栏文件行内按钮迁移至此，位于「列设置」左侧） */}
      <Button size="sm" className="node-btn node-btn-edit" isDisabled={!actions.canEditCurrent}
        onPress={actions.editCurrent}>编辑</Button>
      <Button size="sm" className="node-btn node-btn-del" isDisabled={!actions.canEditCurrent}
        onPress={actions.deleteCurrent}>删除</Button>
      <Popover>
        <Popover.Trigger><Button size="sm" className="cols-trigger" variant="ghost"><IconSettings size={17}/> 列设置</Button></Popover.Trigger>
        <Popover.Content>
          <Popover.Dialog>
            <div className="cols-pop">
              <div className="cols-head">
                <b>显示列</b>
                <div className="cols-btns">
                  <Button size="sm" variant="ghost" className="cols-btn" isDisabled={shownCols===colList.length} onPress={showAllColumns}>全选</Button>
                  <Button size="sm" variant="ghost" className="cols-btn" isDisabled={shownCols<=1} onPress={hideAllColumns}>取消全选</Button>
                </div>
              </div>
              <div className="cols-grid">
                {colList.map(c=><label key={c.i} className="cols-item">
                  <Checkbox size="sm" isSelected={!ui.hiddenCols.has(c.i)} onChange={()=>toggleColumn(c.i)}>
                    <Checkbox.Content><Checkbox.Control><Checkbox.Indicator/></Checkbox.Control></Checkbox.Content>
                  </Checkbox>
                  <span className="cols-name">{c.name}</span>
                </label>)}
              </div>
            </div>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    </div>
  </div>;
}
