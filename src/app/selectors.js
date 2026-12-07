import { collectCases, eachProjectFile, findProject, findPlatform, findVersion, findFile, rowKey } from '../lib/model.js';
import { normPriority, priRank } from '../lib/csv.js';

// 兼容判断：老数据（未走 normPriority 的 localStorage/接口快照）里的 "1"/"2" 同样能匹配 P1/P2
const priEq=(raw,filter)=>normPriority(raw)===filter;

// 表头排序：列下标 → 取值方式（编号/优先级/状态按权重，其余按中文字符串）
const ST_RANK={"未执行":0,"通过":1,"失败":2,"阻塞":3};
const SORT_COL={1:'no',2:'priority',3:'status',4:'name',5:'module',6:'scenario',7:'type',8:'phase',9:'precondition',10:'steps',11:'expected',12:'req'};
function sortValue(c,key){
  if(key==='no') return parseInt(c.no,10)||0;
  if(key==='priority') return priRank(c.priority);
  if(key==='status') return ST_RANK[c.status||'未执行']!=null?ST_RANK[c.status||'未执行']:9;
  return String(c[key]||'');
}
function applySort(list,sort){
  if(!sort||!list.length) return list;
  const key=SORT_COL[sort.i]||'name';
  const m=sort.dir==='desc'?-1:1;
  const numeric=key==='no'||key==='priority'||key==='status';
  return list.slice().sort((a,b)=>{
    const va=sortValue(a.c,key), vb=sortValue(b.c,key);
    if(numeric) return (va-vb)*m;
    return va.localeCompare(vb,'zh')*m;
  });
}

export function selectView(domain,ui){
  let list=collectCases(domain,ui.currentSel);
  const q=(ui.search||'').trim().toLowerCase();
  if(q) list=list.filter(x=>(x.c.name+" "+x.c.steps+" "+x.c.expected+" "+x.c.module+" "+x.c.scenario+" "+(x.c.no||"")).toLowerCase().includes(q));
  if(ui.priFilter!=='all') list=list.filter(x=>priEq(x.c.priority,ui.priFilter));
  if(ui.stFilter!=='all') list=list.filter(x=>(x.c.status||"未执行")===ui.stFilter);
  return applySort(list,ui.sort);
}
export function executedCount(cases){ let n=0;cases.forEach(c=>{if(c.status&&c.status!=="未执行")n++;}); return n; }

// 只做计数，不构造行对象：导出弹窗的「N 条」提示用，避免在 8000+ 用例下反复建数组
function eachCaseInSel(domain,sel,cb){
  const s=sel||{type:'all'};
  if(s.type==='all'){
    domain.projects.forEach(pr=>eachProjectFile(pr,f=>{ for(const c of f.cases) cb(c); }));
    return;
  }
  const pr=findProject(domain,s.prid); if(!pr) return;
  if(s.type==='project'){
    eachProjectFile(pr,f=>{ for(const c of f.cases) cb(c); });
    return;
  }
  if(s.type==='platform'){
    const p=findPlatform(domain,s.prid,s.pid); if(!p) return;
    (p.files||[]).forEach(f=>{ for(const c of f.cases) cb(c); });
    (p.versions||[]).forEach(v=>v.files.forEach(f=>{ for(const c of f.cases) cb(c); }));
    return;
  }
  if(s.type==='version'){
    const v=findVersion(domain,s.prid,s.pid,s.vid); if(!v) return;
    v.files.forEach(f=>{ for(const c of f.cases) cb(c); });
    return;
  }
  if(s.type==='file'){
    const f=findFile(domain,s.prid,s.pid,s.vid,s.fid); if(!f) return;
    for(const c of f.cases) cb(c);
  }
}

