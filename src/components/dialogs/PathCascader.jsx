import React from 'react';
import { IconProject, IconFolder, IconDoc, IconHome } from '../common/Icons.jsx';

/* 多级联选择器：项目 → 目录 → 子目录 → 用例文件（CSV）
 * value 编码：
 *   pr:<prid>                  选中项目（文件建在项目根级）
 *   p:<prid>:<pid>             选中目录
 *   v:<prid>:<pid>:<vid>       选中子目录
 *   f:<prid>:<pid>:<vid>:<fid> 选中具体 CSV 文件（pid/vid 可为空串）
 * 每一级点击即定位，右侧自动展开下一级；选到文件即为最终选择。
 *
 * props:
 *   depth='file'（默认）  项目 → 目录 → 子目录 → CSV 文件
 *   depth='dir'           项目 → 目录 → 子目录（不出现 CSV 文件行/第四列）
 *   allowRoot             第一列顶部增加「项目库根目录」行（value 为空串）
 *   rootLabel             根目录行的文案
 *   allowProjectRoot      目录模式下，第二列增加「项目根级（不放入目录）」行（value=pr:<prid>）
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

export default function PathCascader({projects,value,onChange,depth='file',allowRoot=false,rootLabel='项目库根目录',allowProjectRoot=false}){
  const cur=React.useMemo(()=>parse(value),[value]);
  const dirMode=depth==='dir';
  const pr=projects.find(p=>p.id===cur.prid)||null;
  const p=pr?((pr.platforms||[]).find(x=>x.id===cur.pid)||null):null;
  const v=p?((p.versions||[]).find(x=>x.id===cur.vid)||null):null;

  const rootFiles=(pr&&(pr.files||[]))||[];
  const platformFiles=(p&&(p.files||[]))||[];
  const versionFiles=(v&&(v.files||[]))||[];

  const fileKey=(prid,pid,vid,fid)=>`f:${prid}:${pid||''}:${vid||''}:${fid}`;

  const rootSelected=allowRoot&&!cur.prid;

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
      {/* 目录模式：允许直接落在项目根级（不入任何目录），按需开启 */}
      {/* {dirMode&&allowProjectRoot&&<Row icon={<IconHome size={20}/>} kind="home" label="项目根级（不放入目录）"
        active={cur.prid===pr.id&&!cur.pid}
        hasChild={false}
        onClick={()=>onChange(`pr:${pr.id}`)}/>} */}
      {!dirMode&&!(pr.platforms||[]).length&&!rootFiles.length&&<Empty text="暂无用例文件，可在下方新建"/>}
    </div>}

    {/* 三级：子目录 / 目录级文件 */}
    {p&&<div className="pc-col" role="listbox" aria-label="子目录">
      <div className="pc-head">{p.name}</div>
      {(p.versions||[]).map(x=><Row key={x.id} icon={<IconFolder size={20}/>} kind="folder" label={x.name}
        active={cur.vid===x.id&&!cur.fid}
        hasChild={(x.files||[]).length>0}
        onClick={()=>onChange(`v:${pr.id}:${p.id}:${x.id}`)}/>)}
      {!dirMode&&platformFiles.map(f=><Row key={f.id} icon={<IconDoc size={20}/>} kind="file" label={f.name}
        active={cur.fid===f.id}
        onClick={()=>onChange(fileKey(pr.id,p.id,null,f.id))}/>)}
      {!(p.versions||[]).length&&!platformFiles.length&&<Empty text="暂无子目录，可在下方新建"/>}
    </div>}

    {/* 四级：子目录下的 CSV */}
    {!dirMode&&v&&<div className="pc-col" role="listbox" aria-label="用例文件">
      <div className="pc-head">{v.name}</div>
      {versionFiles.map(f=><Row key={f.id} icon={<IconDoc size={20}/>} kind="file" label={f.name}
        active={cur.fid===f.id}
        onClick={()=>onChange(fileKey(pr.id,p.id,v.id,f.id))}/>)}
      {!versionFiles.length&&<Empty text="暂无用例文件，可在下方新建"/>}
    </div>}
  </div>;
}
