import React from 'react';
import { Button } from '@heroui/react';

const JSON_RE=/\.json$/i;

/**
 * 把拖入的项按相对路径组织成目录树。
 * items: [{file, rel}]，rel 形如 "根目录/平台/版本/用例.csv"
 * dirs:  目录相对路径列表（来自拖拽遍历，包含没有可导入文件的目录）
 */
export function buildImportTree(items,dirs){
  const root={type:'folder',name:'',path:'',children:[]};

  // 先建目录节点（保证空目录也能显示出来）
  (dirs||[]).forEach(d=>{
    const segs=String(d||'').split('/').filter(Boolean);
    let cur=root;
    segs.forEach(name=>{
      const path=cur.path?cur.path+'/'+name:name;
      let node=cur.children.find(c=>c.name===name&&c.type==='folder');
      if(!node){ node={type:'folder',name,path,children:[],item:null}; cur.children.push(node); }
      cur=node;
    });
  });

  // 再挂文件（缺失的中间目录顺带补出来）
  (items||[]).forEach(it=>{
    const segs=String(it.rel||'').split('/').filter(Boolean);
    if(!segs.length) return;
    let cur=root;
    segs.forEach((name,i)=>{
      const isFile=i===segs.length-1;
      const path=cur.path?cur.path+'/'+name:name;
      let node=cur.children.find(c=>c.name===name&&c.type===(isFile?'file':'folder'));
      if(!node){
        node={type:isFile?'file':'folder',name,path,children:isFile?null:[],item:isFile?it:null};
        cur.children.push(node);
      }
      if(!isFile) cur=node;
    });
  });

  // 目录在前、文件在后，各自按名称排序
  const sortTree=node=>{
    if(!node.children) return;
    node.children.sort((a,b)=>{
      if(a.type!==b.type) return a.type==='folder'?-1:1;
      return a.name.localeCompare(b.name,'zh');
    });
    node.children.forEach(sortTree);
  };
  sortTree(root);
  return root;
}

function countFiles(node){
  if(node.type==='file') return 1;
  return (node.children||[]).reduce((n,c)=>n+countFiles(c),0);
}

/**
 * 导入内容的树形展示：文件夹 / 文档全部可见，文件夹前的圆点可设为「导入目录」。
 */
export default function ImportTree({items,dirs,targetRel,onPickTarget,onRemove}){
  const tree=React.useMemo(()=>buildImportTree(items,dirs),[items,dirs]);
  const [collapsed,setCollapsed]=React.useState(()=>new Set());

  const rows=React.useMemo(()=>{
    const out=[];
    const walk=(node,depth)=>{
      (node.children||[]).forEach(c=>{
        out.push({node:c,depth});
        if(c.type==='folder'&&!collapsed.has(c.path)) walk(c,depth+1);
      });
    };
    walk(tree,0);
    return out;
  },[tree,collapsed]);

  const toggle=path=>setCollapsed(prev=>{
    const next=new Set(prev);
    if(next.has(path)) next.delete(path); else next.add(path);
    return next;
  });

  if(!rows.length) return <div className="it-empty">暂无文件</div>;

  return <div className="it-tree">
    {rows.map(({node,depth})=>{
      const isFolder=node.type==='folder';
      const isJson=!isFolder&&JSON_RE.test(node.name);
      const picked=targetRel===node.path;
      const fileCount=isFolder?countFiles(node):0;
      // 任意文件夹都可以设为导入目标（空文件夹也允许，会创建该目录）
      const canPick=isFolder;
      return <div key={node.path}
        className={'it-row'+(isFolder?' folder':' file')}
        style={{paddingLeft:8+depth*16}}>
        {isFolder
          ? <Button isIconOnly size="sm" variant="ghost" className="it-toggle"
              aria-label={collapsed.has(node.path)?'展开':'收起'}
              onPress={()=>toggle(node.path)}>{collapsed.has(node.path)?'▸':'▾'}</Button>
          : <span className="it-toggle it-toggle-empty" aria-hidden="true"/>}
        <span className="it-ico" aria-hidden="true">{isFolder?'📂':'📄'}</span>
        <span className="it-name" title={node.path}>{node.name}</span>
        {isFolder
          ? <span className="it-count">{fileCount} 个文件</span>
          : <span className="it-tag">{isJson?'备份':'CSV'}</span>}
        {isFolder&&<span
          className={'it-radio'+(picked?' active':'')+(canPick?'':' disabled')}
          role="radio" aria-checked={picked} aria-disabled={!canPick} tabIndex={canPick?0:-1}
          title={picked?'取消选择':'选为导入目录'}
          onClick={()=>{ if(canPick) onPickTarget(picked?null:node.path); }}
          onKeyDown={e=>{ if(canPick&&(e.key==='Enter'||e.key===' ')){ e.preventDefault(); onPickTarget(picked?null:node.path); } }}/>}
        {!isFolder&&onRemove&&<Button isIconOnly size="sm" variant="ghost" className="it-x" aria-label="移除"
          onPress={()=>onRemove(node.item.rel)}>×</Button>}
      </div>;
    })}
  </div>;
}
