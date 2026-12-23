import React from 'react';
import { TextField, Input, TextArea, Select, ListBox, ListBoxItem, Label, Button, FieldError } from '@heroui/react';
import DialogShell from './DialogShell.jsx';
import PathCascader from './PathCascader.jsx';
import { useApp } from '../../app/AppProvider.jsx';
import { findProject, findPlatform, findFile } from '../../lib/model.js';

const PH = {
  product: '如：趣耕田小程序',
  module: '如：门锁设备',
  req: '需求编号 / 链接',
  scenario: '如：添加门锁',
  name: '一句话说明本次验证点',
  precondition: '如：已登录；账号已绑定 1 台门锁',
  steps: '1. 进入「设备」页\n2. 点击「添加设备」\n3. 输入配对码并提交',
  expected: '填写每步对应的预期结果，如：提示添加成功',
  type: '如：功能测试',
  phase: '如：功能测试阶段',
};

// 位置路径：项目 / 目录 / 子目录... / 用例文件
function locPath(domain,l){
  if(!l) return '—';
  const pr=findProject(domain,l.prid); if(!pr) return '—';
  const parts=[pr.name];
  if(l.pid){
    const p=findPlatform(domain,l.prid,l.pid);
    if(p){
      parts.push(p.name);
      if(l.vid){
        let arr=p.versions||[];
        for(const s of String(l.vid).split('/')){
          const nd=(arr||[]).find(x=>x.id===s); if(!nd) break;
          parts.push(nd.name); arr=nd.folders;
        }
      }
    }
  }
  const f=findFile(domain,l.prid,l.pid||null,l.vid||null,l.fid);
  if(f) parts.push(f.name);
  return parts.join(' / ');
}

export default function CaseFormDialog({dialog,actions}){
  const {domain}=useApp();
  const init=dialog.case||{};
  const loc=dialog.loc||null;
  const [showDir,setShowDir]=React.useState(false);
  const initVal=loc?('f:'+(loc.prid||'')+':'+(loc.pid||'')+':'+(loc.vid||'')+':'+(loc.fid||'')):'';
  const [dirValue,setDirValue]=React.useState(initVal);
  // 目标位置：默认等于当前位置；用户改选目录后解析出新的 {prid,pid,vid,fid}
  const targetLoc=React.useMemo(()=>{
    const seg=String(dirValue||'').split(':');
    if(seg[0]!=='f'||!seg[4]) return loc;
    return {prid:seg[1]||null,pid:seg[2]||null,vid:seg[3]||null,fid:seg[4]};
  },[dirValue,loc]);

  const [form,setForm]=React.useState({
    product:init.product||'',module:init.module||'',req:init.req||'',scenario:init.scenario||'',
    name:init.name||'',precondition:init.precondition||'',steps:init.steps||'',expected:init.expected||'',
    priority:init.priority||'P1',type:init.type||'功能测试',phase:init.phase||'功能测试阶段',
  });
  const [touched,setTouched]=React.useState(false);
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  const nameInvalid=touched && !form.name.trim();

  const save=()=>{
    if(!form.name.trim()){ setTouched(true); actions.toast('用例名称不能为空','warning'); return; }
    actions.closeDialog();
    if(dialog.onSave)dialog.onSave(form,targetLoc);
  };

  const field=(k,label,opts={})=>{
    const {placeholder,...rest}=opts;
    return <TextField key={k} value={form[k]} onChange={v=>set(k,v)} className="cf-field" {...rest}>
      <Label>{label}</Label>
      <Input placeholder={placeholder||('请输入'+label)}/>
    </TextField>;
  };
  const area=(k,label,rows,placeholder,full=true)=><div className={full?'cf-full':'cf-field'} key={k}>
    <TextField value={form[k]} onChange={v=>set(k,v)} className="cf-field">
      <Label>{label}</Label>
      <TextArea rows={rows} placeholder={placeholder||('请输入'+label)}/>
    </TextField>
  </div>;

  return <DialogShell
    title={dialog.editing?'编辑用例':'新增用例'}
    maxWidth={680}
    className="case-form"
    footer={<>
      <Button size="sm" variant="secondary" onPress={actions.closeDialog}>取消</Button>
      <Button size="sm" variant="primary" onPress={save}>确定</Button>
    </>}
  >
    <div className="cf-grid">
      {field('product','所属产品',{placeholder:PH.product})}
      {field('module','所属模块',{placeholder:PH.module})}
      {field('req','相关研发需求',{placeholder:PH.req})}
      {field('scenario','所属场景',{placeholder:PH.scenario})}

      <div className="cf-full">
        <TextField value={form.name} onChange={v=>set('name',v)} className="cf-field" isRequired isInvalid={nameInvalid}>
          <Label>用例名称</Label>
          <Input placeholder={PH.name}/>
          <FieldError>请填写用例名称</FieldError>
        </TextField>
      </div>

      {dialog.editing&&loc&&<>
        <div className="cf-section cf-full">调整目录</div>
        <div className="cf-full" style={{display:'grid',gap:8}}>
          <div className="imp-tip">当前位置：<b>{locPath(domain,loc)}</b></div>
          <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}>
            <Button size="sm" variant="secondary" onPress={()=>setShowDir(v=>!v)}>{showDir?'收起目录选择':'调整目录…'}</Button>
            <span className="imp-tip">将移动到：<b>{locPath(domain,targetLoc)}</b></span>
          </div>
          {showDir&&<PathCascader projects={domain.projects} value={dirValue} onChange={setDirValue} depth="file"/>}
        </div>
      </>}

      <div className="cf-section cf-full">用例内容</div>
      {area('precondition','前置条件',2,PH.precondition)}
      {area('steps','步骤',4,PH.steps,false)}
      {area('expected','预期',4,PH.expected,false)}

      <div className="cf-section cf-full">分类属性</div>
      <div className="cf-row3 cf-full">
        <Select selectedKey={form.priority} onSelectionChange={k=>set('priority',String(k))} className="cf-field">
          <Label>优先级</Label>
          <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
          <Select.Popover><ListBox>{['P0','P1','P2'].map(p=><ListBoxItem key={p} id={p}>{p}</ListBoxItem>)}</ListBox></Select.Popover>
        </Select>
        {field('type','用例类型',{placeholder:PH.type})}
        {field('phase','适用阶段',{placeholder:PH.phase})}
      </div>
    </div>
  </DialogShell>;
}
