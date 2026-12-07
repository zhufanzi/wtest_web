import { ensureCaseNos, normPriority } from './csv.js';

export function findProject(state,prid){ return state.projects.find(p=>p.id===prid); }
export function findPlatform(state,prid,pid){ const pr=findProject(state,prid); return pr?pr.platforms.find(p=>p.id===pid):null; }
/* vid 支持 id 路径：'v1'（首层子目录）或 'v1/s2/s3'（深层子目录），逐级走 folders */
export function findVersion(state,prid,pid,vid){
  const p=findPlatform(state,prid,pid);
  if(!p||vid==null||vid==='') return null;
  const segs=String(vid).split('/');
  let arr=p.versions,node=null;
  for(let i=0;i<segs.length;i++){
    node=(arr||[]).find(x=>x.id===segs[i]);
    if(!node) return null;
    arr=node.folders;
  }
  return node;
}
export function findFile(state,prid,pid,vid,fid){
  if(pid&&vid){const v=findVersion(state,prid,pid,vid);return v?(v.files||[]).find(f=>f.id===fid)||null:null;}
  if(pid){const p=findPlatform(state,prid,pid);return p?(p.files||[]).find(f=>f.id===fid)||null:null;}
  const pr=findProject(state,prid);return pr?(pr.files||[]).find(f=>f.id===fid)||null:null;
}
/* vid 路径的父路径；首层返回 null（父容器是目录 platform） */
export function parentVid(vid){ const s=String(vid||'').split('/'); return s.length>1?s.slice(0,-1).join('/'):null; }
/* 遍历 version/folder 子树下的所有文件，loc.vid 为 id 路径 */
function eachFolderFile(folder,pid,vid,cb){
  (folder.files||[]).forEach(f=>cb(f,{pid,vid,root:false}));
  (folder.folders||[]).forEach(ch=>eachFolderFile(ch,pid,vid+'/'+ch.id,cb));
}
export function eachProjectFile(pr,cb){
  if(!pr)return;
  (pr.files||[]).forEach(f=>cb(f,{pid:null,vid:null,root:true}));
  (pr.platforms||[]).forEach(p=>{
    (p.files||[]).forEach(f=>cb(f,{pid:p.id,vid:null,root:false}));
    (p.versions||[]).forEach(v=>eachFolderFile(v,p.id,v.id,cb));
  });
}
export function nid(state){ return "n"+(state._uid++); }
export function getOrCreateProject(state,name){
  name=(name||"").trim()||"未命名项目";
  let pr=state.projects.find(x=>x.name===name);
  if(!pr){pr={id:nid(state),name,platforms:[],files:[]};state.projects.push(pr);}
  return pr;
}
export function getOrCreatePlatform(state,pr,name){
  name=(name||"").trim()||"未命名平台";
  let p=pr.platforms.find(x=>x.name===name);
  if(!p){p={id:nid(state),name,versions:[],files:[]};pr.platforms.push(p);}
  if(!p.files) p.files=[];
  return p;
}
export function getOrCreateVersion(state,p,name){
  name=(name||"").trim()||"1.0.0";
  let v=p.versions.find(x=>x.name===name);
  if(!v){v={id:nid(state),name,files:[],folders:[]};p.versions.push(v);}
  if(!v.folders) v.folders=[];
  return v;
}
/* 在 version / 深层 folder 内部新建一级子目录（无限嵌套） */
export function getOrCreateFolder(state,parent,name){
  name=(name||"").trim()||"子目录";
  if(!parent.folders) parent.folders=[];
  let f=parent.folders.find(x=>x.name===name);
  if(!f){f={id:nid(state),name,files:[],folders:[]};parent.folders.push(f);}
  return f;
}
/* 递归补齐旧数据缺失的 folders/files 字段（本地与服务端数据通用） */
export function normalizeFolders(state){
  const walk=d=>{ if(!d.folders)d.folders=[]; if(!d.files)d.files=[]; d.folders.forEach(walk); };
  (state.projects||[]).forEach(pr=>{ (pr.platforms||[]).forEach(p=>{ (p.versions||[]).forEach(walk); }); });
}
export function getOrCreateFile(state,v,name){
  name=(name||"").trim()||"未命名文件";
  let f=v.files.find(x=>x.name===name);
  if(!f){f={id:nid(state),name,cases:[]};v.files.push(f);}
  return f;
}
export function getOrCreateRootFile(state,pr,name){
  name=(name||"").trim()||"未命名文件";
  if(!pr.files)pr.files=[];
  let f=pr.files.find(x=>x.name===name);
  if(!f){f={id:nid(state),name,cases:[],root:true};pr.files.push(f);}
  return f;
}
export function toCaseObj(state,c){ return {id:nid(state),product:c.product||"",module:c.module||"",req:c.req||"",scenario:c.scenario||"",
  name:c.name,precondition:c.precondition||"",steps:c.steps||"",expected:c.expected||"",
  priority:normPriority(c.priority),type:c.type||"功能测试",phase:c.phase||"功能测试阶段",
  status:c.status||"未执行",note:c.note||"",no:c.no||0,executedAt:c.executedAt||0}; }
