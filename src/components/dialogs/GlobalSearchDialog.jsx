import React from 'react';
import { Button, Chip, Input } from '@heroui/react';
import DialogShell from './DialogShell.jsx';
import { useApp } from '../../app/AppProvider.jsx';
import { collectCases } from '../../lib/model.js';
import { padNo } from '../../lib/csv.js';
import { PriorityBadge, StatusBadge } from '../common/Badges.jsx';
import { IconSearch } from '../common/Icons.jsx';

const MAX=100;

/* 全局搜索：跨所有项目检索用例，点击结果直接跳到所在文件并带筛选落地。 */
export default function GlobalSearchDialog({dialog,actions}){
  const {domain}=useApp();
  const [q,setQ]=React.useState('');

  const results=React.useMemo(()=>{
    const kw=q.trim().toLowerCase();
    if(!kw) return [];
    const rows=collectCases(domain,{type:'all'});
    const out=[];
    for(const x of rows){
      const c=x.c;
      const hay=(c.name+' '+c.steps+' '+c.expected+' '+c.module+' '+c.scenario+' '+(c.req||'')+' '+(c.no||'')).toLowerCase();
      if(hay.includes(kw)){
        out.push(x);
        if(out.length>=MAX) break;
      }
    }
    return out;
  },[domain,q]);

  const jump=x=>{
    actions.jumpToSearchResult({prid:x.prid,pid:x.pid,vid:x.vid,fid:x.fid},q.trim());
  };

  return <DialogShell title="全局搜索" maxWidth={720} className="gsearch-dialog"
    footer={<>
      <span className="gsearch-hint">回车跳转第一条 · 共 {results.length}{results.length>=MAX?'+':''} 条结果</span>
      <Button size="sm" variant="secondary" onPress={actions.closeDialog}>关闭</Button>
    </>}>
    <div className="gsearch-input" style={{position:'relative',marginBottom:10}}>
      <IconSearch size={18} style={{position:'absolute',left:8,top:'50%',transform:'translateY(-50%)',color:'#a0a0b1',pointerEvents:'none'}}/>
      <Input size="sm" autoFocus placeholder="搜索所有项目的用例名称 / 步骤 / 预期 / 模块 / 场景 / 需求…"
        value={q} onChange={e=>setQ(e.target.value)}
        onKeyDown={e=>{ if(e.key==='Enter'&&results.length) jump(results[0]); }}
        style={{width:'100%',paddingLeft:32}}/>
    </div>
    <div className="gsearch-list">
      {!q.trim()&&<div className="gsearch-empty">输入关键词开始搜索</div>}
      {q.trim()&&!results.length&&<div className="gsearch-empty">没有匹配的用例</div>}
      {results.map(x=>{
        const c=x.c;
        return <div key={x.prid+'|'+(x.pid||'')+'|'+(x.vid||'')+'|'+x.fid+'|'+c.id}
          className="gsearch-item" onClick={()=>jump(x)} title="点击跳转到该用例所在文件">
          <span className="gsearch-no">{padNo(c.no)}</span>
          <PriorityBadge priority={c.priority}/>
          <StatusBadge status={c.status}/>
          <span className="gsearch-name">{c.name}</span>
          {c.module&&<Chip size="sm" variant="soft">{c.module}</Chip>}
          {c.scenario&&<Chip size="sm" variant="soft" color="accent">{c.scenario}</Chip>}
        </div>;
      })}
    </div>
  </DialogShell>;
}
