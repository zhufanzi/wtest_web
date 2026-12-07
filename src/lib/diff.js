import { DIFF_FIELDS } from './constants.js';
import { findProject, findPlatform } from './model.js';

export function encSeg(s){ return encodeURIComponent(s==null?"":String(s)); }
export function fileByRelPath(state,relPath){
  try{
    const segs=String(relPath||"").split("/");
    const dec=i=>decodeURIComponent(segs[i]||"");
    const pr=state.projects.find(p=>p.name===dec(0)); if(!pr) return null;
    const p=pr.platforms.find(x=>x.name===dec(1)); if(!p) return null;
    if(segs.length>=4){
      // 段 2..n-1 为子目录链（支持任意深度），最后一段为文件名
      let arr=p.versions,node=null;
      for(let i=2;i<segs.length-1;i++){
        node=(arr||[]).find(x=>x.name===dec(i)); if(!node) return null;
        arr=node.folders||[];
      }
      const fname=dec(segs.length-1).replace(/\.csv$/i,"");
      return (node?node.files:p.files||[]).find(f=>f.name===fname)||null;
    }
    const fname=dec(2).replace(/\.csv$/i,"");
    return (p.files||[]).find(f=>f.name===fname)||null;
  }catch(e){ return null; }
}
export function diffCases(oldCases,newCases){
  const om=new Map(),nm=new Map();
  oldCases.forEach(c=>{const k=String(c.name||"");if(k&&!om.has(k))om.set(k,c);});
  newCases.forEach(c=>{const k=String(c.name||"");if(k&&!nm.has(k))nm.set(k,c);});
  const added=[],removed=[],changed=[];
  nm.forEach((c,k)=>{if(!om.has(k))added.push(k);});
  om.forEach((c,k)=>{
    if(!nm.has(k)){removed.push(k);return;}
    const n=nm.get(k),fields=[];
    DIFF_FIELDS.forEach(f=>{
      const a=String(c[f[0]]==null?"":c[f[0]]),b=String(n[f[0]]==null?"":n[f[0]]);
      if(a!==b) fields.push({label:f[1],old:a,new:b});
    });
    if(fields.length) changed.push({name:k,fields});
  });
  return {added,removed,changed};
}
export function relPathOfFile(state,prid,pid,vid,fid,findFile){
  const pr=findProject(state,prid),f=findFile(state,prid,pid,vid,fid);
  if(!pr||!f) return null;
  if(!pid) return encSeg(pr.name)+"/"+encSeg(f.name+".csv");
  const p=findPlatform(state,prid,pid); if(!p) return null;
  if(!vid) return encSeg(pr.name)+"/"+encSeg(p.name)+"/"+encSeg(f.name+".csv");
  // vid 为 id 路径：逐级取目录名拼出任意深度路径
  const names=dirNamesOfVid(state,prid,pid,vid); if(!names) return null;
  return encSeg(pr.name)+"/"+encSeg(p.name)+"/"+names.map(encSeg).join("/")+"/"+encSeg(f.name+".csv");
}
/* 由 vid id 路径解析出各级目录名（失败返回 null） */
export function dirNamesOfVid(state,prid,pid,vid){
  const p=findPlatform(state,prid,pid); if(!p) return null;
  const segs=String(vid).split("/");
  let arr=p.versions,names=[];
  for(const id of segs){
    const node=(arr||[]).find(x=>x.id===id); if(!node) return null;
    names.push(node.name); arr=node.folders||[];
  }
  return names;
}
export function relPathOfDir(state,type,prid,pid,vid){
  const pr=findProject(state,prid),p=findPlatform(state,prid,pid);
  if(type==="project") return pr?encSeg(pr.name):null;
  if(type==="platform") return (pr&&p)?encSeg(pr.name)+"/"+encSeg(p.name):null;
  if(type==="version"){
    if(!pr) return null;
    if(!pid) return encSeg(pr.name);
    const names=p?dirNamesOfVid(state,prid,pid,vid):null;
    if(!names) return null;
    return encSeg(pr.name)+"/"+encSeg(p.name)+"/"+names.map(encSeg).join("/");
  }
  return null;
}