export function mergeCasesInto(state,file,cases){
  const names=new Set(file.cases.map(c=>c.name));
  cases.forEach(c=>{
    if(!c.name) return;
    if(names.has(c.name)) return;
    file.cases.push(toCaseObj(state,c));
    names.add(c.name);
  });
  ensureCaseNos(file.cases);
}
export function derivePath(relPath){
  let segs=relPath.split("/");
  if(segs[0] && (segs[0].toLowerCase()==="testcase"||segs.length>3)) segs=segs.slice(1);
  let platform,version,file;
  if(segs.length>=3){ platform=segs[0]; version=segs[1]; file=segs[2]; }
  else if(segs.length===2){ platform="未分类平台"; version=segs[0]; file=segs[1]; }
  else { platform="未分类平台"; version="1.0.0"; file=(segs[0]||"未命名文件"); }
  file=file.replace(/\.csv$/i,"");
  return {platform,version,file};
}
export function collectCases(state,sel){
  const res=[];
  const pushSub=(prid,p,v,baseVid)=>eachFolderFile(v,p.id,baseVid,(f,loc)=>f.cases.forEach(c=>res.push({c,prid,pid:p.id,vid:loc.vid,fid:f.id})));
  if(sel.type==="all"){
    state.projects.forEach(pr=>eachProjectFile(pr,(f,loc)=>f.cases.forEach(c=>res.push({c,prid:pr.id,pid:loc.pid,vid:loc.vid,fid:f.id}))));
  }else if(sel.type==="project"){
    const pr=findProject(state,sel.prid); if(!pr)return res;
    eachProjectFile(pr,(f,loc)=>f.cases.forEach(c=>res.push({c,prid:pr.id,pid:loc.pid,vid:loc.vid,fid:f.id})));
  }else if(sel.type==="platform"){
    const pr=findProject(state,sel.prid); if(!pr)return res;
    const p=findPlatform(state,sel.prid,sel.pid); if(!p)return res;
    (p.files||[]).forEach(f=>f.cases.forEach(c=>res.push({c,prid:pr.id,pid:p.id,vid:null,fid:f.id})));
    p.versions.forEach(v=>pushSub(pr.id,p,v,v.id));
  }else if(sel.type==="version"){
    const pr=findProject(state,sel.prid); if(!pr)return res;
    const v=findVersion(state,sel.prid,sel.pid,sel.vid); if(!v)return res;
    eachFolderFile(v,sel.pid,sel.vid,(f,loc)=>f.cases.forEach(c=>res.push({c,prid:sel.prid,pid:sel.pid,vid:loc.vid,fid:f.id})));
  }else if(sel.type==="file"){
    const f=findFile(state,sel.prid,sel.pid,sel.vid,sel.fid); if(!f)return res;
    f.cases.forEach(c=>res.push({c,prid:sel.prid,pid:sel.pid,vid:sel.vid,fid:sel.fid}));
  }
  return res;
}
export function rowKey(x){ return x.prid+"|"+(x.pid||"")+"|"+(x.vid||"")+"|"+x.fid+"|"+x.c.id; }
