import React from 'react';
import { Select, ListBox, ListBoxItem, Label } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import DialogShell, { DialogButton } from './DialogShell.jsx';

export default function ExportZipDialog({dialog,actions}){
  const {domain,ui}=useApp();
  const countFiles=pr=>{
    let n=(pr.files||[]).length;
    (pr.platforms||[]).forEach(p=>{n+=(p.files||[]).length;(p.versions||[]).forEach(v=>n+=v.files.length);});
    return n;
  };
  const curPr=(ui.currentSel.type!=='all'&&ui.currentSel.prid)?domain.projects.find(p=>p.id===ui.currentSel.prid):null;
  const [value,setValue]=React.useState(curPr?curPr.id:'__ALL__');
  return <DialogShell
    title={dialog.title||'导出项目压缩包'}
    footer={<>
      <DialogButton onPress={actions.closeDialog}>取消</DialogButton>
      <DialogButton variant="primary" onPress={()=>actions.doExportProjects(value)}>导出</DialogButton>
    </>}
  >
    <div style={{display:'grid',gap:10,padding:'2px 0'}}>
      <Select selectedKey={value} onSelectionChange={k=>setValue(String(k))}>
        <Label>选择要导出的项目</Label>
        <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
        <Select.Popover><ListBox>
          <ListBoxItem key="__ALL__" id="__ALL__">全部项目（每个项目一个顶层目录）</ListBoxItem>
          {domain.projects.map(pr=><ListBoxItem key={pr.id} id={pr.id}>{pr.name}（{countFiles(pr)} 个文件）</ListBoxItem>)}
        </ListBox></Select.Popover>
      </Select>
      <div style={{fontSize:12,color:'#86868b'}}>压缩包内保留「项目 / 目录 / 子目录 / 文件」层级；CSV 表头与「导出当前用例文档」一致（精简 12 列）。</div>
    </div>
  </DialogShell>;
}
