import React from 'react';
import { Button, Select, ListBox, ListBoxItem, Chip } from '@heroui/react';
import DialogShell, { DialogButton } from './DialogShell.jsx';

const clip=(s,max)=>{const v=String(s==null?'':s);return v.length>max?v.slice(0,max)+'…':v;};

export default function ImportResultDialog({dialog,actions}){
  const result=dialog.result||{};
  const diffs=result.diffs||[];
  const rows=[];
  diffs.forEach((d,di)=>{
    d.added.forEach(name=>rows.push({file:d.display||d.rel||('文件'+(di+1)),type:'新增',name,fields:null}));
    d.removed.forEach(name=>rows.push({file:d.display||d.rel||('文件'+(di+1)),type:'删除',name,fields:null}));
    d.changed.forEach(x=>rows.push({file:d.display||d.rel||('文件'+(di+1)),type:'修改',name:x.name,fields:x.fields}));
  });
  const [page,setPage]=React.useState(1);
  const [size,setSize]=React.useState(20);
  const pages=Math.max(1,Math.ceil(rows.length/size));
  const cur=Math.min(Math.max(1,page),pages);
  const slice=rows.slice((cur-1)*size,cur*size);

  const footer=<>
    <div className="import-pager">
      <Button size="sm" variant="ghost" isDisabled={cur<=1} onPress={()=>setPage(p=>p-1)}>‹ 上一页</Button>
      <span className="import-pager-info">第 {cur} / {pages} 页 · 共 {rows.length} 条改动</span>
      <Button size="sm" variant="ghost" isDisabled={cur>=pages} onPress={()=>setPage(p=>p+1)}>下一页 ›</Button>
      <Select aria-label="每页条数" selectedKey={String(size)} onSelectionChange={k=>{setSize(Number(k));setPage(1);}} className="import-pager-size">
        <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
        <Select.Popover><ListBox>
          {[10,20,50,100].map(n=><ListBoxItem key={n} id={String(n)}>{n} 条/页</ListBoxItem>)}
        </ListBox></Select.Popover>
      </Select>
    </div>
    <span style={{flex:1}}/>
    <DialogButton variant="primary" onPress={actions.closeDialog}>关闭</DialogButton>
  </>;

  // 对比结果里的单行文本较短，4xl(896px) 会留下大片空白；收到 2xl(672px) 提升阅读密度。
  return <DialogShell title={dialog.title||'导入覆盖对比'} footer={footer} size="2xl" height="min(80vh,760px)" className="import-result-dialog">
    <div style={{display:'flex',flexDirection:'column',height:'100%',minHeight:0}}>
      <div style={{flex:'0 0 auto',marginBottom:10}}>
        <div style={{fontSize:13,color:'#334155',lineHeight:1.7,marginBottom:10}}>{result.summary||''}</div>
        {!diffs.length&&<div style={{padding:14,borderRadius:10,background:'rgba(52,199,89,.08)',fontSize:13}}>
          ✅ 本次导入未覆盖已有文件，全部为新增内容（{result.newCount||0} 个文件）。
        </div>}
        {diffs.map((d,i)=>{
          const fields=d.changed.reduce((n,x)=>n+x.fields.length,0);
          return <div key={i} style={{marginBottom:6,border:'1px solid rgba(0,0,0,.09)',borderRadius:10,padding:10,background:'rgba(255,255,255,.6)'}}>
            <div style={{fontWeight:700,wordBreak:'break-all',fontSize:13}}>📄 {d.display||d.rel}</div>
            <div style={{display:'flex',gap:6,marginTop:6,flexWrap:'wrap'}}>
              <Chip size="sm" color="success" variant="soft">新增 {d.added.length}</Chip>
              <Chip size="sm" color="danger" variant="soft">删除 {d.removed.length}</Chip>
              <Chip size="sm" color="warning" variant="soft">修改 {d.changed.length}</Chip>
              <Chip size="sm" variant="soft">{fields} 处字段变化</Chip>
            </div>
            {!d.added.length&&!d.removed.length&&!d.changed.length&&<div style={{fontSize:12,color:'#86868b',marginTop:6}}>内容与导入前一致，无改动。</div>}
          </div>;
        })}
      </div>
      <div style={{flex:1,minHeight:0,overflow:'auto',borderTop:'1px solid rgba(0,0,0,.08)',paddingTop:8}}>
        {!rows.length&&<div style={{fontSize:12,color:'#86868b',padding:12}}>暂无改动明细。</div>}
        {(()=>{
          let lastFile=null;
          return slice.map((r,i)=>{
            const head=r.file!==lastFile; lastFile=r.file;
            return <React.Fragment key={i}>
              {head&&<div style={{margin:'4px 0 6px',fontWeight:600,color:'#6b7280',fontSize:12}}>📄 {r.file}</div>}
              {r.type==='修改'
                ? <div style={{marginBottom:6,padding:'6px 8px',borderRadius:8,background:'rgba(0,122,255,.06)'}}>
                    <b style={{fontSize:13}}>{r.name}</b>
                    {r.fields.map((f,fi)=><div key={fi} style={{fontSize:12,color:'#334155',marginTop:3}}>
                      <b>{f.label}</b>：
                      <span style={{color:'#e5484d',textDecoration:'line-through'}}>{clip(f.old,120)}</span>
                      {' → '}
                      <span style={{color:'#1a9b50'}}>{clip(f.new,120)}</span>
                    </div>)}
                  </div>
                : <div style={{marginBottom:6,padding:'6px 8px',borderRadius:8,background:r.type==='新增'?'rgba(52,199,89,.09)':'rgba(255,59,48,.09)',fontSize:13}}>
                    <Chip size="sm" color={r.type==='新增'?'success':'danger'} variant="soft">{r.type}</Chip> <b>{r.name}</b>
                  </div>}
            </React.Fragment>;
          });
        })()}
      </div>
    </div>
  </DialogShell>;
}
