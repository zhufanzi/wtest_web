import { toCSV } from './csv.js';
import { download, downloadBlob, stamp } from './persist.js';

const zipCRCTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}return t;})();
function zipCrc32(bytes){let c=0xFFFFFFFF;for(let i=0;i<bytes.length;i++)c=zipCRCTable[(c^bytes[i])&0xFF]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function zipU16(v){const b=new Uint8Array(2);new DataView(b.buffer).setUint16(0,v,true);return b;}
function zipU32(v){const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,v,true);return b;}
function zipConcat(parts){let len=0;parts.forEach(p=>len+=p.length);const out=new Uint8Array(len);let o=0;parts.forEach(p=>{out.set(p,o);o+=p.length;});return out;}
function zipDosTime(){
  const d=new Date(), y=Math.max(1980,d.getFullYear());
  return {time:((d.getHours()&0x1f)<<11)|((d.getMinutes()&0x3f)<<5)|((d.getSeconds()>>1)&0x1f),
          date:(((y-1980)&0x7f)<<9)|((d.getMonth()+1)<<5)|d.getDate()};
}
export function makeZip(entries){
  const enc=new TextEncoder(), locals=[], centrals=[], dt=zipDosTime();
  let offset=0;
  entries.forEach(e=>{
    const name=enc.encode(e.name), data=e.data||new Uint8Array(0), crc=zipCrc32(data);
    const flag=0x0800, method=0;
    const local=zipConcat([
      zipU32(0x04034b50),zipU16(20),zipU16(flag),zipU16(method),zipU16(dt.time),zipU16(dt.date),
      zipU32(crc),zipU32(data.length),zipU32(data.length),zipU16(name.length),zipU16(0),name,data
    ]);
    locals.push(local);
    centrals.push(zipConcat([
      zipU32(0x02014b50),zipU16(20),zipU16(20),zipU16(flag),zipU16(method),zipU16(dt.time),zipU16(dt.date),
      zipU32(crc),zipU32(data.length),zipU32(data.length),zipU16(name.length),zipU16(0),zipU16(0),
      zipU16(0),zipU16(0),zipU32(e.dir?0x10:0),zipU32(offset),name
    ]));
    offset+=local.length;
  });
  const centralSize=centrals.reduce((n,b)=>n+b.length,0);
  const end=zipConcat([
    zipU32(0x06054b50),zipU16(0),zipU16(0),zipU16(entries.length),zipU16(entries.length),
    zipU32(centralSize),zipU32(offset),zipU16(0)
  ]);
  return new Blob([...locals,...centrals,end],{type:"application/zip"});
}
export function safeFileName(n){ return String(n==null?"":n).replace(/[\\/:*?"<>|]/g,"_").trim()||"导出"; }
export function exportView(view,selName){
  if(view.length===0) return false;
  download(toCSV(view),safeFileName(selName||"当前视图")+".csv");
  return true;
}
export function buildProjectZipEntries(pr){
  const enc=new TextEncoder(), entries=[], root=safeFileName(pr.name);
  entries.push({name:root+"/",data:new Uint8Array(0),dir:true});
  (pr.files||[]).forEach(f=>{
    const csv=toCSV(f.cases.map(c=>({c})));
    entries.push({name:root+"/"+safeFileName(f.name+".csv"),data:enc.encode(csv),dir:false});
  });
  (pr.platforms||[]).forEach(p=>{
    const pdir=root+"/"+safeFileName(p.name);
    entries.push({name:pdir+"/",data:new Uint8Array(0),dir:true});
    (p.files||[]).forEach(f=>{
      const csv=toCSV(f.cases.map(c=>({c})));
      entries.push({name:pdir+"/"+safeFileName(f.name+".csv"),data:enc.encode(csv),dir:false});
    });
    (p.versions||[]).forEach(v=>{
      const vdir=pdir+"/"+safeFileName(v.name);
      entries.push({name:vdir+"/",data:new Uint8Array(0),dir:true});
      (v.files||[]).forEach(f=>{
        const csv=toCSV(f.cases.map(c=>({c})));
        entries.push({name:vdir+"/"+safeFileName(f.name+".csv"),data:enc.encode(csv),dir:false});
      });
    });
  });
  return entries;
}
export function exportProjects(projects,base){
  const entries=[];
  projects.forEach(pr=>entries.push(...buildProjectZipEntries(pr)));
  if(!entries.length) return false;
  downloadBlob(makeZip(entries),safeFileName(base)+"_测试用例_"+stamp()+".zip");
  return true;
}
