import React from 'react';
import DialogShell, { DialogButton } from './DialogShell.jsx';

export default function ConfirmDialog({dialog,actions}){
  return <DialogShell
    title={dialog.title||'请确认'}
    size="sm"
    footer={<>
      <DialogButton onPress={()=>{actions.closeDialog();if(dialog.onCancel)dialog.onCancel();}}>取消</DialogButton>
      <DialogButton variant="primary" onPress={()=>{actions.closeDialog();if(dialog.onYes)dialog.onYes();}}>确定</DialogButton>
    </>}
  >
    <div style={{whiteSpace:'pre-wrap',fontSize:13,color:'#334155',lineHeight:1.75}}>{dialog.message}</div>
  </DialogShell>;
}
