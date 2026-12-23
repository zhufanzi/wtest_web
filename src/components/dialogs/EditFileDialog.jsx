import React from 'react';
import { TextField, Input, Label, Button } from '@heroui/react';
import DialogShell, { DialogButton } from './DialogShell.jsx';
import PathCascader from './PathCascader.jsx';
import { useApp } from '../../app/AppProvider.jsx';
import { findProject, findPlatform } from '../../lib/model.js';

// 目录路径（项目 / 目录 / 子目录...），vid 支持 'a/b/c' 深层路径
function dirPath(domain,prid,pid,vid){
  const pr=findProject(domain,prid); if(!pr) return '—';
  const parts=[pr.name];
  if(pid){
    const p=findPlatform(domain,prid,pid);
    if(p){
      parts.push(p.name);
      if(vid){
        let arr=p.versions||[];
        for(const s of String(vid).split('/')){
          const nd=(arr||[]).find(x=>x.id===s); if(!nd) break;
          parts.push(nd.name); arr=nd.folders;
        }
      }
    }
  }
  return parts.join(' / ');
}

function parseTarget(v){
  const seg=String(v||'').split(':');
  const kind=seg[0];
  if(kind==='pr') return {type:'project',prid:seg[1]||null,pid:null,vid:null};
  if(kind==='p')  return {type:'platform',prid:seg[1]||null,pid:seg[2]||null,vid:null};
  if(kind==='v')  return {type:'version',prid:seg[1]||null,pid:seg[2]||null,vid:seg[3]||null};
  return null;
}

// 编辑用例文件：改文件名 + 调整所在目录（移动到其它目录/子目录/项目根）
export default function EditFileDialog({dialog,actions}){
  const {domain}=useApp();
  const f=dialog.file||{};
  const [name,setName]=React.useState(f.name||'');
  const initVal=!f.pid ? ('pr:'+f.prid) : (!f.vid ? ('p:'+f.prid+':'+f.pid) : ('v:'+f.prid+':'+f.pid+':'+f.vid));
  const [dirValue,setDirValue]=React.useState(initVal);

  const target=React.useMemo(()=>parseTarget(dirValue),[dirValue]);
  const curPath=React.useMemo(()=>dirPath(domain,f.prid,f.pid||null,f.vid||null),[domain,f]);
  const tgtPath=React.useMemo(()=>target?dirPath(domain,target.prid,target.pid,target.vid):curPath,[domain,target,curPath]);

  const save=()=>{
    const nm=String(name||'').trim();
    if(!nm){ actions.toast('文件名不能为空','warning'); return; }
    const src={prid:f.prid,pid:f.pid||null,vid:f.vid||null,fid:f.fid};
    const r=actions.editFile(src,nm,target);
    if(r&&r.error) return;
    actions.closeDialog();
  };

  return <DialogShell title={dialog.title||'编辑用例文件'} maxWidth={720}
    footer={<>
      <DialogButton onPress={actions.closeDialog}>取消</DialogButton>
      <DialogButton variant="primary" onPress={save}>保存</DialogButton>
    </>}>
    <div style={{display:'grid',gap:14,padding:'2px 0'}}>
      <TextField value={name} onChange={setName} autoFocus>
        <Label>文件名</Label>
        <Input placeholder="不含 .csv"/>
      </TextField>

      <div style={{display:'grid',gap:6}}>
        <div className="imp-label">调整目录（把该用例文件移动到其它目录）</div>
        <div className="imp-tip">当前位置：<b>{curPath}</b></div>
        <PathCascader projects={domain.projects} value={dirValue} onChange={setDirValue} depth="dir" allowProjectRoot/>
        <div className="imp-tip">将移动到：<b>{tgtPath}</b></div>
      </div>
    </div>
  </DialogShell>;
}
