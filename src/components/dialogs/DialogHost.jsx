import React from 'react';
import { useDialogs } from '../../app/AppProvider.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import PromptDialog from './PromptDialog.jsx';
import CaseFormDialog from './CaseFormDialog.jsx';
import NewNodeDialog from './NewNodeDialog.jsx';
import ImportCSVDialog from './ImportCSVDialog.jsx';
import ExportZipDialog from './ExportZipDialog.jsx';
import ExportDialog from './ExportDialog.jsx';
import ImportDialog from './ImportDialog.jsx';
import NewItemDialog from './NewItemDialog.jsx';
import ImportResultDialog from './ImportResultDialog.jsx';
import ExecutionModal from './ExecutionModal.jsx';
import TrashDialog from './TrashDialog.jsx';
import MoveCasesDialog from './MoveCasesDialog.jsx';
import EditFileDialog from './EditFileDialog.jsx';
import GlobalSearchDialog from './GlobalSearchDialog.jsx';
import AccountDialog from './AccountDialog.jsx';
import ApiKeyDialog from './ApiKeyDialog.jsx';
import AiDialog from './AiDialog.jsx';

export default function DialogHost({actions}){
  const dialogs=useDialogs();
  const has=dialogs.length>0;
  // 标记「当前有弹窗」：页面级拖拽遮罩据此避让，避免关窗后遮罩残留
  React.useEffect(()=>{
    document.body.dataset.dialogOpen = has?'1':'';
    if(has) window.dispatchEvent(new Event('tc:drag-off'));
  },[has]);
  if(!has) return null;
  const d=dialogs[dialogs.length-1];
  switch(d.kind){
    case 'profile':
    case 'password': return <AccountDialog key={d.id} dialog={d} actions={actions}/>;
    case 'apiKey': return <ApiKeyDialog key={d.id} dialog={d} actions={actions}/>;
    case 'ai': return <AiDialog key={d.id} dialog={d} actions={actions}/>;
    case 'confirm': return <ConfirmDialog key={d.id} dialog={d} actions={actions}/>;
    case 'prompt': return <PromptDialog key={d.id} dialog={d} actions={actions}/>;
    case 'caseForm': return <CaseFormDialog key={d.id} dialog={d} actions={actions}/>;
    case 'newNode': return <NewNodeDialog key={d.id} dialog={d} actions={actions}/>;
    case 'importCSV': return <ImportCSVDialog key={d.id} dialog={d} actions={actions}/>;
    case 'exportZip': return <ExportZipDialog key={d.id} dialog={d} actions={actions}/>;
    case 'import': return <ImportDialog key={d.id} dialog={d} actions={actions}/>;
    case 'export': return <ExportDialog key={d.id} dialog={d} actions={actions}/>;
    case 'newItem': return <NewItemDialog key={d.id} dialog={d} actions={actions}/>;
    case 'importResult': return <ImportResultDialog key={d.id} dialog={d} actions={actions}/>;
    case 'execution': return <ExecutionModal key={d.id} dialog={d} actions={actions}/>;
    case 'trash': return <TrashDialog key={d.id} dialog={d} actions={actions}/>;
    case 'moveCases': return <MoveCasesDialog key={d.id} dialog={d} actions={actions}/>;
    case 'editFile': return <EditFileDialog key={d.id} dialog={d} actions={actions}/>;
    case 'globalSearch': return <GlobalSearchDialog key={d.id} dialog={d} actions={actions}/>;
    default: return null;
  }
}
