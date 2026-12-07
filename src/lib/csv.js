import { HDR, HDR_FULL } from './constants.js';

export function esc(s){ return String(s==null?"":s).replace(/[&<>"]/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[m])); }
export function escapeCell(v){ v=v==null?"":String(v); if(/[",\r\n]/.test(v)) return '"'+v.replace(/"/g,'""')+'"'; return v; }
export function padNo(n){ const x=parseInt(n,10)||0; return x?String(x).padStart(3,"0"):""; }
export function ensureCaseNos(cases){
  let max=0;
  cases.forEach(c=>{ const n=parseInt(c.no,10)||0; if(n>max)max=n; });
  cases.forEach(c=>{ const n=parseInt(c.no,10)||0; if(!n){ max++; c.no=max; } });
}
export function csvToRows(text){
  if(text.charCodeAt(0)===0xFEFF) text=text.slice(1);
  const rows=[]; let row=[]; let field=""; let i=0; let inQ=false;
  while(i<text.length){
    const ch=text[i];
    if(inQ){ if(ch==='"'){ if(text[i+1]==='"'){field+='"';i+=2;continue;} inQ=false;i++;continue;} field+=ch;i++;continue; }
    if(ch==='"'){inQ=true;i++;continue;}
    if(ch===','){row.push(field);field="";i++;continue;}
    if(ch==='\r'){i++;continue;}
    if(ch==='\n'){row.push(field);rows.push(row);row=[];field="";i++;continue;}
    field+=ch;i++;
  }
  if(field.length>0||row.length>0){row.push(field);rows.push(row);}
  return rows;
}
export function normStatus(s){
  s=(s||"").trim();
  if(s==="通过") return "通过";
  if(s==="失败"||s==="不通过") return "失败";
  if(s==="阻塞") return "阻塞";
  return "未执行";
}
/* 优先级归一化（单一事实来源）
 * 背景：源 CSV 里「优先级」列存在两套写法 —— 平台自身写 P0/P1/P2，
 * 禅道等外部系统导出的是纯数字 1/2/3。之前展示层把无法识别的值一律当作 P2、
 * 过滤层却拿归一化后的 "P2" 去比对原始值 "1"，必然匹配不上，于是
 * 「失败/阻塞聚焦」里点进去是一条也筛不出来的空列表。
 * 现在所有入口（解析/对象构造/展示/过滤/统计）统一走这一个函数。
 */
export function normPriority(p){
  const s=String(p==null?"":p).trim().toUpperCase();
  if(!s) return "P2";
  if(s==="P0"||s==="0"||s==="P1"||s==="1") return s==="P0"||s==="0"?"P0":"P1";
  // P3/数字3 归到 P2：平台筛选器只有 P0/P1/P2，保留 P3 会无处可筛
  if(s==="P2"||s==="2"||s==="P3"||s==="3") return "P2";
  // 兼容「高/中/低」「紧急/一般」等中文或英文表述
  if(/高|紧急|HIGH|URGENT|CRITICAL/i.test(s)) return "P0";
  if(/中|一般|MEDIUM|NORMAL/i.test(s)) return "P1";
  if(/低|轻微|LOW|TRIVIAL/i.test(s)) return "P2";
  return "P2";
}
// 优先级排序权重：P0 < P1 < P2 < P3（数值越小越紧急）
export function priRank(p){
  const s=normPriority(p);
  return s==="P0"?0:s==="P1"?1:2;
}
export function parseCSVText(text){
  const rows=csvToRows(text);
  if(rows.length===0) return [];
  const hdr=rows[0].map(h=>h.trim());
  const hasHeader=hdr.some(h=>["用例名称","所属模块","所属产品"].includes(h));
  const dataRows=hasHeader?rows.slice(1):rows;
  const idx={}; hdr.forEach((h,i)=>idx[h]=i);
  const col=n=>(n in idx?idx[n]:-1);
  const out=[];
  dataRows.forEach(r=>{
    if(!r||!r.some(c=>c&&c.trim())) return;
    let c;
    if(hasHeader){
      const g=n=>{const i=col(n);return i>=0&&i<r.length?(r[i]||"").trim():"";};
      c={product:g("所属产品"),module:g("所属模块"),req:g("相关研发需求"),scenario:g("所属场景"),
         name:g("用例名称"),precondition:g("前置条件"),steps:g("步骤"),expected:g("预期"),
         priority:g("优先级"),type:g("用例类型"),phase:g("适用阶段"),
         status:normStatus(g("用例状态")||g("测试结果")),note:g("执行备注")||g("原因")||"",no:(parseInt(g("用例编号"),10)||0),
         executedAt:(parseInt(g("执行时间"),10)||0)};
    }else{
      const v=i=>(i<r.length?(r[i]||"").trim():"");
      c={product:v(0),module:v(1),req:v(2),scenario:v(3),name:v(4),precondition:v(5),steps:v(6),expected:v(7),priority:v(8),type:v(9),phase:v(10),status:"未执行",note:"",no:0};
    }
    c.type=c.type||"功能测试"; c.phase=c.phase||"功能测试阶段";
    c.priority=normPriority(c.priority);
    out.push(c);
  });
  return out;
}
export function toCSV(list,full){
  const hdr=full?HDR_FULL:HDR;
  const lines=[hdr.map(escapeCell).join(",")];
  list.forEach(x=>{ const c=x.c;
    const row=full
      ? [c.product,c.module,c.req,c.scenario,c.name,c.precondition,c.steps,c.expected,c.priority,c.type,c.phase,(c.status||"未执行"),(c.note||""),(c.no||""),(c.executedAt||"")]
      : [c.no||"",c.product,c.module,c.scenario,c.name,c.precondition,c.steps,c.expected,c.priority,c.type,c.phase,(c.status||"未执行"),(c.executedAt||"")];
    lines.push(row.map(escapeCell).join(","));
  });
  return "\ufeff"+lines.join("\r\n");
}
/* ---------- 编码探测 + 乱码修复 ----------
 * 背景：CSV 可能来自 UTF-8 / UTF-8+BOM / 带 BOM 的 UTF-16 / 禅道等系统导出的 GBK。
 * 直接 readAsText(f,'utf-8') 读 GBK 会整片乱码，所以统一走 decodeSmart。
 */

// BOM 探测：UTF-16LE/BE、UTF-8
export function sniffEncoding(buf){
  const b=new Uint8Array(buf);
  if(b.length>=3&&b[0]===0xEF&&b[1]===0xBB&&b[2]===0xBF) return 'utf-8';
  if(b.length>=2&&b[0]===0xFF&&b[1]===0xFE) return 'utf-16le';
  if(b.length>=2&&b[0]===0xFE&&b[1]===0xFF) return 'utf-16be';
  return null;
}

// 智能解码：BOM 优先 → 严格 UTF-8 → GBK → latin1 兜底
export function decodeSmart(buf){
  const enc=sniffEncoding(buf);
  if(enc){ try{ return new TextDecoder(enc).decode(buf); }catch(e){} }
  try{ return new TextDecoder('utf-8',{fatal:true}).decode(buf); }
  catch(e){
    try{ return new TextDecoder('gbk',{fatal:true}).decode(buf); }
    catch(e2){
      try{ return new TextDecoder('gbk').decode(buf); }
      catch(e3){ return new TextDecoder('utf-8').decode(buf); }
    }
  }
}

/* 老数据救急：文本里已含有 U+FFFD（替换字符），说明当初解码就丢了信息，
 * 原始字节不可逆（如「阶」的 e9 98 b6 被写成三个 ef bf bd），无法靠重新解码还原，
 * 只能依据确定的上下文短语做整体替换。
 * 规则全部为**精确匹配**（含 U+FFFD 个数），不做模糊猜测；顺序有意义，长片段在前，
 * 否则会被短片段先拆开导致匹配失败（曾踩过：'功能测试,功能测试' 规则会破坏相邻的双坏段）。
 */
const F='\ufffd';
const REPAIR_RULES = [
  // —— 双坏段短语（必须先匹配）——
  ['通过,无'+F+F+'展'+F+F+',66', '通过,无法展示,66'],

  // —— 单坏段（长 → 短）——
  ['功能测试,功能测试'+F+F+F+'段', '功能测试,功能测试阶段'],
  ['功能测试,功能'+F+F+F+'试阶段', '功能测试,功能测试阶段'],
  ['功能'+F+F+F+'试阶段', '功能测试阶段'],
  ['功能测'+F+F+',功能测试', '功能测试,功能测试'],
  ['功能'+F+F+'试,', '功能测试,'],
  ['功'+F+F+F+F+F+'测试,功能测', '功能测试,功能测'],
  ['物资申'+F+F+'-物资申请进度', '物资申请-物资申请进度'],
  ['，扫'+F+F+F+'码不匹配', '，扫码不匹配'],
  ['与概'+F+F+'信息展示', '与概览信息展示'],
  ['正常'+F+F+F+'显,已进入', '正常回显,已进入'],
  ['「总'+F+F+F+'大屏」', '「总览大屏」'],
  ['确认结'+F+F+F+'校验', '确认结果校验'],
  ['不属于 '+F+F+'常/异常', '不属于 正常/异常'],
  ['已点击'+F+F+'查看更多', '已点击「查看更多'],
  ['（由卡'+F+F+F+'视频区', '（由卡片视频区'],
  ['「查'+F+F+F+'更多」', '「查看更多」'],
  ['指标项数'+F+F+F+'与类型', '指标项数据与类型'],
  ['预警'+F+F+'图时间范围', '预警地图时间范围'],
  ['定位'+F+F+F+'提示必填', '定位后提示必填'],
  ['生成并'+F+F+F+'在进度列表', '生成并存在进度列表'],
  ['点击运营'+F+F+'审验有效期', '点击运营者审验有效期'],
  ['仅提'+F+F+F+'缺失项', '仅提交缺失项'],
];

export function repairMojibake(text){
  if(!text||text.indexOf(F)<0) return text;
  let out=text;
  for(const [bad,good] of REPAIR_RULES){
    if(out.indexOf(bad)>=0) out=out.split(bad).join(good);
  }
  return out;
}

// 统计文本里还剩多少替换字符（用于导入后提示）
export function countMojibake(text){
  if(!text) return 0;
  const m=text.match(/\ufffd/g);
  return m?m.length:0;
}

export function readTextSmart(file,cb){
  const r=new FileReader();
  r.onload=ev=>{ cb(repairMojibake(decodeSmart(ev.target.result))); };
  r.onerror=()=>cb('');
  r.readAsArrayBuffer(file);
}
