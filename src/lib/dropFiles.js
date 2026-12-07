// 拖拽文件解析：支持普通文件与目录（目录递归展开，保留相对路径）
// 说明：`webkitGetAsEntry()` 必须在事件回调的同步阶段调用，之后的异步遍历仍然有效。

function readEntry(entry,prefix,out,dirs){
  return new Promise(resolve=>{
    if(entry.isFile){
      entry.file(f=>{
        try{ f.__relPath=prefix?prefix+'/'+f.name:f.name; }catch(e){}
        out.push(f); resolve();
      },()=>resolve());
      return;
    }
    if(entry.isDirectory){
      const reader=entry.createReader();
      const base=prefix?prefix+'/'+entry.name:entry.name;
      // 目录本身也记下来：即使里面没有可导入文件，也要在导入树里显示出来
      if(dirs&&dirs.indexOf(base)<0) dirs.push(base);
      const batch=[];
      const step=()=>reader.readEntries(async list=>{
        if(!list.length){
          for(const en of batch) await readEntry(en,base,out,dirs);
          resolve(); return;
        }
        batch.push(...list); step();
      },()=>resolve());
      step();
      return;
    }
    resolve();
  });
}

/**
 * 解析拖入内容。
 * 返回 {files, dirs}：
 *   files —— 文件列表（带 __relPath 相对路径）
 *   dirs  —— 拖入过程中遇到的目录相对路径（含没有可导入文件的空目录）
 */
export async function filesFromDrop(dt){
  if(!dt) return {files:[],dirs:[]};
  const list=dt.items?Array.from(dt.items):[];
  const entries=[];
  list.forEach(it=>{
    if(it.kind==='file'&&it.webkitGetAsEntry){ const en=it.webkitGetAsEntry(); if(en) entries.push(en); }
  });
  const dirs=[];
  if(entries.some(en=>en.isDirectory)){
    const out=[];
    for(const en of entries) await readEntry(en,'',out,dirs);
    return {files:out,dirs};
  }
  const files=Array.from(dt.files||[]).map(f=>{
    try{ f.__relPath=f.webkitRelativePath||f.name; }catch(e){}
    return f;
  });
  return {files,dirs};
}
