import React from 'react';
import { Button, Select, ListBox, ListBoxItem, TextField, Input, Label } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import DialogShell, { DialogButton } from './DialogShell.jsx';
import PathCascader from './PathCascader.jsx';
import { findVersion } from '../../lib/model.js';

export default function ImportCSVDialog({dialog,actions}){
  const {domain,ui}=useApp();
  const csvs=dialog.csvs||[];
  const contents=dialog.contents||[];
  const single=csvs.length===1;
  const defName=single?csvs[0].name.replace(/\.csv$/i,''):'';

  const defaultProject=React.useMemo(()=>{
    const sel=ui.currentSel||{};
    if(sel.prid){const pr=domain.projects.find(p=>p.id===sel.prid);if(pr)return pr;}
    return domain.projects[0]||null;
  },[]);

  const [projId,setProjId]=React.useState(defaultProject?.id||'');
  const [fileName,setFileName]=React.useState(defName);
  const project=domain.projects.find(p=>p.id===projId)||null;

  // 新增项目：先在本地记录待创建的项目名，点「确定导入」时才随导入一起创建；取消则不创建
  const NEW_KEY='__new__';
  const [pendingNew,setPendingNew]=React.useState('');
  const [showNewInput,setShowNewInput]=React.useState(false);
  const [newName,setNewName]=React.useState('');
  const isNew=projId===NEW_KEY&&!!pendingNew.trim();
  const DEFAULT_PLATFORM='默认目录';

  const saveNew=()=>{
    const name=String(newName||'').trim();
    if(!name){ actions.toast('请输入项目名称','warning'); return; }
    if(domain.projects.some(p=>p.name===name)){ actions.toast('已存在同名项目，请换一个名称','warning'); return; }
    setPendingNew(name); setProjId(NEW_KEY); setShowNewInput(false);
  };
  const clearNew=()=>{ setPendingNew(''); setNewName(''); setShowNewInput(false); if(projId===NEW_KEY) setProjId(''); };

  // 导入目录：多级联选择（项目 → 目录 → 子目录），编码与 PathCascader 一致
  const defaultDirValue=React.useMemo(()=>{
    const sel=ui.currentSel||{};
    const pr=defaultProject;
    if(!pr) return '';
    if(sel.prid===pr.id&&sel.pid){
      const p=(pr.platforms||[]).find(x=>x.id===sel.pid);
      if(p){
        if(sel.vid&&(p.versions||[]).some(v=>v.id===sel.vid)) return `v:${pr.id}:${p.id}:${sel.vid}`;
        return `p:${pr.id}:${p.id}`;
      }
    }
    const first=pr.platforms&&pr.platforms[0];
    return first?`p:${pr.id}:${first.id}`:`pr:${pr.id}`;
  },[defaultProject,ui.currentSel]);

  const [dirValue,setDirValue]=React.useState(defaultDirValue);

  const changeProject=k=>{
    const id=String(k);
    if(id===NEW_KEY){ // 选择「新增项目」：原地展开名称输入行（已有名称则进入编辑）
      setNewName(pendingNew); setShowNewInput(true);
      if(!pendingNew) setProjId('');
      return;
    }
    setPendingNew(''); setShowNewInput(false);
    setProjId(id);
    const pr=domain.projects.find(p=>p.id===id);
    const first=pr&&pr.platforms&&pr.platforms[0];
    setDirValue(pr?(first?`p:${id}:${first.id}`:`pr:${id}`):'');
  };

  // 解析导入目录
  const dir=React.useMemo(()=>{
    const seg=String(dirValue||'').split(':');
    const kind=seg[0];
    const prid=seg[1]||null;
    const pid=kind==='pr'?null:(seg[2]||null);
    const vid=kind==='v'?(seg[3]||null):null;
    if(!prid) return null;
    const pr=domain.projects.find(x=>x.id===prid);
    if(!pr) return null;
    const p=pid?((pr.platforms||[]).find(x=>x.id===pid)||null):null;
    const v=(p&&vid)?findVersion(domain,prid,pid,vid):null;
    // 逐级取子目录名，支持任意深度（用于完整路径展示与导入时还原层级）
    const vNames=[];
    if(p&&vid){
      let arr=p.versions||[];
      for(const s of String(vid).split('/')){
        const nd=(arr||[]).find(x=>x.id===s); if(!nd) break;
        vNames.push(nd.name); arr=nd.folders;
      }
    }
    const parts=[pr.name]; if(p) parts.push(p.name); vNames.forEach(n=>parts.push(n));
    return {prid,pid,vid,pr,p,v,vNames,path:parts.join(' / ')};
  },[dirValue,domain]);

  // 级联器切换：同步归属项目，避免上方项目选择与级联器不一致
  const onDirChange=React.useCallback((val)=>{
    setDirValue(val);
    const prid=String(val||'').split(':')[1]||null;
    if(prid) setProjId(prev=>prev===prid?prev:prid);
  },[]);

  // 级联器内「＋ 新增」：即时创建项目 / 目录 / 子目录（可任意深度），返回选中值
  const handleCreateDir=React.useCallback((info)=>{
    const r=actions.createImportDir(info);
    if(!r||r.error){ if(r&&r.error) actions.toast(r.error,'warning'); return {error:(r&&r.error)||'创建失败'}; }
    if(info.kind==='project'){
      setPendingNew(''); setShowNewInput(false); setNewName('');
      setProjId(r.prid);
      return {value:`pr:${r.prid}`};
    }
    if(info.kind==='platform') return {value:`p:${r.prid}:${r.pid}`};
    return {value:`v:${r.prid}:${r.pid}:${r.vid}`};
  },[actions]);

  const submit=async()=>{
    if(projId===NEW_KEY){
      if(!pendingNew.trim()){ actions.toast('请先输入并保存新项目名称','warning'); return; }
      if(domain.projects.some(p=>p.name===pendingNew)){ actions.toast('已存在同名项目，请换一个名称','warning'); return; }
    }else{
      if(!project){ actions.toast('请选择归属项目','warning'); return; }
      if(!dir||dir.prid!==project.id){ actions.toast('请在多级选择器中指定导入目录','warning'); return; }
    }
    const targetFiles=isNew?[]:(dir.v?(dir.v.files||[]):dir.p?(dir.p.files||[]):(project.files||[]));
    const names=single?[String(fileName||'').trim()||defName]:csvs.map(f=>f.name.replace(/\.csv$/i,''));
    const dups=names.filter(n=>targetFiles.some(x=>x.name===n));
    const proceed=async()=>{
      actions.closeAllDialogs();
      const result=await actions.importFiles({
        csvs,contents,
        projectName:isNew?pendingNew:project.name,
        platformName:isNew?DEFAULT_PLATFORM:(dir.p?dir.p.name:''),
        versionName:isNew?'':((dir.vNames||[]).join('/')),
        fileNames:names,
      });
      actions.showImportResult(result);
    };
    if(dups.length){
      actions.confirm('同名文件覆盖确认',
        '目标位置已存在同名文件：\n'+dups.join('、')+'\n\n是否覆盖？覆盖将替换该文件的全部用例。',
        proceed);
      return;
    }
    await proceed();
  };

  const footer=<>
    <DialogButton onPress={actions.closeDialog}>取消</DialogButton>
    <DialogButton variant="primary" onPress={submit}>确定导入</DialogButton>
  </>;

  return <DialogShell title={dialog.title||'导入 CSV（选择目录）'} footer={footer} maxWidth={820} scroll="outside">
    <div style={{display:'grid',gap:14,padding:'2px 0'}}>
      <div style={{display:'grid',gap:6}}>
        <div className="imp-label">归属项目</div>
        <Select selectedKey={projId} onSelectionChange={changeProject}>
          <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
          <Select.Popover>
            <ListBox>
              {domain.projects.map(p=><ListBoxItem key={p.id} id={p.id}>{p.name}</ListBoxItem>)}
              <ListBoxItem key={NEW_KEY} id={NEW_KEY}>{pendingNew?`${pendingNew}（新建）`:'＋ 新增项目'}</ListBoxItem>
            </ListBox>
          </Select.Popover>
        </Select>
        {showNewInput&&<div style={{display:'flex',gap:8,alignItems:'center'}}>
          <Input value={newName} onChange={setNewName} placeholder="输入新项目名称" style={{flex:1}}
            onKeyDown={e=>{ if(e.key==='Enter'){ e.preventDefault(); saveNew(); } }}/>
          <DialogButton variant="primary" onPress={saveNew}>保存</DialogButton>
          <DialogButton onPress={()=>setShowNewInput(false)}>取消</DialogButton>
        </div>}
        {projId===NEW_KEY&&pendingNew&&!showNewInput&&<div className="imp-tip">
          将创建新项目「<b>{pendingNew}</b>」，导入后可在左侧树中编辑　<DialogButton onPress={clearNew} title="清除待创建的项目名称">清除</DialogButton>
        </div>}
        {!domain.projects.length&&!isNew&&<div className="imp-tip">暂无项目，可选择「＋ 新增项目」直接创建。</div>}
      </div>

      {isNew?<div style={{display:'grid',gap:6}}>
        <div className="imp-label">导入目录</div>
        <div className="imp-tip">新项目将自动创建目录：<b>{pendingNew} / {DEFAULT_PLATFORM}</b></div>
      </div>:<div style={{display:'grid',gap:6}}>
        <div className="imp-label">导入目录（逐级选择：项目 → 目录 → 子目录，可停在项目根级）</div>
        <PathCascader projects={domain.projects} value={dirValue} onChange={onDirChange} depth="dir" allowProjectRoot onCreate={handleCreateDir}/>
        <div className="imp-tip">将导入到：<b>{dir?dir.path:'—'}</b></div>
      </div>}

      {single&&<TextField value={fileName} onChange={setFileName}>
        <Label>文件名字</Label>
        <Input placeholder="导入后以此名称创建用例文件"/>
      </TextField>}
      {!single&&<div className="imp-tip">将把所选 {csvs.length} 个文件分别作为独立测试用例文件导入（以各自文件名命名，重名时提示是否覆盖）。</div>}
    </div>
  </DialogShell>;
}
