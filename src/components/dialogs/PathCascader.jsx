import React from 'react';
import { IconProject, IconFolder, IconDoc, IconHome } from '../common/Icons.jsx';

/* 多级联选择器：项目 → 目录 → 子目录 →（可无限嵌套）→ 用例文件（CSV）
 * value 编码：
 *   pr:<prid>                  选中项目（文件建在项目根级）
 *   p:<prid>:<pid>             选中目录
 *   v:<prid>:<pid>:<vid>       选中子目录（vid 可为 'a/b/c' 深层路径）
 *   f:<prid>:<pid>:<vid>:<fid> 选中具体 CSV 文件（pid/vid 可为空串）
 *
 * props:
 *   depth='file'（默认）  项目 → 目录 → 子目录 → CSV 文件
 *   depth='dir'           项目 → 目录 → 子目录（子目录可多层递归），不出 CSV
 *   allowRoot             第一列顶部增加「项目库」行（value 为空串）
 *   rootLabel             根目录行的文案
 *   allowProjectRoot      目录模式下在第二列增加「项目根级」行的开关（保留兼容）
 *   onCreate              可选：{kind,prid,pid,parentVid,name}=>{value}|{error}
 *                         传入后在每一列底部显示「＋ 新增」，可在任意层级新建项目/目录/子目录
 */
function parse(value){
  const seg=String(value||'').split(':');
  const kind=seg[0];
  if(kind==='pr') return {prid:seg[1]||null,pid:null,vid:null,fid:null};
  if(kind==='p')  return {prid:seg[1]||null,pid:seg[2]||null,vid:null,fid:null};
  if(kind==='v')  return {prid:seg[1]||null,pid:seg[2]||null,vid:seg[3]||null,fid:null};
  if(kind==='f')  return {prid:seg[1]||null,pid:seg[2]||null,vid:seg[3]||null,fid:seg[4]||null};
  return {prid:null,pid:null,vid:null,fid:null};
}

function Row({icon,label,active,hasChild,onClick,title,kind}){
  return <div
    className={'pc-row'+(active?' active':'')}
    role="option"
    aria-selected={!!active}
    title={title||label}
    onClick={onClick}
  >
    <span className={'pc-dot'+(active?' on':'')}/>
    <span className={'pc-ico'+(kind?' pc-kind-'+kind:'')}>{icon}</span>
    <span className="pc-label">{label}</span>
    {hasChild&&<span className="pc-arrow">›</span>}
  </div>;
}

function Empty({text}){ return <div className="pc-empty">{text}</div>; }

/* 列底「＋ 新增」：点开后就地输入名称并确认，成功则通过 onPick 选中新节点 */
function NewRow({label,placeholder,onSubmit,onPick}){
  const [open,setOpen]=React.useState(false);
  const [name,setName]=React.useState('');
  const [err,setErr]=React.useState('');
  const reset=()=>{ setOpen(false); setName(''); setErr(''); };
  const commit=()=>{
    const nm=name.trim();
    if(!nm){ setErr('请输入名称'); return; }
    const r=onSubmit(nm);
    if(r&&r.error){ setErr(r.error); return; }
    reset();
    if(r&&r.value&&onPick) onPick(r.value);
  };
  if(!open){
    return <button type="button" className="pc-newbtn"
      onClick={()=>{ setErr(''); setOpen(true); }}>＋ {label}</button>;
  }
  return <div className="pc-newbox">
    <input className="pc-newinput" autoFocus value={name} placeholder={placeholder||'输入名称'}
      onChange={e=>{ setName(e.target.value); if(err) setErr(''); }}
      onKeyDown={e=>{ if(e.key==='Enter'){ e.preventDefault(); commit(); } else if(e.key==='Escape'){ e.preventDefault(); reset(); } }}/>
    <div className="pc-newacts">
      <button type="button" className="pc-newok" onClick={commit}>确定</button>
      <button type="button" className="pc-newcancel" onClick={reset}>取消</button>
    </div>
    {err&&<div className="pc-newerr">{err}</div>}
  </div>;
}

