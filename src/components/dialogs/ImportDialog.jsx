import React from 'react';
import { Button, Select, ListBox, ListBoxItem, Label, TextField, Input } from '@heroui/react';
import { useApp } from '../../app/AppProvider.jsx';
import DialogShell, { DialogButton } from './DialogShell.jsx';
import SelectField from './SelectField.jsx';
import ImportTree from './ImportTree.jsx';
import PathCascader from './PathCascader.jsx';
import { filesFromDrop } from '../../lib/dropFiles.js';
import { findVersion } from '../../lib/model.js';
import { readTextSmart } from '../../lib/csv.js';

const CSV_RE=/\.csv$/i;
const JSON_RE=/\.json$/i;

function relOf(f){ return f.__relPath||f.webkitRelativePath||f.name; }
function baseOf(rel){ const a=String(rel).split('/'); return a[a.length-1]; }

export default function ImportDialog({dialog,actions}){
  const {domain,ui}=useApp();
  const fileRef=React.useRef(null);
  const folderRef=React.useRef(null);
  const seed=React.useRef(dialog.seedFiles||null);
  const seedDirs=React.useRef(dialog.seedDirs||null);

  const [items,setItems]=React.useState([]);   // [{file,rel}]
  const [dirs,setDirs]=React.useState([]);     // 拖入的目录（相对路径），即使没有可导入文件也要显示
  const [over,setOver]=React.useState(false);
  const [busy,setBusy]=React.useState(false);
  const [mode,setMode]=React.useState('structure');
  const [targetRel,setTargetRel]=React.useState(null);   // 拖入树里选中的文件夹（作为导入目录）
  const autoPicked=React.useRef(true);   // 新一批拖入内容是否允许「默认勾选根文件夹」
  // 拖入内容若都位于同一个根文件夹下，取该根作为默认导入目录
  const allRels=React.useMemo(()=>items.map(x=>x.rel).concat(dirs),[items,dirs]);
  const singleRoot=React.useMemo(()=>{
    const roots=Array.from(new Set(allRels.map(r=>String(r).split('/')[0]).filter(Boolean)));
    return roots.length===1?roots[0]:null;
  },[allRels]);

  const addFiles=React.useCallback((files)=>{
    const arr=Array.from(files||[]);
    if(!arr.length) return;
    autoPicked.current=true;   // 有新内容拖入 → 允许重新默认勾选根文件夹
    setItems(prev=>{
      const seen=new Set(prev.map(x=>x.rel));
      const next=prev.slice();
      arr.forEach(f=>{
        const rel=relOf(f);
        if(!CSV_RE.test(rel)&&!JSON_RE.test(rel)) return;
        if(seen.has(rel)) return;
        seen.add(rel);
        next.push({file:f,rel});
      });
      return next;
    });
  },[]);

  React.useEffect(()=>{
    if(seed.current&&seed.current.length){ addFiles(seed.current); seed.current=null; }
    if(seedDirs.current&&seedDirs.current.length){
      const arr=seedDirs.current.slice();
      seedDirs.current=null;
      setDirs(prev=>{ const next=prev.slice(); arr.forEach(d=>{ if(next.indexOf(d)<0) next.push(d); }); return next; });
    }
  },[]);

  const csvs=items.filter(x=>CSV_RE.test(x.rel));
  const jsonItem=items.find(x=>JSON_RE.test(x.rel))||null;
  const hasNested=csvs.some(x=>x.rel.indexOf('/')>=0);
  // 有拖入的文件夹（即便里面没有 CSV，甚至空文件夹）也算「可按目录结构导入」
  const hasStructure=hasNested||dirs.length>0;
  const targetCsvCount=targetRel?csvs.filter(x=>x.rel.startsWith(targetRel+'/')).length:0;

  // 无项目时，从拖入路径推断根目录 → 作为自动创建的项目名预览
  const noProject=!domain.projects.length;
  const inferredProjNames=React.useMemo(()=>{
    if(!noProject) return [];
    const allRels=items.map(x=>x.rel).concat(dirs);
    const firsts=allRels.map(r=>String(r).split('/')[0]).filter(Boolean);
    return [...new Set(firsts)];
  },[items,dirs,noProject]);

  React.useEffect(()=>{
    // 无项目时强制走目录结构模式（自动推断项目名）
    if(noProject){ setMode('structure'); return; }
    // 已选中导入目录（含手动选择）→ 保持「导入到选中文件夹」
    if(targetRel){ setMode('target'); return; }
    // 默认行为：拖入的是单个文件夹时，自动把它勾选为导入目录
    if(autoPicked.current&&singleRoot&&hasStructure){
      setTargetRel(singleRoot); setMode('target'); return;
    }
    setMode(hasStructure?'structure':'flat');
  },[hasStructure,noProject,targetRel,singleRoot]);

  // 选中的导入目录失效（文件被移除/清空）时，自动退回按完整层级导入
  React.useEffect(()=>{
    if(!targetRel) return;
    if(items.some(x=>x.rel.startsWith(targetRel+'/'))||dirs.some(d=>d===targetRel||d.startsWith(targetRel+'/'))) return;
    setTargetRel(null);
    setMode(hasStructure?'structure':'flat');
  },[items,dirs,targetRel,hasStructure]);

  // 在拖入树里点选文件夹 → 作为导入目录
  const pickTarget=React.useCallback(rel=>{
    autoPicked.current=false;   // 用户手动点选 / 取消 → 不再自动默认勾选
    setTargetRel(rel);
    setMode(rel?'target':(hasStructure?'structure':'flat'));
  },[hasStructure]);

  // 关闭弹窗时兜底清理页面级拖拽遮罩（拖拽中途按 Esc 关闭的情况）
  React.useEffect(()=>()=>{ window.dispatchEvent(new Event('tc:drag-off')); },[]);

  /* ---------- 归属项目 / 目标目录 ---------- */
  const defaultProject=React.useMemo(()=>{
    const sel=ui.currentSel||{};
    if(sel.prid){ const pr=domain.projects.find(p=>p.id===sel.prid); if(pr) return pr; }
    return domain.projects[0]||null;
  },[]);
  const [projId,setProjId]=React.useState(defaultProject?defaultProject.id:'');
  const project=domain.projects.find(p=>p.id===projId)||null;

  // 导入目录：多级联选择，编码与 PathCascader 一致
  //   pr:<prid>               项目根级
  //   p:<prid>:<pid>          目录
  //   v:<prid>:<pid>:<vid>    子目录
  const defaultDirValue=React.useMemo(()=>{
    const sel=ui.currentSel||{};
    const pr=defaultProject;
    if(!pr) return '';
    if(sel.prid===pr.id&&sel.pid){
      const p=(pr.platforms||[]).find(x=>x.id===sel.pid);
      if(p){
        if(sel.vid&&(p.versions||[]).some(v=>v.id===sel.vid)) return `v:${pr.id}:${p.id}:${sel.vid}`;
        return `p:${pr.id}:${p.id}`;
      }
    }
    const first=pr.platforms&&pr.platforms[0];
    return first?`p:${pr.id}:${first.id}`:`pr:${pr.id}`;
  },[defaultProject,ui.currentSel]);

  const [dirValue,setDirValue]=React.useState(defaultDirValue);

  // 切换项目时，把导入目录重置到该项目的第一个目录（或项目根级）
  const changeProject=k=>{
    const id=String(k);
    setProjId(id);
    const pr=domain.projects.find(p=>p.id===id);
    const first=pr&&pr.platforms&&pr.platforms[0];
    setDirValue(pr?(first?`p:${id}:${first.id}`:`pr:${id}`):'');
  };

  // 解析当前导入目录 → {prid,pid,vid,path,p, v}
  const dir=React.useMemo(()=>{
    const seg=String(dirValue||'').split(':');
    const kind=seg[0];
    const prid=seg[1]||null;
    const pid=kind==='pr'?null:(seg[2]||null);
    const vid=kind==='v'?(seg[3]||null):null;
    if(!prid) return null;
    const pr=domain.projects.find(x=>x.id===prid);
    if(!pr) return null;
    const p=pid?((pr.platforms||[]).find(x=>x.id===pid)||null):null;
    const v=(p&&vid)?findVersion(domain,prid,pid,vid):null;
    const vNames=[];
    if(p&&vid){
      let arr=p.versions||[];
      for(const s of String(vid).split('/')){
        const nd=(arr||[]).find(x=>x.id===s); if(!nd) break;
        vNames.push(nd.name); arr=nd.folders;
      }
    }
    const parts=[pr.name]; if(p) parts.push(p.name); vNames.forEach(n=>parts.push(n));
    return {prid,pid,vid,pr,p,v,vNames,path:parts.join(' / ')};
  },[dirValue,domain]);

  // 目录下的现有文件（用于同名覆盖判断）
  const targetFiles=React.useMemo(()=>{
    if(!dir) return [];
    if(dir.v) return dir.v.files||[];
    if(dir.p) return dir.p.files||[];
    return dir.pr.files||[];
  },[dir]);

  const [fileName,setFileName]=React.useState('');
  React.useEffect(()=>{
    setFileName(csvs.length===1?baseOf(csvs[0].rel).replace(CSV_RE,''):'');
  },[csvs.length,items.length]);

  /* ---------- 拖拽 ---------- */
  const onDragOver=e=>{
    if(!(e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files')))return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect='copy';
    setOver(true);
  };
  const onDragLeave=e=>{ e.stopPropagation(); setOver(false); };
  const onDrop=async e=>{
    e.preventDefault(); e.stopPropagation(); setOver(false);
    window.dispatchEvent(new Event('tc:drag-off'));   // 清掉页面级拖拽遮罩
    if(!e.dataTransfer)return;
    try{
      const {files,dirs:list}=await filesFromDrop(e.dataTransfer);
      addFiles(files);
      setDirs(prev=>{ const next=prev.slice(); (list||[]).forEach(d=>{ if(next.indexOf(d)<0) next.push(d); }); return next; });
    }catch(err){ actions.toast('读取拖入内容失败：'+err.message,'danger'); }
  };

  const pickFiles=()=>fileRef.current&&fileRef.current.click();
  const pickFolder=()=>folderRef.current&&folderRef.current.click();
  const onPicked=e=>{
    addFiles(e.target.files);
    e.target.value='';
  };

  const removeItem=rel=>{
    setItems(prev=>prev.filter(x=>x.rel!==rel));
    setDirs(prev=>prev.filter(d=>d!==rel&&!d.startsWith(rel+'/')));
  };
  const clearAll=()=>{ setItems([]); setDirs([]); };

  /* ---------- 恢复备份 ---------- */
  const doRestoreJSON=()=>{
    if(!jsonItem)return;
    const f=jsonItem.file;
    const run=()=>{
      // 备份 JSON 也可能被 GBK 环境保存过，统一走智能解码（含 BOM/GBK 回退 + 乱码修复）
      readTextSmart(f,text=>{
        if(!text){ actions.toast('读取备份文件失败','danger'); return; }
        const ok=actions.doRestore(text);
        if(ok) actions.closeAllDialogs();
      });
    };
    actions.confirm('恢复备份','将用「'+f.name+'」的内容覆盖当前全部项目与用例，此操作不可撤销。确定继续？',run);
  };

  /* ---------- 导入 ---------- */
  const runImport=async()=>{
    // 允许只导入文件夹结构（含空文件夹），不再强制要求 CSV
    if(!csvs.length&&!dirs.length){ actions.toast('请先选择或拖入文件 / 文件夹','warning'); return; }
    // 有项目时需要选归属；无项目时让 importFolderInto 自动推断项目名
    if(domain.projects.length>0){
      if(!project){ actions.toast('请选择归属项目','warning'); return; }
      // 平铺导入必须落在所选项目内，避免级联器还停在旧项目上
      if(mode==='flat'&&(!dir||dir.prid!==project.id)){ actions.toast('请在多级选择器中指定导入目录','warning'); return; }
    }
    setBusy(true);
    try{
      if(mode==='target'){
        // 导入到拖入树里选中的文件夹：该文件夹作为项目下的目录，其下内容保留层级
        const target=targetRel||'';
        const picked=csvs.filter(x=>x.rel.startsWith(target+'/'));
        if(!picked.length){
          // 选中的是空文件夹（或其中没有 CSV）→ 在项目下创建该文件夹（含其子文件夹），保留文件夹名
          actions.closeAllDialogs();
          const tSegs=target.split('/');
          const parentLen=Math.max(0,tSegs.length-1);   // 相对「目标的父级」取路径，使目标文件夹自身成为项目下的目录
          const subDirs=dirs.filter(d=>d===target||d.startsWith(target+'/'))
            .map(d=>d.split('/').slice(parentLen).join('/'));
          const result=await actions.importDirsAsFolders(subDirs.length?subDirs:[tSegs[tSegs.length-1]],project?.name);
          if(result&&result.error){ actions.toast(result.error,'warning'); return; }
          actions.showImportResult(result);
          return;
        }
        const tSegs=target.split('/');
        const tName=tSegs[tSegs.length-1];
        const mapRel=f=>{
          const segs=String(f.__relPath||f.name).split('/');
          const rest=segs.slice(tSegs.length);
          const name=segs[segs.length-1];
          // 文件直接落在目标文件夹 → 目录/文件；再深一层 → 目录/子目录/文件
          if(rest.length<=1) return [tName,name].join('/');
          return [tName,rest[rest.length-2],name].join('/');
        };
        actions.closeAllDialogs();
        const result=await actions.importByRelPaths(
          picked.map(x=>Object.assign(x.file,{__relPath:x.rel})),project?.name,mapRel);
        if(result&&result.error){ actions.toast(result.error,'warning'); return; }
        actions.showImportResult(result);
        return;
      }
      if(mode==='structure'){
        actions.closeAllDialogs();
        const result=await actions.importFolderInto(
          csvs.map(x=>Object.assign(x.file,{__relPath:x.rel})),project?.name,dirs);
        if(result&&result.error){ actions.toast(result.error,'warning'); return; }
        actions.showImportResult(result);
        return;
      }
      // 平铺到指定目录：必须要有 CSV
      if(!csvs.length){ actions.toast('「导入到指定目录」需要 CSV 文件；仅新建文件夹请用「保持目录结构」','warning'); setBusy(false); return; }
      const names=csvs.length===1
        ? [String(fileName||'').trim()||baseOf(csvs[0].rel).replace(CSV_RE,'')]
        : csvs.map(x=>baseOf(x.rel).replace(CSV_RE,''));
      const data=await actions.readCSVs(csvs.map(x=>x.file));
      if(!data){ setBusy(false); return; }
      const proceed=async()=>{
        actions.closeAllDialogs();
        const result=await actions.importFiles({
          csvs:data.csvs,contents:data.contents,
          projectName:project.name,
          platformName:dir.p?(dir.p.name):'',
          versionName:(dir.vNames||[]).join('/'),
          fileNames:names,
        });
        actions.showImportResult(result);
      };
      const dups=names.filter(n=>targetFiles.some(f=>f.name===n));
      if(dups.length){
        actions.confirm('同名文件覆盖确认',
          '目标位置已存在同名文件：\n'+dups.join('、')+'\n\n是否覆盖？覆盖将替换该文件的全部用例。',proceed);
        return;
      }
      await proceed();
    }finally{ setBusy(false); }
  };

  const footer=<>
    <DialogButton onPress={actions.closeDialog}>取消</DialogButton>
    <DialogButton variant="primary" onPress={runImport} isDisabled={busy||(!csvs.length&&!dirs.length)}>{busy?'导入中…':'开始导入'}</DialogButton>
  </>;

  const filled=items.length>0||dirs.length>0;
  return <DialogShell title={dialog.title||'导入'} footer={footer} maxWidth={560} scroll="inside" backdrop="flat"
    className={'imp-dialog'+(filled?' imp-dialog--filled':'')}>
    <div style={{display:'grid',gap:10,padding:'2px 0'}}>
      <div
        className={'imp-drop'+(over?' over':'')}
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={pickFiles}
        onKeyDown={e=>{ if(e.key==='Enter'||e.key===' '){e.preventDefault();pickFiles();} }}
        role="button"
        tabIndex={0}
        aria-label="选择要导入的文件"
      >
        <span className="imp-plus" aria-hidden="true">＋</span>
        <div className="imp-drop-text">
          <div className="imp-drop-title">点击选择文件，或拖到这里</div>
          <div className="imp-drop-sub">支持 .csv 用例文件（整个文件夹也可以拖进来）与 .json 备份</div>
        </div>
        <Button isIconOnly size="sm" variant="ghost" className="imp-folder-btn" title="选择文件夹"
          aria-label="选择文件夹"
          onPress={pickFolder}
          onClick={e=>e.stopPropagation()}>📂</Button>
      </div>
      {/* 隐藏输入放在可点击区域之外：程序化 click 不会冒泡回拖拽区，避免重复触发文件选择 */}
      <input ref={fileRef} type="file" accept=".csv,text/csv,.json,application/json" multiple style={{display:'none'}} onChange={onPicked}/>
      <input ref={folderRef} type="file" webkitdirectory="" directory="" multiple style={{display:'none'}} onChange={onPicked}/>

      {(items.length>0||dirs.length>0)&&<div className="imp-files">
        <div className="imp-files-head">
          <span>
            {dirs.length>0&&<>{dirs.length} 个文件夹 · </>}
            {csvs.length} 个 CSV{jsonItem?' · 1 个备份':''}
          </span>
          <Button size="sm" variant="ghost" onPress={clearAll}>清空</Button>
        </div>
        <div className="imp-file-list">
          <ImportTree items={items} dirs={dirs} targetRel={targetRel} onPickTarget={pickTarget} onRemove={removeItem}/>
        </div>
        <div className="imp-tree-tip">
          <span>点击文件夹前的圆点，可把该文件夹设为<b>导入目录</b>；其下内容将按层级导入到所选项目。</span>
        </div>
      </div>}

      {jsonItem&&<div className="imp-restore">
        <div>
          <b>恢复备份</b>
          <div className="imp-tip">用备份文件覆盖当前全部项目与用例，适用于换机或回滚。</div>
        </div>
        <Button size="sm" variant="danger-soft" onPress={doRestoreJSON}>恢复「{jsonItem.file.name}」</Button>
      </div>}

      {(csvs.length>0||dirs.length>0)&&<>
        <div style={{display:'grid',gap:7}}>
          <div className="imp-label">导入方式</div>
          {targetRel
              ? <div className="imp-target">
                <div className="imp-target-txt">
                  <b>导入到选中文件夹</b>
                  <span>「{project?project.name:'所选项目'}」/ {targetRel} —— 该文件夹作为项目下的目录，其下内容按层级还原</span>
                </div>
                <Button size="sm" variant="ghost" onPress={()=>pickTarget(null)}>取消选择</Button>
              </div>
            : <div className="imp-tabs">
              <button type="button" className={'imp-tab'+(mode==='structure'?' active':'')} disabled={!hasStructure}
                onClick={()=>setMode('structure')}>
                <b>保持目录结构</b>
                <span>{hasStructure?'按 目录 / 子目录 层级还原（空文件夹也会创建）':'需拖入文件夹后才可用'}</span>
              </button>
              <button type="button" className={'imp-tab'+(mode==='flat'?' active':'')} disabled={noProject}
                onClick={()=>setMode('flat')}>
                <b>导入到指定目录</b>
                <span>{noProject?'需先创建项目后可用':'所有文件平铺到所选目录'}</span>
              </button>
            </div>}
        </div>

        {noProject?<>
          <div className="imp-autoproj">
            <b>将自动创建 {inferredProjNames.length} 个项目</b>
            <div className="imp-autoproj-list">
              {inferredProjNames.map((n,i)=><span key={i} className="imp-autoproj-chip">{n}</span>)}
            </div>
          </div>
        </>:mode==='flat'?<div style={{display:'grid',gap:12}}>
          <div style={{display:'grid',gap:6}}>
            <div className="imp-label">归属项目（切换项目时，下方目录同步切换）</div>
            <Select selectedKey={projId} onSelectionChange={changeProject} isDisabled={!domain.projects.length}>
              <Select.Trigger><Select.Value/><Select.Indicator/></Select.Trigger>
              <Select.Popover shouldSkipAnimation>
                <ListBox>
                  {domain.projects.map(p=><ListBoxItem key={p.id} id={p.id}>{p.name}</ListBoxItem>)}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>
          <div style={{display:'grid',gap:6}}>
            <div className="imp-label">导入目录（逐级选择：项目 → 目录 → 子目录，可停在项目根级）</div>
            <PathCascader projects={domain.projects} value={dirValue} onChange={setDirValue} depth="dir" allowProjectRoot/>
            <div className="imp-tip">将导入到：<b>{dir?dir.path:'—'}</b></div>
          </div>
        </div>:<div className="imp-grid2">
          <SelectField label="归属项目" selectedKey={projId} onSelectionChange={changeProject}
            isDisabled={!domain.projects.length}>
            {domain.projects.map(p=><ListBoxItem key={p.id} id={p.id}>{p.name}</ListBoxItem>)}
          </SelectField>
        </div>}
        {mode==='flat'&&csvs.length===1&&<TextField value={fileName} onChange={setFileName}>
          <Label>文件名（不含 .csv）</Label>
          <Input placeholder="导入后以此名称创建用例文件"/>
        </TextField>}

        {mode==='structure'&&(noProject
          ? <div className="imp-tip">将按文件夹层级导入到 <b>{inferredProjNames.join('、')}</b>，每个根目录独立成为一个项目。</div>
          : <div className="imp-tip">
              将按文件夹层级导入到「{project?project.name:'所选项目'}」：识别为 目录 / 子目录 / 用例文件；拖入的文件夹（含空文件夹）都会被创建，同名文件将被覆盖。
            </div>)}
        {mode==='target'&&<div className="imp-tip">
          仅导入「{targetRel}」目录下的 {targetCsvCount} 个用例文件：该文件夹会成为项目「{project?project.name:'所选项目'}」下的一个目录，
          其下的子目录 → 子目录，用例文件 → 用例文件（层级超过两层时按文件的直接上级归并）。
        </div>}
      </>}
    </div>
  </DialogShell>;
}
