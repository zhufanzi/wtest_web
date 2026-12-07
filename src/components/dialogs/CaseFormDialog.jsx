import React from 'react';
import { TextField, Input, TextArea, Select, ListBox, ListBoxItem, Label, Button, FieldError } from '@heroui/react';
import DialogShell from './DialogShell.jsx';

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

export default function CaseFormDialog({dialog,actions}){
  const init=dialog.case||{};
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
    if(dialog.onSave)dialog.onSave(form);
  };

  const field=(k,label,opts={})=>{
    const {placeholder,...rest}=opts;
    return <TextField key={k} value={form[k]} onChange={v=>set(k,v)} className="cf-field" {...rest}>
      <Label>{label}</Label>
      <Input placeholder={placeholder||`请输入${label}`}/>
    </TextField>;
  };
  const area=(k,label,rows,placeholder,full=true)=><div className={full?'cf-full':'cf-field'} key={k}>
    <TextField value={form[k]} onChange={v=>set(k,v)} className="cf-field">
      <Label>{label}</Label>
      <TextArea rows={rows} placeholder={placeholder||`请输入${label}`}/>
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
