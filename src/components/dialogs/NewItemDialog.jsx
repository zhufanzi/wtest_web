import React from 'react';
import { TextField, Input, Label } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import DialogShell, { DialogButton } from './DialogShell.jsx';
import PathCascader from './PathCascader.jsx';
import { IconFolder, IconDoc } from '../common/Icons.jsx';

// 解析当前选中节点：folderKey = 新建文件夹时的默认上级；dirKey = 该节点自身所在目录（用于新建用例文件）
function resolveCtx(domain,sel){
  const s=sel||{type:'all'};
  const home={scene:'all',prid:null,pid:null,vid:null,folderKey:'',dirKey:'',files:[],path:'项目库'};
  if(s.type==='all') return home;
  const pr=domain.projects.find(p=>p.id===s.prid)||null;
  if(!pr) return home;
  if(s.type==='project'){
    return {scene:'project',prid:pr.id,pid:null,vid:null,folderKey:'pr:'+pr.id,dirKey:'pr:'+pr.id,files:pr.files||[],path:pr.name};
  }
  const p=(pr.platforms||[]).find(x=>x.id===s.pid)||null;
  if(!p) return {scene:'project',prid:pr.id,pid:null,vid:null,folderKey:'pr:'+pr.id,dirKey:'pr:'+pr.id,files:pr.files||[],path:pr.name};
  if(s.type==='platform'){
    return {scene:'platform',prid:pr.id,pid:p.id,vid:null,folderKey:`p:${pr.id}:${p.id}`,dirKey:`p:${pr.id}:${p.id}`,files:p.files||[],path:pr.name+' / '+p.name};
  }
  const v=(p.versions||[]).find(x=>x.id===s.vid)||null;
  if(s.type==='version'||!v){
    return {
      scene:'version',prid:pr.id,pid:p.id,vid:v?v.id:null,
      folderKey:`p:${pr.id}:${p.id}`,                       // 子目录不能再嵌套，新建文件夹默认回到所属目录
      dirKey:v?`v:${pr.id}:${p.id}:${v.id}`:`p:${pr.id}:${p.id}`,
      files:v?v.files:[],path:pr.name+' / '+p.name+(v?' / '+v.name:''),
    };
  }
  return {
    scene:'file',
    prid:pr.id,pid:p.id,vid:v?v.id:null,
    folderKey:`p:${pr.id}:${p.id}`,
    dirKey:v?`v:${pr.id}:${p.id}:${v.id}`:`p:${pr.id}:${p.id}`,
    files:v?v.files:[],
    path:pr.name+' / '+p.name+(v?' / '+v.name:''),
    fileId:s.fid,
  };
}

// 由上级目录 key 推导「将新建什么」：不选=项目，项目=目录，目录/子目录=子目录
function resolveTarget(domain,key){
  if(!key) return {kind:'project',prid:null,pid:null,path:'项目库'};
  const seg=String(key).split(':');
  const pr=domain.projects.find(x=>x.id===seg[1])||null;
  if(!pr) return {kind:'project',prid:null,pid:null,path:'项目库'};
  if(seg[0]==='pr') return {kind:'platform',prid:pr.id,pid:null,path:pr.name};
  const p=(pr.platforms||[]).find(x=>x.id===seg[2])||null;
  if(!p) return {kind:'platform',prid:pr.id,pid:null,path:pr.name};
  // 选到子目录：新建的是同级子目录
  let sibling=null;
  if(seg[0]==='v'){
    const v=(p.versions||[]).find(x=>x.id===seg[3])||null;
    sibling=v?v.name:null;
  }
  return {kind:'version',prid:pr.id,pid:p.id,path:pr.name+' / '+p.name,sibling};
}

// 目录 key -> {prid,pid,vid,path}，用于「新建用例文件」时定位落点
function resolveDir(domain,key){
  const seg=String(key||'').split(':');
  const pr=domain.projects.find(x=>x.id===seg[1])||null;
  if(!pr) return null;
  if(seg[0]==='pr') return {prid:pr.id,pid:null,vid:null,path:pr.name};
  const p=(pr.platforms||[]).find(x=>x.id===seg[2])||null;
  if(!p) return {prid:pr.id,pid:null,vid:null,path:pr.name};
  if(seg[0]==='p') return {prid:pr.id,pid:p.id,vid:null,path:pr.name+' / '+p.name};
  const v=(p.versions||[]).find(x=>x.id===seg[3])||null;
  if(!v) return {prid:pr.id,pid:p.id,vid:null,path:pr.name+' / '+p.name};
  return {prid:pr.id,pid:p.id,vid:v.id,path:pr.name+' / '+p.name+' / '+v.name};
}

