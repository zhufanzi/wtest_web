import React from 'react';
import { ListBoxItem } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import DialogShell, { DialogButton } from './DialogShell.jsx';
import SelectField from './SelectField.jsx';
import { countView, selName, totalCount } from '../../app/selectors.js';

const KIND_OPTS=[
  {id:'view',label:'当前用例文档（CSV）'},
  {id:'zip',label:'项目压缩包（ZIP，保留目录层级）'},
  {id:'json',label:'备份 JSON（全量数据）'},
];

function countFiles(pr){
  let n=(pr.files||[]).length;
  (pr.platforms||[]).forEach(p=>{n+=(p.files||[]).length;(p.versions||[]).forEach(v=>n+=v.files.length);});
  return n;
}

export default function ExportDialog({dialog,actions}){
  const {domain,ui}=useApp();
  const curPr=(ui.currentSel.type!=='all'&&ui.currentSel.prid)
    ? domain.projects.find(p=>p.id===ui.currentSel.prid)||null : null;

  const [kind,setKind]=React.useState('view');
  const [viewScope,setViewScope]=React.useState('current');
  const [zipScope,setZipScope]=React.useState(curPr?curPr.id:'__ALL__');

  // 只计数、不建数组：8335 条用例下也能即时打开
  const viewCount=React.useMemo(()=>countView(domain,ui),
    [domain,ui.currentSel,ui.search,ui.priFilter,ui.stFilter]);
  const total=React.useMemo(()=>totalCount(domain),[domain]);
  const allCount=total;
  const curName=React.useMemo(()=>selName(domain,ui.currentSel)||'当前视图',[domain,ui.currentSel]);

  const zipProjects=zipScope==='__ALL__'?domain.projects:(domain.projects.filter(p=>p.id===zipScope));
  const zipFiles=zipProjects.reduce((n,p)=>n+countFiles(p),0);

  const summary=kind==='view'
    ? (viewScope==='all'
        ? `将导出全部项目的 ${allCount} 条用例为 CSV（忽略当前筛选条件）。`
        : `将导出「${curName}」下的 ${viewCount} 条用例为 CSV（含当前搜索与筛选条件）。`)
    : kind==='zip'
      ? `将打包 ${zipProjects.length} 个项目的 ${zipFiles} 个用例文件，保留「项目 / 目录 / 子目录 / 文件」层级。`
      : `将导出全部 ${domain.projects.length} 个项目的 ${total} 条用例为 JSON，可用于备份或迁移到其它设备。`;

  const empty=kind==='view'?(viewScope==='all'?allCount===0:viewCount===0)
    :kind==='zip'?zipFiles===0:total===0;

  const run=()=>{
    if(empty){ actions.toast('所选范围没有可导出的数据','warning'); return; }
    if(kind==='view') actions.doExportView(viewScope);
    else if(kind==='zip') actions.doExportProjects(zipScope);
    else actions.doBackup();
  };

  return <DialogShell
    title={dialog.title||'导出'}
    backdrop="flat"
    maxWidth={560}
    scroll="outside"
    footer={<>
      <DialogButton onPress={actions.closeDialog}>取消</DialogButton>
      <DialogButton variant="primary" onPress={run} isDisabled={empty}>导出</DialogButton>
    </>}
  >
    <div style={{display:'grid',gap:14,padding:'2px 0'}}>
      <SelectField label="导出内容" selectedKey={kind} onSelectionChange={k=>setKind(String(k))}>
        {KIND_OPTS.map(o=><ListBoxItem key={o.id} id={o.id}>{o.label}</ListBoxItem>)}
      </SelectField>

      {kind==='view'&&<SelectField label="导出范围" selectedKey={viewScope} onSelectionChange={k=>setViewScope(String(k))}>
        <ListBoxItem key="current" id="current">{`当前视图：${curName}（${viewCount} 条）`}</ListBoxItem>
        <ListBoxItem key="all" id="all">{`全部项目（${allCount} 条，忽略筛选）`}</ListBoxItem>
      </SelectField>}

      {kind==='zip'&&<SelectField label="导出范围" selectedKey={zipScope} onSelectionChange={k=>setZipScope(String(k))}>
        <ListBoxItem key="__ALL__" id="__ALL__">全部项目（每个项目一个顶层目录）</ListBoxItem>
        {domain.projects.map(pr=><ListBoxItem key={pr.id} id={pr.id}>{`${pr.name}（${countFiles(pr)} 个文件）`}</ListBoxItem>)}
      </SelectField>}

      {kind==='json'&&<div style={{display:'grid',gap:6}}>
        <div style={{fontSize:12,fontWeight:500,color:'#5b6472'}}>导出范围</div>
        <div style={{padding:'8px 10px',border:'1px solid #e4e8ef',borderRadius:9,background:'#f6f7f9',fontSize:13,color:'#5b6472'}}>
          全部数据（{domain.projects.length} 个项目 · {total} 条用例）
        </div>
      </div>}

      <div style={{fontSize:12,lineHeight:1.6,color:'#86868b'}}>{summary}</div>
    </div>
  </DialogShell>;
}
