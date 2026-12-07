import React from 'react';
import { Button, Input } from '@heroui/react';
import DialogShell from './DialogShell.jsx';
import { useApp } from '../../app/AppProvider.jsx';
import { eachProjectFile, findFile } from '../../lib/model.js';
import { relPathOfFile } from '../../lib/diff.js';
import { IconSearch, IconDoc } from '../common/Icons.jsx';

/* 移动 / 复制勾选的用例到指定用例文件。
 * 目标列表用「全部文件的完整路径」平铺展示（带过滤），比多级联选择器更简单，
 * 且天然覆盖无限层级的深层子目录。 */
export default function MoveCasesDialog({dialog,actions}){
  const {domain,ui}=useApp();
  const mode=dialog.mode==='copy'?'copy':'move';
  const [q,setQ]=React.useState('');
  const [sel,setSel]=React.useState(null);   // {prid,pid,vid,fid,path}

  const all=React.useMemo(()=>{
    const out=[];
    domain.projects.forEach(pr=>eachProjectFile(pr,(f,loc)=>{
      const rel=relPathOfFile(domain,pr.id,loc.pid,loc.vid,f.id,findFile);
      if(!rel) return;
      let path=rel; try{ path=decodeURIComponent(rel); }catch(e){}
      out.push({prid:pr.id,pid:loc.pid,vid:loc.vid,fid:f.id,path});
    }));
    out.sort((a,b)=>a.path.localeCompare(b.path,'zh'));
    return out;
  },[domain]);

  const kw=q.trim().toLowerCase();
  const list=kw?all.filter(x=>x.path.toLowerCase().includes(kw)):all;
  const keyOf=x=>x.prid+'|'+(x.pid||'')+'|'+(x.vid||'')+'|'+x.fid;

  const confirm=()=>{
    if(!sel) return;
    if(actions.doMoveCases(sel,mode)) actions.closeDialog();
  };

  const count=ui.selectedCases.size;
  return <DialogShell title={dialog.title||(mode==='copy'?'复制用例到…':'移动用例到…')} maxWidth={640} className="move-dialog"
    footer={<>
      <span className="move-hint">共 {count} 条 · {mode==='copy'?'复制到':'移动到'}：{sel?sel.path:'未选择目标'}</span>
      <Button size="sm" variant="secondary" onPress={actions.closeDialog}>取消</Button>
      <Button size="sm" variant="primary" isDisabled={!sel} onPress={confirm}>
        {mode==='copy'?'复制':'移动'}
      </Button>
    </>}>
    <div className="move-search" style={{position:'relative',marginBottom:8}}>
      <IconSearch size={18} style={{position:'absolute',left:8,top:'50%',transform:'translateY(-50%)',color:'#a0a0b1',pointerEvents:'none'}}/>
      <Input size="sm" placeholder="按路径搜索目标文件…" value={q} onChange={e=>setQ(e.target.value)}
        style={{width:'100%',paddingLeft:32}}/>
    </div>
    <div className="move-list">
      {list.length===0&&<div className="move-empty">没有匹配的用例文件</div>}
      {list.map(x=><div key={keyOf(x)}
        className={'move-item'+(sel&&keyOf(sel)===keyOf(x)?' active':'')}
        onClick={()=>setSel(x)} title={x.path}>
        <span className="move-ico"><IconDoc size={15}/></span>
        <span className="move-path">{x.path}</span>
      </div>)}
    </div>
  </DialogShell>;
}