const FOLDER_LABEL={project:'新建项目',platform:'新建目录',version:'新建子目录'};
const FOLDER_NAME_LABEL={project:'项目名称',platform:'目录名称',version:'子目录名称'};

export default function NewItemDialog({dialog,actions}){
  const {domain,ui}=useApp();
  const ctx=React.useMemo(()=>resolveCtx(domain,ui.currentSel),[domain,ui.currentSel]);

  // 入口可指定直接打开哪个页签：液态新增按钮的「新建用例」走 case
  const [kind,setKind]=React.useState(dialog.tab==='case'?'case':'folder');
  const [name,setName]=React.useState('');
  const [parentKey,setParentKey]=React.useState(ctx.folderKey||'');
  const [newFileName,setNewFileName]=React.useState('');
  const [emptyPrjName,setEmptyPrjName]=React.useState('');

  // 「新增用例」页签在无项目时的内联引导：直接建项目并留在本弹窗继续新增用例
  const createProjectAndContinue=()=>{
    const n=String(emptyPrjName||'').trim();
    if(!n){ actions.toast('请输入项目名称','warning'); return; }
    actions.addProject(n);   // 不关闭弹窗：项目创建后下方自动出现归属位置选择
    setEmptyPrjName('');
  };

  /* ---------- 上级目录（新建文件夹）：多级联选择 项目 → 目录 → 子目录 ---------- */
  // 侧栏选中项变化时，上级目录默认跟随当前选中节点
  React.useEffect(()=>{ setParentKey(ctx.folderKey||''); },[ctx.folderKey]);
  const target=React.useMemo(()=>resolveTarget(domain,parentKey),[domain,parentKey]);
  const folderKind=target.kind;

  /* ---------- 归属位置：多级联选择（项目 → 目录 → 子目录 → CSV） ---------- */
  const defaultPathKey=React.useMemo(()=>{
    const only=ctx.fileId||(ctx.files.length===1?ctx.files[0].id:null);
    if(only) return `f:${ctx.prid}:${ctx.pid||''}:${ctx.vid||''}:${only}`;
    if(ctx.dirKey) return ctx.dirKey;
    const first=domain.projects[0];
    return first?`pr:${first.id}`:'';
  },[ctx.fileId,ctx.files.length,ctx.prid,ctx.pid,ctx.vid,ctx.dirKey,domain.projects]);
  const [pathKey,setPathKey]=React.useState(defaultPathKey);
  React.useEffect(()=>{ setPathKey(defaultPathKey); },[defaultPathKey]);

  // 选到具体 CSV 时直接定位该文件；否则视为目录，用当前文件名新建
  const chosenFile=React.useMemo(()=>{
    if(!String(pathKey).startsWith('f:')) return null;
    const seg=String(pathKey).split(':');
    const [prid,pid,vid,fid]=[seg[1],seg[2]||null,seg[3]||null,seg[4]];
    const pr=domain.projects.find(x=>x.id===prid); if(!pr) return null;
    const p=pid?((pr.platforms||[]).find(x=>x.id===pid)||null):null;
    const v=(p&&vid)?((p.versions||[]).find(x=>x.id===vid)||null):null;
    const f=vid?((v&&v.files)||[]).find(x=>x.id===fid)
      :pid?((p&&p.files)||[]).find(x=>x.id===fid)
      :((pr.files||[]).find(x=>x.id===fid));
    if(!f) return null;
    const path=[pr.name]; if(p) path.push(p.name); if(v) path.push(v.name);
    return {prid,pid,vid,fid:f.id,path:path.join(' / '),name:f.name};
  },[pathKey,domain.projects]);

  const newDir=chosenFile?null:resolveDir(domain,pathKey);
  const caseLocation=chosenFile
    ? chosenFile.path+' / '+chosenFile.name+'.csv'
    : (newDir?newDir.path+' / '+((String(newFileName||'').trim()||'测试用例')+'.csv'):'—');
  const canCreateCase=!!chosenFile||!!newDir;

  const submit=()=>{
    if(kind==='folder'){
      const n=String(name||'').trim();
      if(!n){ actions.toast('名称不能为空','warning'); return; }
      if(!folderKind){ actions.toast('所选上级目录已是最深层级，无法新建目录','warning'); return; }
      actions.closeDialog();
      if(folderKind==='project') actions.addProject(n);
      else if(folderKind==='platform') actions.addPlatform(target.prid,n);
      else actions.addVersion(target.prid,target.pid,n);
      return;
    }
    if(chosenFile){
      actions.closeDialog();
      actions.newCaseAt({prid:chosenFile.prid,pid:chosenFile.pid,vid:chosenFile.vid,fid:chosenFile.fid});
      return;
    }
    if(!newDir){ actions.toast('请先选择项目、目录或用例文件','warning'); return; }
    actions.closeDialog();
    actions.newCaseAt({
      prid:newDir.prid,pid:newDir.pid,vid:newDir.vid,fid:null,
      fileName:String(newFileName||'').trim()||'测试用例',
    });
  };

  return <DialogShell
    title={dialog.title||'新增'}
    maxWidth={kind==='case'&&domain.projects.length?960:760}
    scroll="outside"
    footer={<>
      <DialogButton onPress={actions.closeDialog}>取消</DialogButton>
      <DialogButton variant="primary" onPress={submit}
        isDisabled={kind==='folder'?!folderKind:!canCreateCase}>创建</DialogButton>
    </>}
  >
    <div style={{display:'grid',gap:14,padding:'2px 0'}}>
      <div className="ni-tabs">
        <button type="button" className={'ni-tab'+(kind==='folder'?' active':'')} onClick={()=>setKind('folder')}>
          <span className="ni-ico ni-ico-folder"><IconFolder size={32}/></span>
          <b>{folderKind?FOLDER_LABEL[folderKind]:'新建文件夹'}</b>
        </button>
        <button type="button" className={'ni-tab'+(kind==='case'?' active':'')} onClick={()=>setKind('case')}>
          <span className="ni-ico ni-ico-file"><IconDoc size={32}/></span>
          <b>新增用例</b>
        </button>
      </div>

      {kind==='folder'?<>
        <div style={{display:'grid',gap:7}}>
          <PathCascader projects={domain.projects} value={parentKey} onChange={setParentKey}
            depth="dir" allowRoot rootLabel="项目库"/>
        </div>

        <div className="ni-loc">
          {folderKind
            ? <>将在 <b>{target.path}</b> 下{FOLDER_LABEL[folderKind]}
              {target.sibling&&<>（与 <b>{target.sibling}</b> 同级）</>}</>
            : <>所选的 <b>{target.path}</b> 已是最深层级，无法继续新建目录</>}
        </div>

        <TextField value={name} onChange={setName} isRequired>
          <Label>{folderKind?FOLDER_NAME_LABEL[folderKind]:'名称'}</Label>
          <Input placeholder={folderKind==='project'?'例如：测试用例项目':'例如：测试用例目录'} isDisabled={!folderKind} autoFocus/>
        </TextField>
      </>:domain.projects.length?<>
        <div style={{display:'grid',gap:7}}>
          <PathCascader projects={domain.projects} value={pathKey} onChange={setPathKey}/>
        </div>

        {!chosenFile&&<TextField value={newFileName} onChange={setNewFileName}>
          <Label>文件名称</Label>
          <Input placeholder="测试用例"/>
        </TextField>}

        <div className="ni-loc">将新增到：<b>{caseLocation}</b></div>
      </>:<>
        {/* 无任何项目：给出空状态引导，避免出现大片空白的选择区 */}
        <div className="ni-empty">
          <div className="ni-empty-icon"><IconFolder size={28}/></div>
          <div className="ni-empty-title">还没有可用项目</div>
          <div className="ni-empty-desc">用例文件需要归属到项目下，先创建一个项目即可开始新增用例。</div>
          <div className="ni-empty-form">
            <Input value={emptyPrjName} onChange={value=>setEmptyPrjName(typeof value==='string'?value:value?.target?.value||'')} placeholder="例如：测试用例项目" aria-label="项目名称" autoFocus
              onKeyDown={e=>{ if(e.key==='Enter'){ e.preventDefault(); createProjectAndContinue(); } }}/>
            <DialogButton variant="primary" onPress={createProjectAndContinue}>新建项目</DialogButton>
          </div>
          <div className="ni-empty-alt">
            或者切换到「<button type="button" className="ni-empty-link" onClick={()=>setKind('folder')}>新建项目</button>」页签创建
          </div>
        </div>
      </>}
    </div>
  </DialogShell>;
}
