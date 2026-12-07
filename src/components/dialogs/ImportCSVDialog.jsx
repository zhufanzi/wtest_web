import React from 'react';
import { Button, Select, ListBox, ListBoxItem, TextField, Input, Label } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import DialogShell, { DialogButton } from './DialogShell.jsx';
import PathCascader from './PathCascader.jsx';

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
    const v=(p&&vid)?((p.versions||[]).find(x=>x.id===vid)||null):null;
    const parts=[pr.name]; if(p) parts.push(p.name); if(v) parts.push(v.name);
    return {prid,pid,vid,pr,p,v,path:parts.join(' / ')};
  },[dirValue,domain.projects]);

  const submit=async()=>{
    if(!project){ actions.toast('请选择归属项目','warning'); return; }
    if(!dir||dir.prid!==project.id){ actions.toast('请在多级选择器中指定导入目录','warning'); return; }
    const targetFiles=dir.v?(dir.v.files||[]):dir.p?(dir.p.files||[]):(project.files||[]);
    const names=single?[String(fileName||'').trim()||defName]:csvs.map(f=>f.name.replace(/\.csv$/i,''));
    const dups=names.filter(n=>targetFiles.some(x=>x.name===n));
    const proceed=async()=>{
      actions.closeAllDialogs();
      const result=await actions.importFiles({
        csvs,contents,
        projectName:project.name,
        platformName:dir.p?dir.p.name:'',
        versionName:dir.v?dir.v.name:'',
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
        <Select selectedKey={projId} onSelectionChange={changeProject} isDisabled={!domain.projects.length}>
          <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
          <Select.Popover>
            <ListBox>
              {domain.projects.map(p=><ListBoxItem key={p.id} id={p.id}>{p.name}</ListBoxItem>)}
            </ListBox>
          </Select.Popover>
        </Select>
      </div>
      {!domain.projects.length&&<div className="imp-tip">暂无项目，请先在左侧树中新建项目。</div>}

      <div style={{display:'grid',gap:6}}>
        <div className="imp-label">导入目录（逐级选择：项目 → 目录 → 子目录，可停在项目根级）</div>
        <PathCascader projects={domain.projects} value={dirValue} onChange={setDirValue} depth="dir" allowProjectRoot/>
        <div className="imp-tip">将导入到：<b>{dir?dir.path:'—'}</b></div>
      </div>

      {single&&<TextField value={fileName} onChange={setFileName}>
        <Label>文件名字</Label>
        <Input placeholder="导入后以此名称创建用例文件"/>
      </TextField>}
      {!single&&<div className="imp-tip">将把所选 {csvs.length} 个文件分别作为独立测试用例文件导入（以各自文件名命名，重名时提示是否覆盖）。</div>}
    </div>
  </DialogShell>;
}
