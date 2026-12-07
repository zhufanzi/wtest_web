import React from 'react';
import { Button, Chip } from '@heroui/react';
import DialogShell from './DialogShell.jsx';
import { trashLoad } from '../../lib/persist.js';

const KIND_LABEL={case:'用例',cases:'批量用例',node:'树节点'};
const NODE_TYPE={project:'项目',platform:'目录',version:'子目录',file:'用例文件'};

function fmtTime(ms){
  if(!ms) return '';
  const d=new Date(ms), p=n=>String(n).padStart(2,'0');
  return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
}

export default function TrashDialog({dialog,actions}){
  const [list,setList]=React.useState(()=>trashLoad());
  const refresh=()=>setList(trashLoad());

  const restore=async e=>{
    await actions.restoreTrashEntry(e);
    refresh();
  };
  const remove=e=>{
    actions.confirm('彻底删除','确定彻底删除「'+(e.name||'该条目')+'」？此操作不可恢复。',()=>{
      actions.removeTrashEntry(e.id);
      refresh();
    });
  };
  const clear=()=>{
    actions.confirm('清空回收站','确定清空全部 '+list.length+' 条记录？此操作不可恢复。',()=>{
      actions.clearTrash();
      refresh();
    });
  };

  const label=e=>e.kind==='node'?((NODE_TYPE[e.type]||'节点')+'：'+(e.name||'')):(e.name||KIND_LABEL[e.kind]||'条目');

  return <DialogShell title="回收站" maxWidth={620} className="trash-dialog"
    footer={<>
      <span className="trash-hint">删除的用例与目录会保留最近 50 条</span>
      <Button size="sm" variant="ghost" isDisabled={!list.length} onPress={clear}>清空回收站</Button>
      <Button size="sm" variant="secondary" onPress={actions.closeDialog}>关闭</Button>
    </>}>
    {list.length===0
      ? <div className="trash-empty">回收站是空的</div>
      : <div className="trash-list">
          {list.map(e=><div key={e.id} className="trash-item">
            <Chip size="sm" variant="soft" color={e.kind==='node'?'warning':'default'}>
              {e.kind==='node'?(NODE_TYPE[e.type]||'节点'):KIND_LABEL[e.kind]||'条目'}
            </Chip>
            <span className="trash-name" title={label(e)}>{label(e)}</span>
            <span className="trash-time">{fmtTime(e.time)}</span>
            <Button size="sm" variant="primary" onPress={()=>restore(e)}>恢复</Button>
            <Button size="sm" variant="danger-soft" onPress={()=>remove(e)}>彻底删除</Button>
          </div>)}
        </div>}
  </DialogShell>;
}
