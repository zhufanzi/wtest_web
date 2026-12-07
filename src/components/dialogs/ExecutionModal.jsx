import React from 'react';
import ReactDOM from 'react-dom';
import { Button, Select, ListBox, ListBoxItem, TextField, TextArea } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import { selectView } from '../../app/selectors.js';
import { STATUS_OPTS } from '../../lib/constants.js';
import { padNo } from '../../lib/csv.js';
import { rowKey } from '../../lib/model.js';
import DialogShell from './DialogShell.jsx';

function ExecBox({text,tall}){
  return <div className={'exec-box'+(tall?' tall':'')}>{text||'—'}</div>;
}

export default function ExecutionModal({dialog,actions}){
  const {domain,ui,uiDispatch}=useApp();
  const row=dialog.row;
  const c=row?.c||{};
  const currentKey=row?rowKey(row):'';
  // 打开弹窗时固定一份遍历列表：切换用例 O(1)，且不受执行结果写入（状态筛选）影响
  const navRef=React.useRef(null);
  if(!navRef.current){
    const list=selectView(domain,ui);
    navRef.current={rows:list,index:list.findIndex(x=>rowKey(x)===rowKey(row))};
  }
  const nav=navRef.current;
  const idx=nav.index;
  const hasPrev=idx>0;
  const hasNext=idx>=0&&idx<nav.rows.length-1;

  const initStatus=c.status==='未执行'||!c.status?'通过':c.status;
  // 切换用例时在渲染期重置草稿，组件不卸载 → 无闪回、无二次提交
  const [draft,setDraft]=React.useState(()=>({key:currentKey,status:initStatus,note:c.note||''}));
  if(draft.key!==currentKey) setDraft({key:currentKey,status:initStatus,note:c.note||''});
  const status=draft.status;
  const note=draft.note;
  const setStatus=React.useCallback(v=>setDraft(d=>({...d,status:v})),[]);
  const setNote=React.useCallback(fn=>setDraft(d=>({...d,note:typeof fn==='function'?fn(d.note):fn})),[]);
  const [lightbox,setLightbox]=React.useState(null);
  const fileRef=React.useRef(null);
  const swapRef=React.useRef(null);
  const prevKeyRef=React.useRef(currentKey);

  const assetUrl=name=>'/api/asset?path='+actions.execAssetRel(row,name);
  const refs=React.useMemo(()=>{
    const re=/!\[[^\]]*\]\((_assets\/[^)\s]+)\)/g, out=[]; let m;
    while((m=re.exec(note||''))) out.push(m[1].slice('_assets/'.length));
    return out;
  },[note]);

  // 切换用例时只做一层合成层淡入（160ms），不再重建弹窗与毛玻璃背景
  React.useEffect(()=>{
    if(prevKeyRef.current===currentKey) return;
    prevKeyRef.current=currentKey;
    const el=swapRef.current;
    if(!el||typeof el.animate!=='function') return;
    if(typeof window!=='undefined'&&window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate(
      [{opacity:.35,transform:'translate3d(0,5px,0)'},{opacity:1,transform:'translate3d(0,0,0)'}],
      {duration:160,easing:'cubic-bezier(.32,.72,.35,1)'}
    );
  },[currentKey]);

  const appendImage=async file=>{
    const name=await actions.uploadExecImage(row,file);
    if(!name)return;
    setNote(prev=>(prev?prev.replace(/\s+$/,'')+'\n':'')+'![img](_assets/'+name+')');
  };
  const onPaste=e=>{
    const items=e.clipboardData&&e.clipboardData.items; if(!items)return;
    for(let i=0;i<items.length;i++){
      const it=items[i];
      if(it.type&&it.type.indexOf('image/')===0){
        e.preventDefault();
        const f=it.getAsFile(); if(f)appendImage(f);
        return;
      }
    }
  };

  const goto=next=>{
    actions.saveExec(row,status,note);
    const ni=idx+(next?1:-1);
    if(ni<0||ni>=nav.rows.length){ actions.closeDialog(); return; }
    const target=nav.rows[ni];
    nav.index=ni;
    const page=Math.floor(ni/ui.pageSize)+1;
    if(page!==ui.page)uiDispatch({type:'SET_PAGE',page});
    setLightbox(null);
    // 复用同一个弹窗实例（保持 id 不变），只替换数据，避免整窗重播入场动画
    actions.patchDialog({title:'执行用例 '+target.c.name,row:target});
  };

  const removeCase=()=>{
    actions.confirm('删除用例','确定删除该用例「'+c.name+'」？此操作不可恢复。',()=>{
      actions.closeDialog();
      actions.deleteCaseNow(row);
    });
  };

  const removeImage=name=>{
    setNote(prev=>prev.split('\n').filter(line=>line.indexOf('](_assets/'+name+')')<0).join('\n'));
    fetch('/api/asset?path='+actions.execAssetRel(row,name),{method:'DELETE'}).catch(()=>{});
  };

  // 统计跟随当前选择，实时反馈（未保存也立刻可见）
  const execCnt=(status&&status!=='未执行')?1:0;
  const lastExec=c.executedAt?new Date(c.executedAt).toLocaleString('zh-CN',{hour12:false}):null;

  const title='执行用例 '+c.name+(padNo(c.no)?' ['+padNo(c.no)+']':'');

  return <DialogShell title={title} maxWidth={880} className="exec-dialog">
    <div className="exec-swap" ref={swapRef}>
    <div className="exec-wrap">
      <div className="exec-field">
        <div className="exec-label">前置条件</div>
        <ExecBox text={c.precondition}/>
      </div>

      <div className="exec-row">
        <div className="exec-col steps">
          <div className="exec-label">步骤</div>
          <ExecBox text={c.steps} tall/>
        </div>
        <div className="exec-col expected">
          <div className="exec-label">预期</div>
          <ExecBox text={c.expected} tall/>
        </div>
        <div className="exec-col status">
          <div className="exec-label">测试结果</div>
          <Select aria-label="测试结果" selectedKey={status} onSelectionChange={k=>setStatus(String(k))} style={{width:'100%'}}>
            <Select.Trigger style={{minHeight:34}}><Select.Value/><Select.Indicator/></Select.Trigger>
            <Select.Popover><ListBox>{STATUS_OPTS.map(s=><ListBoxItem key={s} id={s}>{s}</ListBoxItem>)}</ListBox></Select.Popover>
          </Select>
        </div>
        <div className="exec-col note">
          <div className="exec-label">实际情况</div>
          <div className="exec-note">
            <TextField value={note} onChange={setNote} aria-label="实际情况">
              <TextArea rows={3} onPaste={onPaste} placeholder="记录实际结果；支持 Ctrl+V 粘贴截图"/>
            </TextField>
            {/* 上传按钮：用矢量图标替代 emoji（📎 在部分系统会被渲染成灰块，且在深色底上不可控） */}
            <Button isIconOnly size="sm" variant="secondary" aria-label="上传图片" title="上传图片"
              className="exec-clip" onPress={()=>fileRef.current?.click()}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <path d="M7 8l5-5 5 5"/>
                <path d="M12 3v12"/>
              </svg>
            </Button>
          </div>
        </div>
      </div>

      {refs.length>0&&<div className="exec-thumbs">
        {refs.map((name,i)=><div key={name+i} className="exec-thumb">
          <img src={assetUrl(name)} alt={'截图'+(i+1)} onClick={()=>setLightbox(assetUrl(name))}/>
          <Button isIconOnly size="sm" variant="danger" className="exec-thumb-x" aria-label="移除"
            onPress={()=>removeImage(name)}>×</Button>
        </div>)}
      </div>}

      <div className="exec-actions">
        {hasPrev&&<Button size="sm" variant="ghost" onPress={()=>goto(false)}>上一个</Button>}
        <Button size="sm" variant="primary" onPress={()=>{actions.saveExec(row,status,note);actions.toast('执行结果已保存','success');}}>保存</Button>
        {hasNext&&<Button size="sm" variant="outline" onPress={()=>goto(true)}>下一个</Button>}
        <Button size="sm" variant="danger-soft" onPress={removeCase}>删除</Button>
        <input ref={fileRef} type="file" accept="image/*" multiple style={{display:'none'}} onChange={e=>{
          Array.from(e.target.files||[]).forEach(appendImage); e.target.value='';
        }}/>
      </div>

    </div>
    </div>

    {lightbox&&ReactDOM.createPortal(<div className="img-lightbox" onClick={()=>setLightbox(null)}>
      <img src={lightbox} alt="预览"/>
    </div>,document.body)}
  </DialogShell>;
}