export default function PathCascader({projects,value,onChange,depth='file',allowRoot=false,rootLabel='项目库',allowProjectRoot=false,onCreate}){
  const cur=React.useMemo(()=>parse(value),[value]);
  const dirMode=depth==='dir';
  const pr=projects.find(p=>p.id===cur.prid)||null;
  const p=pr?((pr.platforms||[]).find(x=>x.id===cur.pid)||null):null;
  const v=p?((p.versions||[]).find(x=>x.id===cur.vid)||null):null;
  const canCreate=typeof onCreate==='function';

  const rootFiles=(pr&&(pr.files||[]))||[];
  const platformFiles=(p&&(p.files||[]))||[];
  const versionFiles=(v&&(v.files||[]))||[];

  const fileKey=(prid,pid,vid,fid)=>`f:${prid}:${pid||''}:${vid||''}:${fid}`;
  const rootSelected=allowRoot&&!cur.prid;

  // 目录模式：把当前 vid 路径逐级解析成子目录节点链，用于渲染任意深度的列
  const dirChain=React.useMemo(()=>{
    const chain=[];
    if(p&&cur.vid){
      let arr=p.versions||[]; let path='';
      for(const seg of String(cur.vid).split('/')){
        const node=(arr||[]).find(x=>x.id===seg);
        if(!node) break;
        path=path?path+'/'+seg:seg;
        chain.push({node,path});
        arr=node.folders;
      }
    }
    return chain;
  },[p,cur.vid]);

  // 每个子目录列的候选与选中项：level0=平台下第一层；之后逐级递归 folders
  const versionLevels=React.useMemo(()=>{
    const levels=[];
    if(!p) return levels;
    levels.push({items:p.versions||[],head:p.name,parentPath:'',activeId:dirChain[0]?dirChain[0].node.id:null});
    for(let i=0;i<dirChain.length;i++){
      levels.push({items:dirChain[i].node.folders||[],head:dirChain[i].node.name,
        parentPath:dirChain[i].path,activeId:dirChain[i+1]?dirChain[i+1].node.id:null});
    }
    return levels;
  },[p,dirChain]);

  return <div className={'pc-wrap'+(dirMode?' pc-wrap--dir':'')}>
    {/* 一级：项目 */}
    <div className="pc-col" role="listbox" aria-label="项目">
      <div className="pc-head">{allowRoot?'上级位置':'项目'}</div>
      {allowRoot&&<Row icon={<IconFolder size={20}/>} kind="folder" label={rootLabel}
        active={rootSelected}
        hasChild={projects.length>0}
        onClick={()=>onChange('')}/>}
      {!projects.length&&<Empty text="暂无项目"/>}
      {projects.map(x=><Row key={x.id} icon={<IconProject size={20}/>} kind="project" label={x.name}
        active={dirMode?(cur.prid===x.id):(cur.prid===x.id&&!cur.pid)}
        hasChild={(x.platforms||[]).length>0||(x.files||[]).length>0}
        onClick={()=>onChange(`pr:${x.id}`)}/>)}
      {canCreate&&!allowRoot&&<NewRow label="新增项目" placeholder="输入项目名称"
        onSubmit={nm=>onCreate({kind:'project',name:nm})} onPick={onChange}/>}
    </div>

    {/* 二级：目录 / 根级文件 */}
    {pr&&<div className="pc-col" role="listbox" aria-label="目录">
      <div className="pc-head">{pr.name}</div>
      {(pr.platforms||[]).map(x=><Row key={x.id} icon={<IconFolder size={20}/>} kind="folder" label={x.name}
        active={dirMode?(cur.pid===x.id):(cur.pid===x.id&&!cur.vid&&!cur.fid)}
        hasChild={(x.versions||[]).length>0||(x.files||[]).length>0}
        onClick={()=>onChange(`p:${pr.id}:${x.id}`)}/>)}
      {!dirMode&&rootFiles.map(f=><Row key={f.id} icon={<IconDoc size={20}/>} kind="file" label={f.name}
        active={cur.fid===f.id}
        onClick={()=>onChange(fileKey(pr.id,null,null,f.id))}/>)}
      {canCreate&&<NewRow label="新增目录" placeholder="输入目录名称"
        onSubmit={nm=>onCreate({kind:'platform',prid:pr.id,name:nm})} onPick={onChange}/>}
      {!dirMode&&!(pr.platforms||[]).length&&!rootFiles.length&&<Empty text="暂无用例文件，可在下方新建"/>}
    </div>}

    {/* 三级及更深（目录模式）：逐级子目录列，可在任意层级新增子目录 */}
    {dirMode&&p&&versionLevels.map((lvl,li)=>
      <div className="pc-col" role="listbox" aria-label="子目录" key={'lvl'+li}>
        <div className="pc-head">{lvl.head}</div>
        {lvl.items.map(x=>{
          const vid=lvl.parentPath?lvl.parentPath+'/'+x.id:x.id;
          return <Row key={x.id} icon={<IconFolder size={20}/>} kind="folder" label={x.name}
            active={lvl.activeId===x.id}
            hasChild={(x.folders||[]).length>0}
            onClick={()=>onChange(`v:${pr.id}:${p.id}:${vid}`)}/>;
        })}
        {!lvl.items.length&&<Empty text="暂无子目录，可在下方新建"/>}
        {canCreate&&<NewRow label="新增子目录" placeholder="输入子目录名称"
          onSubmit={nm=>onCreate({kind:'folder',prid:pr.id,pid:p.id,parentVid:lvl.parentPath,name:nm})}
          onPick={onChange}/>}
      </div>
    )}

    {/* 三级（文件模式）：子目录列 */}
    {!dirMode&&p&&<div className="pc-col" role="listbox" aria-label="子目录">
      <div className="pc-head">{p.name}</div>
      {(p.versions||[]).map(x=><Row key={x.id} icon={<IconFolder size={20}/>} kind="folder" label={x.name}
        active={cur.vid===x.id&&!cur.fid}
        hasChild={(x.files||[]).length>0}
        onClick={()=>onChange(`v:${pr.id}:${p.id}:${x.id}`)}/>)}
      {platformFiles.map(f=><Row key={f.id} icon={<IconDoc size={20}/>} kind="file" label={f.name}
        active={cur.fid===f.id}
        onClick={()=>onChange(fileKey(pr.id,p.id,null,f.id))}/>)}
      {!(p.versions||[]).length&&!platformFiles.length&&<Empty text="暂无子目录，可在下方新建"/>}
    </div>}

    {/* 四级（文件模式）：子目录下的 CSV */}
    {!dirMode&&v&&<div className="pc-col" role="listbox" aria-label="用例文件">
      <div className="pc-head">{v.name}</div>
      {versionFiles.map(f=><Row key={f.id} icon={<IconDoc size={20}/>} kind="file" label={f.name}
        active={cur.fid===f.id}
        onClick={()=>onChange(fileKey(pr.id,p.id,v.id,f.id))}/>)}
      {!versionFiles.length&&<Empty text="暂无用例文件，可在下方新建"/>}
    </div>}
  </div>;
}