export function countView(domain,ui){
  const q=(ui.search||'').trim().toLowerCase();
  const pri=ui.priFilter, st=ui.stFilter;
  let n=0;
  eachCaseInSel(domain,ui.currentSel,c=>{
    if(pri!=='all'&&!priEq(c.priority,pri)) return;
    if(st!=='all'&&(c.status||'未执行')!==st) return;
    if(q){
      const s=(c.name+' '+c.steps+' '+c.expected+' '+c.module+' '+c.scenario+' '+(c.no||'')).toLowerCase();
      if(!s.includes(q)) return;
    }
    n++;
  });
  return n;
}
export function cntOfFile(f){ return f.cases.length+"/"+executedCount(f.cases); }
export function cntOfVersion(v){ let t=0,e=0;v.files.forEach(f=>{t+=f.cases.length;e+=executedCount(f.cases);}); return t+"/"+e; }
export function cntOfPlatform(p){ let t=0,e=0;const add=f=>{t+=f.cases.length;e+=executedCount(f.cases);};(p.files||[]).forEach(add);p.versions.forEach(v=>v.files.forEach(add)); return t+"/"+e; }
export function cntOfProject(pr){ let t=0,e=0;eachProjectFile(pr,f=>{t+=f.cases.length;e+=executedCount(f.cases);}); return t+"/"+e; }
export function cntOfAll(domain){ let t=0,e=0;domain.projects.forEach(pr=>eachProjectFile(pr,f=>{t+=f.cases.length;e+=executedCount(f.cases);})); return t+"/"+e; }
export function totalCount(domain){ let n=0;domain.projects.forEach(pr=>eachProjectFile(pr,f=>n+=f.cases.length)); return n; }

export function collectStats(domain){
  const rows=[]; let tp=0,tpl=0,tv=0,tf=0,tc=0;
  domain.projects.forEach(pr=>{
    let pl=0,vn=0,fl=0,cases=0,p0=0,p1=0,p2=0,s0=0,s1=0,s2=0,s3=0,p0pending=0,lastMtime=0;
    const countFile=f=>{ fl++; if(f.mtime>lastMtime) lastMtime=f.mtime; f.cases.forEach(c=>{ cases++;
      const pri=normPriority(c.priority);
      if(pri==="P0")p0++; else if(pri==="P1")p1++; else if(pri==="P2")p2++; else p2++;
      const st=c.status||"未执行";
      if(st==="通过")s1++; else if(st==="失败")s2++; else if(st==="阻塞")s3++; else { s0++; if(pri==="P0") p0pending++; }
    }); };
    (pr.files||[]).forEach(countFile); // 项目根目录 CSV 也要计入（与 eachProjectFile 口径一致）
    pr.platforms.forEach(p=>{ pl++; (p.files||[]).forEach(countFile); p.versions.forEach(v=>{ vn++; v.files.forEach(countFile); }); });
    rows.push({id:pr.id,name:pr.name,pl,vn,fl,cases,p0,p1,p2,s0,s1,s2,s3,p0pending,lastMtime,platNames:pr.platforms.map(p=>p.name)});
    tp++; tpl+=pl; tv+=vn; tf+=fl; tc+=cases;
  });
  return {rows,tp,tpl,tv,tf,tc};
}
export function ctxLabel(domain,sel){
  if(sel.type==="all") return "全部项目 · 统计总览";
  if(sel.type==="project"){const pr=findProject(domain,sel.prid);return pr?pr.name:"";}
  if(sel.type==="platform"){const p=findPlatform(domain,sel.prid,sel.pid);return p?p.name:"";}
  if(sel.type==="version"){const v=findVersion(domain,sel.prid,sel.pid,sel.vid);return v?v.name:"";}
  if(sel.type==="file"){const f=findFile(domain,sel.prid,sel.pid,sel.vid,sel.fid);return f?f.name:"";}
  return "";
}
export function selName(domain,sel){
  if(sel.type==="file"){const f=findFile(domain,sel.prid,sel.pid,sel.vid,sel.fid);return f?f.name:null;}
  if(sel.type==="version"){const v=findVersion(domain,sel.prid,sel.pid,sel.vid);return v?v.name:null;}
  if(sel.type==="platform"){const p=findPlatform(domain,sel.prid,sel.pid);return p?p.name:null;}
  if(sel.type==="project"){const pr=findProject(domain,sel.prid);return pr?pr.name:null;}
  return null;
}
// 面包屑数据源：全部项目 → 项目 → 平台 → 版本 → 文件
export function selPath(domain,sel){
  const path=[{label:'全部项目',sel:{type:'all'}}];
  if(!sel||sel.type==='all') return path;
  const pr=findProject(domain,sel.prid); if(!pr) return path;
  path.push({label:pr.name,sel:{type:'project',prid:pr.id}});
  if(sel.type==='project') return path;
  const p=findPlatform(domain,sel.prid,sel.pid); if(!p) return path;
  path.push({label:p.name,sel:{type:'platform',prid:pr.id,pid:p.id}});
  if(sel.type==='platform') return path;
  if(sel.type==='version'){
    const v=findVersion(domain,sel.prid,sel.pid,sel.vid);
    if(v) path.push({label:v.name,sel:{type:'version',prid:pr.id,pid:p.id,vid:v.id}});
    return path;
  }
  if(sel.type==='file'){
    if(sel.vid){
      const v=findVersion(domain,sel.prid,sel.pid,sel.vid);
      if(v) path.push({label:v.name,sel:{type:'version',prid:pr.id,pid:p.id,vid:v.id}});
    }
    const f=findFile(domain,sel.prid,sel.pid,sel.vid,sel.fid);
    if(f) path.push({label:f.name,sel:{type:'file',prid:pr.id,pid:sel.pid||null,vid:sel.vid||null,fid:f.id}});
  }
  return path;
}
export { rowKey };

