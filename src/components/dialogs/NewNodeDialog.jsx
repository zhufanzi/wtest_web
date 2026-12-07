import React from 'react';
import { TextField, Input, Select, ListBox, ListBoxItem, Label } from '@heroui/react';
import DialogShell, { DialogButton } from './DialogShell.jsx';

export default function NewNodeDialog({dialog,actions}){
  const sel=dialog.sel||{type:'all'};
  const options=[];
  if(sel.type==='all'||sel.type==='project') options.push({id:'platform',label:'目录'});
  if(sel.type==='platform') options.push({id:'version',label:'子目录'},{id:'file',label:'用例文件（CSV）'});
  if(sel.type==='version') options.push({id:'file',label:'用例文件（CSV）'});
  if(sel.type==='file') options.push({id:'file',label:'用例文件（CSV）'});
  const [kind,setKind]=React.useState(options[0]?.id||'platform');
  const [name,setName]=React.useState('');

  const submit=()=>{
    const n=String(name||'').trim(); if(!n){ actions.toast('名称不能为空','warning'); return; }
    actions.closeDialog();
    if(kind==='platform') actions.addPlatform(sel.prid,n);
    else if(kind==='version') actions.addVersion(sel.prid,sel.pid,n);
    else actions.addFile(sel.prid,sel.pid,sel.vid||null,n);
  };

  return <DialogShell
    title={dialog.title||'新建'}
    footer={<>
      <DialogButton onPress={actions.closeDialog}>取消</DialogButton>
      <DialogButton variant="primary" onPress={submit}>创建</DialogButton>
    </>}
  >
    <div style={{display:'grid',gap:14,padding:'2px 0'}}>
      <Select selectedKey={kind} onSelectionChange={k=>setKind(String(k))}>
        <Label>类型</Label>
        <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
        <Select.Popover><ListBox>{options.map(o=><ListBoxItem key={o.id} id={o.id}>{o.label}</ListBoxItem>)}</ListBox></Select.Popover>
      </Select>
      <TextField value={name} onChange={setName} isRequired>
        <Label>名称</Label>
        <Input placeholder="请输入名称"/>
      </TextField>
    </div>
  </DialogShell>;
}
