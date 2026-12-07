import React from 'react';
import { TextField, Input, Label } from '@heroui/react';
import DialogShell, { DialogButton } from './DialogShell.jsx';

export default function PromptDialog({dialog,actions}){
  const [value,setValue]=React.useState(dialog.def||'');
  const ok=()=>{
    if(!value.trim()){ actions.toast('名称不能为空','warning'); return; }
    actions.closeDialog();
    if(dialog.onOk)dialog.onOk(value.trim());
  };
  return <DialogShell
    title={dialog.title||'请输入'}
    size="sm"
    footer={<>
      <DialogButton onPress={actions.closeDialog}>取消</DialogButton>
      <DialogButton variant="primary" onPress={ok}>确定</DialogButton>
    </>}
  >
    <TextField value={value} onChange={setValue} autoFocus>
      <Label>{dialog.label||'名称'}</Label>
      <Input placeholder="请输入名称"/>
    </TextField>
  </DialogShell>;
}