/* ===== 总览屏派生统计（首页 StatsPage 专用）=====
   单遍 O(N) 扫描 + 回调式遍历（沿用 eachCaseInSel 的性能模式），不构造全量中间数组；
   focus 只收集失败+阻塞用例（远小于总量），排序仅针对该子集。 */

// 全局聚合统计：总数/四状态/进度/P0 未执行/优先级与状态分布/模块 Top N/失败阻塞聚焦 Top N
export function collectOverviewStats(domain, opts = {}) {
  const moduleTopN = opts.moduleTopN || 8;
  const focusTopN = opts.focusTopN || 10;
  const modCount = new Map();      // module → count
  const modProj = new Map();       // module → Map(prid → count)，取该模块用例最多的项目供跳转
  let total = 0, passed = 0, failed = 0, blocked = 0, pending = 0, p0Pending = 0;
  const priDist = { P0: 0, P1: 0, P2: 0 };
  const focus = [];
  domain.projects.forEach(pr => {
    if (opts.prid && pr.id !== opts.prid) return; // 只看单个项目（总览屏 scope 联动）
    eachProjectFile(pr, (f, loc) => {
      const base = { prid: pr.id, prName: pr.name, pid: loc.pid, vid: loc.vid, fid: f.id };
      for (const c of f.cases) {
        total++;
        const st = c.status || "未执行";
        if (st === "通过") passed++;
        else if (st === "失败") failed++;
        else if (st === "阻塞") blocked++;
        else pending++;
        const pri = normPriority(c.priority);
        if (st === "未执行" && pri === "P0") p0Pending++;
        priDist[pri]++;
        if (st === "失败" || st === "阻塞") {
          focus.push({ ...base, caseId: c.id, no: c.no, name: c.name, module: c.module, priority: pri, status: st });
        }
        const m = (c.module || "").trim() || "未分类";
        modCount.set(m, (modCount.get(m) || 0) + 1);
        let mp = modProj.get(m);
        if (!mp) { mp = new Map(); modProj.set(m, mp); }
        mp.set(pr.id, (mp.get(pr.id) || 0) + 1);
      }
    });
  });
  // 模块 Top N：只对模块名数组排序（数量 << 用例量）
  const moduleTop = [...modCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, moduleTopN)
    .map(([name, count]) => {
      let bestPrid = null, bestN = -1;
      modProj.get(name).forEach((n, prid) => { if (n > bestN) { bestN = n; bestPrid = prid; } });
      return { name, count, prid: bestPrid };
    });
  // 聚焦清单：P0 → P1 → P2，同级保持原文件序
  const priRank = { P0: 0, P1: 1, P2: 2 };
  focus.sort((a, b) => (priRank[a.priority] ?? 9) - (priRank[b.priority] ?? 9));
  return {
    total, passed, failed, blocked, pending,
    executed: passed + failed + blocked,
    pct: total ? Math.round((passed + failed + blocked) / total * 100) : 0,
    p0Pending, priDist,
    stDist: { "未执行": pending, "通过": passed, "失败": failed, "阻塞": blocked },
    moduleTop,
    focus: focus.slice(0, focusTopN),
    focusCount: focus.length,
  };
}

// 最近更新的用例文件 Top N：有 mtime 按 mtime 降序；无 mtime（本地 localStorage 模式）按已执行数降序兜底
export function collectRecentFiles(domain, topN = 8, opts = {}) {
  const list = [];
  domain.projects.forEach(pr => {
    if (opts.prid && pr.id !== opts.prid) return; // 只看单个项目
    eachProjectFile(pr, (f, loc) => {
      const rec = { prid: pr.id, prName: pr.name, pid: loc.pid, vid: loc.vid, fid: f.id, name: f.name, mtime: f.mtime || 0, cases: f.cases.length, executed: executedCount(f.cases) };
      list.push(rec);
    });
  });
  const hasMtime = list.some(x => x.mtime > 0);
  if (hasMtime) list.sort((a, b) => b.mtime - a.mtime);
  else list.sort((a, b) => b.executed - a.executed);
  return { sortedBy: hasMtime ? "mtime" : "cases", files: list.slice(0, topN) };
}

/* ===== 首页仪表盘模型（叠卡 / 看板 / 质量建议） ===== */

// 项目卡片模型：每个项目一张，另附「全部项目」汇总卡（id='all'）
export function collectProjectCards(domain) {
  const { rows, tp, tpl, tv, tf, tc } = collectStats(domain);
  const cards = rows.map((r, i) => {
    const executed = r.s1 + r.s2 + r.s3;
    return {
      id: r.id, name: r.name, no: "PRJ-" + String(i + 1).padStart(2, "0"),
      platforms: r.pl, platformNames: r.platNames, versions: r.vn, files: r.fl,
      cases: r.cases, executed,
      pct: r.cases ? Math.round(executed / r.cases * 100) : 0,
      passed: r.s1, failed: r.s2, blocked: r.s3, pending: r.s0,
      p0: r.p0, p1: r.p1, p2: r.p2, p0Pending: r.p0pending,
      risk: r.s2 + r.s3, lastMtime: r.lastMtime || 0,
    };
  });
  const all = {
    id: "all", name: "全部项目", no: "ALL", platformNames: [],
    platforms: 0, versions: 0, files: 0, cases: 0,
    executed: 0, pct: 0, passed: 0, failed: 0, blocked: 0, pending: 0,
    p0: 0, p1: 0, p2: 0, p0Pending: 0, risk: 0, lastMtime: 0,
  };
  cards.forEach(c => {
    ["platforms", "versions", "files", "cases", "executed", "passed", "failed", "blocked", "pending", "p0", "p1", "p2", "p0Pending", "risk"].forEach(k => { all[k] += c[k]; });
    if (c.lastMtime > all.lastMtime) all.lastMtime = c.lastMtime;
  });
  all.pct = all.cases ? Math.round(all.executed / all.cases * 100) : 0;
  return { cards, all, totals: { tp, tpl, tv, tf, tc } };
}

// 看板模型：scope='all' → 组=项目、条目=平台；scope=prid → 组=平台、条目=用例文件
// query 不进入此函数（搜索在渲染层过滤，避免每敲一个字重扫全部用例）
export function collectBoard(domain, scope) {
  const fileStat = f => {
    let cases = 0, executed = 0, failed = 0, blocked = 0, pending = 0, bestPri = 3;
    for (const c of f.cases) {
      cases++;
      const st = c.status || "未执行";
      if (st === "通过") executed++;
      else if (st === "失败") { executed++; failed++; }
      else if (st === "阻塞") { executed++; blocked++; }
      else pending++;
      if (st !== "通过") {
        const rk = priRank(c.priority);
        if (rk < bestPri) bestPri = rk;
      }
    }
    return { cases, executed, failed, blocked, pending, bestPri };
  };
  const merge = (a, b) => ({
    cases: a.cases + b.cases, executed: a.executed + b.executed,
    failed: a.failed + b.failed, blocked: a.blocked + b.blocked, pending: a.pending + b.pending,
    bestPri: Math.min(a.bestPri, b.bestPri),
  });
  const empty = () => ({ cases: 0, executed: 0, failed: 0, blocked: 0, pending: 0, bestPri: 3 });
  const tags = s => ({
    priority: s.bestPri === 3 ? null : ["P0", "P1", "P2"][s.bestPri],
    status: s.failed ? "失败" : s.blocked ? "阻塞" : s.pending ? "未执行" : "通过",
  });
  const pctOf = s => (s.cases ? Math.round(s.executed / s.cases * 100) : 0);
  const sortItems = arr => arr.sort((a, b) => (b.failed + b.blocked) - (a.failed + a.blocked) || b.cases - a.cases);
  const groups = [];

  if (scope && scope !== "all") {
    const pr = findProject(domain, scope);
    if (!pr) return { groups: [] };
    pr.platforms.forEach(p => {
      let agg = empty();
      const items = [];
      (p.files || []).forEach(f => {
        const s = fileStat(f); agg = merge(agg, s);
        const t = tags(s);
        items.push({ kind: "file", prid: pr.id, pid: p.id, vid: null, fid: f.id, title: f.name, sub: "平台根目录", cases: s.cases, executed: s.executed, pct: pctOf(s), ...t });
      });
      p.versions.forEach(v => v.files.forEach(f => {
        const s = fileStat(f); agg = merge(agg, s);
        const t = tags(s);
        items.push({ kind: "file", prid: pr.id, pid: p.id, vid: v.id, fid: f.id, title: f.name, sub: v.name, cases: s.cases, executed: s.executed, pct: pctOf(s), ...t });
      }));
      groups.push({ key: "p:" + p.id, kind: "platform", name: p.name, prid: pr.id, pid: p.id, count: items.length, cases: agg.cases, pct: pctOf(agg), items: sortItems(items) });
    });
  } else {
    domain.projects.forEach(pr => {
      let agg = empty();
      const items = [];
      pr.platforms.forEach(p => {
        let s = empty();
        (p.files || []).forEach(f => { s = merge(s, fileStat(f)); });
        p.versions.forEach(v => v.files.forEach(f => { s = merge(s, fileStat(f)); }));
        agg = merge(agg, s);
        const t = tags(s);
        items.push({ kind: "platform", prid: pr.id, pid: p.id, vid: null, fid: null, title: p.name, sub: `${p.versions.length} 个版本 · ${(p.files || []).length + p.versions.reduce((n, v) => n + v.files.length, 0)} 个文件`, cases: s.cases, executed: s.executed, pct: pctOf(s), ...t });
      });
      (pr.files || []).forEach(f => {
        const s = fileStat(f); agg = merge(agg, s);
        const t = tags(s);
        items.push({ kind: "file", prid: pr.id, pid: null, vid: null, fid: f.id, title: f.name, sub: "项目根目录", cases: s.cases, executed: s.executed, pct: pctOf(s), ...t });
      });
      groups.push({ key: "pr:" + pr.id, kind: "project", name: pr.name, prid: pr.id, pid: null, count: items.length, cases: agg.cases, pct: pctOf(agg), items: sortItems(items) });
    });
  }
  groups.sort((a, b) => b.cases - a.cases);
  return { groups };
}

// 质量建议：只输出命中项，最多 3 条，按严重度排序
export function buildQualityTips(card, moduleTop) {
  const tips = [];
  if (!card) return tips;
  if (card.cases === 0) tips.push({ level: "warning", text: "还没有导入用例，先导入 CSV 建立基线" });
  if (card.p0Pending > 0) tips.push({ level: "danger", text: `${card.p0Pending} 条 P0 用例未执行，建议优先安排回归` });
  if (card.failed > 0) tips.push({ level: "danger", text: `${card.failed} 条用例失败，占已执行 ${card.executed ? Math.round(card.failed / card.executed * 100) : 0}%` });
  if (card.blocked > 0) tips.push({ level: "warning", text: `${card.blocked} 条用例阻塞，需先解除环境/依赖问题` });
  if (card.cases > 0 && card.pending / card.cases > 0.4) tips.push({ level: "warning", text: `未执行占比 ${Math.round(card.pending / card.cases * 100)}%，推进节奏偏慢` });
  if (moduleTop && moduleTop[0] && card.cases > 0) tips.push({ level: "warning", text: `模块「${moduleTop[0].name}」用例最多（${moduleTop[0].count} 条），建议作为本轮重点` });
  if (card.cases > 0 && card.passed === card.cases) tips.push({ level: "success", text: "全部用例已通过，可进入下一轮" });
  if (tips.length === 0) tips.push({ level: "success", text: "当前范围没有明显质量风险" });
  return tips.slice(0, 3);
}
