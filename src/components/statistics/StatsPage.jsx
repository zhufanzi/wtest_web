import React from 'react';
import { Button, Chip, Label, ListBoxItem, ProgressBar } from '@heroui/react';
import { Line } from '@ant-design/charts';
import emptyData from '../../assets/empty-data.png';
import emptyTestcase from '../../assets/empty-testcase.png';
import { useApp } from '../../app/AppProvider.jsx';
import { collectProjectCards, collectBoard, collectOverviewStats, collectRecentFiles } from '../../app/selectors.js';
import SelectField from '../dialogs/SelectField.jsx';
import { IconExecute, IconTrend, IconAlert, IconMap } from '../common/Icons.jsx';
import { execDailySeries } from '../../lib/persist.js';

/* ---------- 常量 / 工具 ---------- */
const C_PASS = '#1a9b50', C_FAIL = '#e5484d', C_BLOCK = '#f08c00', C_PEND = '#cbd5e1';
const PRI_COLOR = { P0: '#e5484d', P1: '#f08c00', P2: '#007aff' };
const GROUP_DOT = ['#007aff', '#7c5cff', '#00a3a3', '#f08c00', '#e5484d', '#1a9b50'];

function relTime(ms) {
  if (!ms) return null;
  const d = Date.now() - ms;
  if (d < 60e3) return '刚刚';
  if (d < 3600e3) return Math.floor(d / 60e3) + ' 分钟前';
  if (d < 86400e3) return Math.floor(d / 3600e3) + ' 小时前';
  if (d < 86400e3 * 30) return Math.floor(d / 86400e3) + ' 天前';
  return new Date(ms).toLocaleDateString('zh-CN');
}

/* ---------- KPI ---------- */
function KpiCard({ label, value, unit, sub, tone, icon }) {
  return (
    <div className="ov-card ov-kpi">
      <div className="ov-kpi-top">
        <div>
          <div className="ov-kpi-label">{label}</div>
          <div className={'ov-kpi-value' + (tone === 'danger' ? ' danger' : '')}>{value}<span className="unit">{unit}</span></div>
        </div>
        <span className={'ov-kpi-ico ' + tone} aria-hidden="true">{icon}</span>
      </div>
      <div className="ov-kpi-sub">{sub}</div>
    </div>
  );
}
function KpiRow({ all, totals }) {
  const passRate = all.executed ? Math.round(all.passed / all.executed * 100) : 0;
  return (
    <div className="ov-kpis">
      <KpiCard label="用例总数" value={all.cases} unit="条" tone="brand" icon={<IconMap size={21}/>}
        sub={`覆盖 ${totals.tp} 个项目 · ${totals.tf} 个文件`} />
      <KpiCard label="执行进度" value={all.pct} unit="%" tone="success" icon={<IconTrend size={21}/>}
        sub={`已执行 ${all.executed} 条，未执行 ${all.pending} 条`} />
      <KpiCard label="通过率" value={passRate} unit="%" tone="success" icon={<IconExecute size={21}/>}
        sub={`通过 ${all.passed} 条 / 已执行 ${all.executed} 条`} />
      <KpiCard label="风险用例" value={all.failed + all.blocked} unit="条" tone="danger" icon={<IconAlert size={21}/>}
        sub={`失败 ${all.failed} · 阻塞 ${all.blocked} · P0 未执行 ${all.p0Pending}`} />
    </div>
  );
}

/* ---------- 左：项目看板 ---------- */
function BoardItem({ item, onJump, onSelectPlatform }) {
  return (
    <div className="ov-board-item"
      onClick={() => item.kind === 'file' ? onJump(item.prid, { pid: item.pid, vid: item.vid, fid: item.fid }) : onSelectPlatform(item)}
      title={`${item.title}${item.sub ? ' · ' + item.sub : ''}`}>
      <span className="ov-board-title">{item.title}</span>
      <span className="ov-tag ov-tag-count">用例 {item.cases}</span>
      {/* 执行进度标签：已执行=总数 → 浅蓝底白字；未跑完 → 浅红底白字（醒目提示还有未执行） */}
      <span className={'ov-tag ov-tag-count executed'+(item.executed<item.cases?' under':'')}>
        已执行 {item.executed}
      </span>
    </div>
  );
}
function BoardGroup({ group, idx, query, scope, onJump, onScope, onSelectPlatform }) {
  const [expanded, setExpanded] = React.useState(false);
  const q = (query || '').trim().toLowerCase();
  const groupHit = q && group.name.toLowerCase().includes(q);
  let items = group.items;
  if (q && !groupHit) items = items.filter(it => it.title.toLowerCase().includes(q));
  if (q && !groupHit && items.length === 0) return null;
  const shown = expanded ? items : items.slice(0, 10);
  const rest = items.length - shown.length;
  return (
    <div className="ov-board-group">
      <div className="ov-board-ghead" onClick={() => scope === 'all' ? onScope(group.prid) : onSelectPlatform({ prid: group.prid, pid: group.pid })}
        title={scope === 'all' ? `查看「${group.name}」详情` : group.name}>
        <span className="ov-board-dot" style={{ background: GROUP_DOT[idx % GROUP_DOT.length] }} />
        <span className="ov-board-gname">{group.name}</span>
        <span className="ov-board-gcount">{group.count}</span>
        <span className="ov-board-gpct">{group.pct}%</span>
      </div>
      {shown.map(it => (
        <BoardItem key={(it.kind === 'file' ? 'f' : 'p') + (it.fid || it.pid)} item={it} onJump={onJump} onSelectPlatform={onSelectPlatform} />
      ))}
      {rest > 0 && !expanded && <div className="ov-board-more" onClick={() => setExpanded(true)}>还有 {rest} 项</div>}
    </div>
  );
}
function TaskBoard({ groups, query, scope, onJump, onScope, onSelectPlatform }) {
  return (
    <div className="ov-card ov-board">
      <div className="ov-panel-head">
        <span className="ov-panel-title">项目看板</span>
      </div>
      <div className="ov-board-body">
        {groups.length === 0
          ? <div className="ov-empty"><img src={emptyTestcase} alt=""/>没有匹配的条目</div>
          : groups.map((g, i) => <BoardGroup key={g.key} group={g} idx={i} query={query} scope={scope}
              onJump={onJump} onScope={onScope} onSelectPlatform={onSelectPlatform} />)}
      </div>
    </div>
  );
}

/* ---------- 中：卡片轮播（Coverflow：中间大卡清晰，两侧小卡模糊重叠） ---------- */
const COVER_COUNT = 14;        // 固定卡片总数（不足循环补位）
const COVER_VISIBLE = 3;       // 中心左右各最多可见 3 张
const COVER_DIST = [0, 0.60, 0.98, 1.30];   // 各层横向位移（×卡片宽）
const COVER_SCALE = [1, 0.82, 0.68, 0.56];  // 各层缩放
const COVER_OPACITY = [1, 0.70, 0.42, 0.24];// 各层透明度
const COVER_BLUR = [0, 1.2, 2.6, 4.2];      // 各层模糊（px）
const COVER_CARD_RATIO = 1;    // 正方形卡片（宽/高 = 1）
// 对等距数组按浮点下标线性插值
function coverSample(arr, t) {
  if (t <= 0) return arr[0];
  const i = Math.floor(t);
  if (i >= arr.length - 1) return arr[arr.length - 1];
  const f = t - i;
  return arr[i] + (arr[i + 1] - arr[i]) * f;
}

function riskCls(c) {
  if (c.p0Pending > 0 || c.failed > 0) return 'risk-high';
  if (c.blocked > 0 || (c.cases > 0 && c.pending / c.cases > 0.4)) return 'risk-mid';
  return 'risk-low';
}

const lerp = (a, b, t) => a + (b - a) * t;
const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function OrbitDeck({ cards, scope, onScope, query, actions }) {
  const q = (query || '').trim().toLowerCase();
  // 搜索过滤：命中项优先，其余保留（轮播需要足够卡片）
  const pool = React.useMemo(() => {
    if (!q) return cards;
    const hit = cards.filter(c => c.id === scope || c.name.toLowerCase().includes(q));
    return hit.length ? hit : cards;
  }, [cards, q, scope]);

  // 固定张数：不足循环补位；多于则取前 N
  const slots = React.useMemo(() => {
    const n = pool.length;
    if (!n) return [];
    return Array.from({ length: COVER_COUNT }, (_, i) => pool[i % n]);
  }, [pool]);

  const stageRef = React.useRef(null);
  const cardRefs = React.useRef([]);
  const progRef = React.useRef(0);       // 连续位置（浮点，表示当前中心卡片下标）
  const dispRef = React.useRef([]);      // 每张卡的显示用浮点位移（缓动）
  const draggingRef = React.useRef(false);
  const dragRef = React.useRef({ startX: 0, startProg: 0, lastX: 0, lastT: 0, v: 0, moved: 0, down: false, captured: false });
  const hoverRef = React.useRef(-1);
  const [dragging, setDragging] = React.useState(false);
  const [sz, setSz] = React.useState({ cw: 200, ch: 294 });

  // 由 scope 初始化中心位置
  const scopeInitRef = React.useRef(false);
  React.useEffect(() => {
    if (scopeInitRef.current) return;
    if (!slots.length) return;
    const hit = slots.findIndex(c => c.id === scope);
    if (hit >= 0) { progRef.current = hit; scopeInitRef.current = true; }
  }, [slots, scope]);

  // 量容器，算卡片尺寸（竖直卡片，coverflow 风格）
  // 只跟随「浏览器窗口」重算：拖动侧栏改变的是容器宽度，不应牵动卡片尺寸
  // （此前 ResizeObserver 盯容器，拖一次侧栏整排卡片逐帧重算 + 重渲）。
  React.useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || 560;
      const h = el.clientHeight || 400;
      // 正方形卡片：高度占容器约 62%，同时受容器宽度约束（要给两侧邻居留空间）
      let ch = Math.min(h * 0.62, 300);
      let cw = ch * COVER_CARD_RATIO;
      // 中间卡 + 两侧一层可见卡的总横向占位约 (1 + 2*COVER_DIST[1]) 张卡宽
      const maxCw = (w - 30) / (1 + 2 * COVER_DIST[1]);
      if (cw > maxCw) { cw = maxCw; ch = cw / COVER_CARD_RATIO; }
      cw = Math.max(120, cw); ch = Math.max(120, ch);
      setSz({ cw, ch });
      paint(0.016);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots.length]);

  // 单帧绘制：写 DOM。每张卡按「相对中心的有符号距离」决定位移/缩放/透明度/模糊。
  const paint = React.useCallback((dt = 0.016) => {
    const n = slots.length;
    if (!n) return;
    const els = cardRefs.current;
    const prog = progRef.current;
    const disp = dispRef.current;
    const k = Math.min(1, dt * 12);      // 卡片位置缓动（跟手更紧）
    for (let i = 0; i < n; i++) {
      const el = els[i];
      if (!el) continue;
      // 有符号最短环距：i 相对当前中心 prog
      let d = i - prog;
      d = ((d + n / 2) % n + n) % n - n / 2;   // 归一到 [-n/2, n/2)
      // 显示用位移缓动（避免跳变）
      let cur = disp[i];
      if (cur == null) cur = d;
      cur += (d - cur) * k;
      disp[i] = cur;
      const ad = Math.abs(cur);
      const sgn = cur < 0 ? -1 : 1;
      // 采样到目标值
      const scale = coverSample(COVER_SCALE, ad);
      const opacity = coverSample(COVER_OPACITY, ad);
      const blur = coverSample(COVER_BLUR, ad);
      const dist = coverSample(COVER_DIST, ad) * sz.cw; // 横向位移
      const x = sgn * dist;
      // 越远越下沉一点（coverflow 层次感）
      const y = Math.min(ad, COVER_VISIBLE + 1) * 10 * -1; // 上层略上移
      const z = Math.round((COVER_VISIBLE + 2 - ad) * 20);
      const isHover = i === hoverRef.current && ad < 0.5;
      const hoverBoost = isHover ? 1.03 : 1;
      el.style.width = sz.cw + 'px';
      el.style.height = sz.ch + 'px';
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${(scale * hoverBoost).toFixed(3)})`;
      el.style.opacity = (ad > COVER_VISIBLE + 0.6 ? 0 : opacity).toFixed(3);
      el.style.zIndex = String(z);
      el.style.filter = (blur > 0.15 && !isHover) ? `blur(${blur.toFixed(2)}px)` : 'none';
      el.style.pointerEvents = ad > COVER_VISIBLE + 0.6 ? 'none' : 'auto';
    }
  }, [slots, sz]);

  // rAF：把 progRef 缓动到目标（点击/键盘设置的目标），拖拽时直接写
  React.useEffect(() => {
    if (!slots.length) return;
    let raf = 0, last = 0;
    const tick = (t) => {
      if (!last) last = t;
      const dt = Math.min((t - last) / 1000, 0.05);
      last = t;
      if (!draggingRef.current) {
        // 无拖拽时：prog 自身不自动前进（coverflow 静态，靠点击/键盘移动）
        // 但若惯性残留，这里可衰减；当前保持静止
      }
      paint(dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [slots.length, paint]);

  const step = (dir) => { progRef.current = Math.round(progRef.current) + dir; };

  const onCardClick = (idx) => {
    if (dragRef.current.moved > 6 || dragRef.current.captured) return;
    const n = slots.length;
    const c = slots[idx];
    if (!c) return;
    // 居中和切换数据同步进行：点哪张 → 同时把该卡转到中间 + 切换统计范围
    let d = idx - Math.round(progRef.current);
    d = ((d + n / 2) % n + n) % n - n / 2;
    progRef.current = Math.round(progRef.current) + d;
    onScope(c.id);
  };

  // ---- 拖拽滑动切换 ----
  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const d = dragRef.current;
    d.startX = e.clientX; d.startProg = progRef.current;
    d.lastX = e.clientX; d.lastT = performance.now();
    d.v = 0; d.moved = 0; d.down = true; d.captured = false;
  };
  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d.down) return;
    const dx = e.clientX - d.startX;
    d.moved = Math.max(d.moved, Math.abs(dx));
    if (!d.captured && d.moved > 6) {
      d.captured = true; draggingRef.current = true; setDragging(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    if (draggingRef.current) {
      const now = performance.now();
      const dtm = Math.max(1, now - d.lastT) / 1000;
      // 拖动距离换算成卡片位移（每 ~140px 一张）
      progRef.current = d.startProg - dx / 140;
      d.v = -(e.clientX - d.lastX) / 140 / dtm;
      d.lastX = e.clientX; d.lastT = now;
      paint(0.016);
    }
  };
  const endDrag = (e) => {
    const d = dragRef.current;
    d.down = false;
    if (!draggingRef.current) return;
    draggingRef.current = false; d.captured = false; setDragging(false);
    e?.currentTarget?.releasePointerCapture?.(e.pointerId);
    // 吸附到最近整数（+惯性方向）
    let target = progRef.current;
    const fling = d.v;
    if (Math.abs(fling) > 1.2) target += Math.sign(fling) * 0.6;
    progRef.current = Math.round(target);
  };
  const endDragWrap = (e) => endDrag(e);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  };

  return (
    <div className={'ov-card ov-orbit' + (dragging ? ' is-dragging' : '')}>
      <div className="ov-panel-head">
        <span className="ov-panel-title">项目进度</span>
      </div>
      <div
        className="ov-orbit-stage"
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDragWrap}
        onPointerCancel={endDragWrap}
        onKeyDown={onKeyDown}
        tabIndex={0}>
        {slots.length === 0 && <div className="ov-orbit-empty"><img src={emptyData} alt=""/><span>没有匹配的项目</span></div>}
        <button type="button" className="ov-cf-arrow ov-cf-prev" aria-label="上一张"
          onClick={() => step(-1)}>‹</button>
        <button type="button" className="ov-cf-arrow ov-cf-next" aria-label="下一张"
          onClick={() => step(1)}>›</button>
        <div className="ov-cf-track" role="listbox" aria-label="项目切换">
          {slots.map((c, i) => (
            <button
              key={c.id + '-' + i}
              ref={el => { cardRefs.current[i] = el; }}
              type="button"
              role="option"
              className="ov-orbit-card ov-cf-card"
              title={`${c.name} · ${c.cases} 条用例 · 已执行 ${c.pct}%`}
              onPointerEnter={() => { hoverRef.current = i; }}
              onPointerLeave={() => { if (hoverRef.current === i) hoverRef.current = -1; }}
              onClick={() => onCardClick(i)}>
              <span className="ov-orbit-glow" aria-hidden="true" />
              <span className="ov-orbit-top">
                <span className="ov-orbit-kicker">{c.id === 'all' ? 'ALL' : c.no}</span>
                <span className={'ov-orbit-dot ' + riskCls(c)} aria-hidden="true" />
              </span>
              <span className="ov-orbit-nm">{c.name}</span>
              <span className="ov-orbit-bot">
                <span className="ov-orbit-pct">{c.pct}<i>%</i></span>
                <span className="ov-orbit-track"><i style={{ width: c.pct + '%' }} /></span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- 执行趋势（近 7 天折线 + hover tooltip） ---------- */
function ExecTrendCard() {
  const { domain } = useApp();
  const [days, setDays] = React.useState(7);
  const [selectedKey, setSelectedKey] = React.useState(null);
  const data = React.useMemo(() => execDailySeries(days), [domain, days]);
  const total = data.reduce((a, b) => a + b.count, 0);
  const selected = data.find(item => item.key === selectedKey) || data[data.length - 1];
  const peak = Math.max(0, ...data.map(item => item.count));
  const [chartHeight,setChartHeight]=React.useState(()=>window.innerHeight<=680?145:window.innerHeight<=780?170:window.innerHeight<=900?200:220);
  React.useEffect(()=>{
    const update=()=>setChartHeight(window.innerHeight<=680?145:window.innerHeight<=780?170:window.innerHeight<=900?200:220);
    window.addEventListener('resize',update);
    return ()=>window.removeEventListener('resize',update);
  },[]);
  const chartData = React.useMemo(() => data.map(item => ({
    date: item.label,
    count: item.count,
  })), [data]);
  const chartConfig = React.useMemo(() => ({
    data: chartData,
    xField: 'date',
    yField: 'count',
    smooth: true,
    height: chartHeight,
    autoFit: true,
    padding: [18, 18, 30, 42],
    color: '#0a7cff',
    lineStyle: { lineWidth: 2 },
    point: {
      size: 3,
      shape: 'circle',
      style: { fill: '#fff', stroke: '#0a7cff', lineWidth: 2 },
    },
    area: {
      style: { fill: 'l(270) 0:#0a7cff 1:#0a7cff', fillOpacity: 0.1 },
    },
    scale: {
      y: { min: 0, nice: true, tickCount: 4 },
    },
    axis: {
      x: { title: false, labelAutoRotate: false, labelAutoHide: false },
      y: { title: false, grid: { line: { style: { stroke: 'rgba(0,0,0,.07)', lineDash: [3, 4] } } } },
    },
    tooltip: {
      title: 'date',
      items: [{ channel: 'y', name: '执行次数' }],
    },
    interaction: { tooltip: { marker: true } },
  }), [chartData, chartHeight]);

  return (
    <section className="ov-card ov-trend">
      <div className="ov-trend-head">
        <div>
          <span className="ov-panel-title">执行趋势</span>
          <span className="ov-panel-sub">近 {days} 天 · 共 {total} 次执行</span>
        </div>
        <div className="ov-trend-range" role="group" aria-label="趋势时间范围">
          {[7, 14, 30].map(value => (
            <button key={value} type="button" className={days === value ? 'active' : ''}
              aria-pressed={days === value} onClick={() => { setDays(value); setSelectedKey(null); }}>
              {value}天
            </button>
          ))}
        </div>
      </div>
      <div className="ov-trend-summary" aria-live="polite">
        <strong>{selected?.count || 0}</strong><span>次执行</span>
        <span className="ov-trend-summary-date">{selected?.label || '暂无日期'}</span>
        <span className="ov-trend-summary-total">日均 {(total / days).toFixed(1)} 次 · 峰值 {peak} 次</span>
      </div>
      <div className="ov-trend-body" aria-label={`近 ${days} 天执行趋势，共 ${total} 次`}>
        <Line {...chartConfig} onReady={plot => {
          plot.on('element:click', event => {
            const datum = event?.data?.data;
            if (datum?.date) {
              const item = data.find(entry => entry.label === datum.date);
              if (item) setSelectedKey(item.key);
            }
          });
        }} />
      </div>
    </section>
  );
}

/* ---------- 底部：失败聚焦 / 模块分布 / 最近更新 ---------- */
function FocusList({ ov, scopeName, onJump }) {
  return (
    <div className="ov-card">
      <div className="ov-panel-head">
        <span className="ov-panel-title">失败 / 阻塞聚焦</span>
        <span className="ov-panel-sub">{scopeName} · 共 {ov.focusCount} 条{ov.focusCount > ov.focus.length ? `，显示前 ${ov.focus.length} 条` : ''}</span>
      </div>
      <div className="ov-bento-body">
        {ov.focus.length === 0
          ? <div className="ov-empty"><img src={emptyData} alt=""/></div>
          : <div className="ov-list">
              {ov.focus.map(it => (
                <div key={it.caseId} className="ov-focus-item"
                  onClick={() => onJump(it.prid, { pid: it.pid, vid: it.vid, fid: it.fid, pri: it.priority, st: it.status })}
                  title={`${it.prName} · ${it.no || ''} ${it.name}`}>
                  <Chip color={it.status === '失败' ? 'danger' : 'warning'} variant="soft" size="sm">{it.status}</Chip>
                  <Chip color={it.priority === 'P0' ? 'danger' : it.priority === 'P1' ? 'warning' : 'default'} variant="soft" size="sm">{it.priority}</Chip>
                  <span className="ov-focus-name">{it.name}</span>
                  {it.module && <span className="ov-focus-mod">{it.module}</span>}
                  <span className="ov-focus-proj">{it.prName}</span>
                </div>
              ))}
            </div>}
      </div>
    </div>
  );
}
function ModuleDist({ ov, onJump }) {
  const max = ov.moduleTop.length ? ov.moduleTop[0].count : 0;
  return (
    <div className="ov-card">
      <div className="ov-panel-head">
        <span className="ov-panel-title">模块分布</span>
        <span className="ov-panel-sub">Top {ov.moduleTop.length || 0}</span>
      </div>
      <div className="ov-bento-body">
        {ov.moduleTop.length === 0
          ? <div className="ov-empty"><img src={emptyTestcase} alt=""/>暂无用例数据</div>
          : <div className="ov-list">
              {ov.moduleTop.map(m => (
                <div key={m.name} className="ov-list-item"
                  onClick={() => m.prid && onJump(m.prid, m.name === '未分类' ? {} : { q: m.name })}
                  title={m.name === '未分类' ? m.name + '（点击查看所属项目）' : '点击查看「' + m.name + '」的用例'}>
                  <span className="ov-list-name">{m.name}</span>
                  <span className="ov-mini-bar"><i style={{ width: (m.count / (max || 1) * 100) + '%' }} /></span>
                  <span className="ov-list-num">{m.count}</span>
                </div>
              ))}
            </div>}
      </div>
    </div>
  );
}
function RecentFiles({ recent, onJump }) {
  return (
    <div className="ov-card">
      <div className="ov-panel-head">
        <span className="ov-panel-title">最近更新文件</span>
      </div>
      <div className="ov-bento-body">
        {recent.files.length === 0
          ? <div className="ov-empty"><img src={emptyData} alt=""/>暂无用例文件</div>
          : <div className="ov-list">
              {recent.files.map(f => {
                const rt = relTime(f.mtime);
                return (
                  <div key={f.fid} className="ov-list-item" onClick={() => onJump(f.prid, { pid: f.pid, vid: f.vid, fid: f.fid })} title={f.name}>
                    <span className="ov-list-name">{f.name}</span>
                    <span className="ov-list-sub">{f.prName}</span>
                    <span className="ov-list-num">{f.executed}/{f.cases}</span>
                    {rt && <span className="ov-rel-time">{rt}</span>}
                  </div>
                );
              })}
            </div>}
      </div>
    </div>
  );
}

/* ---------- 底部：环形进度 + 分布 ---------- */
function Ring({ pct, size = 128, stroke = 13 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.min(pct, 100) / 100);
  return (
    <svg width={size} height={size} role="img" aria-label={`执行进度 ${pct}%`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(0,0,0,.07)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C_PASS} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={off} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset .4s ease' }} />
    </svg>
  );
}
function RatioRow({ label, count, total, color, onClick }) {
  return (
    <ProgressBar aria-label={label} className="ov-ratio-row"
      value={count} maxValue={total || 1} valueLabel={String(count)}
      style={onClick ? { cursor: 'pointer' } : undefined} onClick={onClick}>
      <Label>{label}</Label>
      <ProgressBar.Output />
      <ProgressBar.Track>
        <ProgressBar.Fill style={{ background: color }} />
      </ProgressBar.Track>
    </ProgressBar>
  );
}
/* ---------- 右：执行进度 + 分布概览（合并单卡，替换原项目详情卡） ---------- */
function ProgressCard({ card, cards, scope, onScopeChange, onJump }) {
  const canFilter = scope !== 'all';
  const selectedProject = cards.find(c => c.id === scope);
  const selectedName = scope === 'all' ? '全部项目' : (selectedProject?.name || '');
  const displayName = Array.from(selectedName).length > 8
    ? Array.from(selectedName).slice(0, 8).join('') + '…'
    : selectedName;
  const st = { '通过': card.passed, '失败': card.failed, '阻塞': card.blocked, '未执行': card.pending };
  return (
    <div className="ov-card ov-progress">
      <div className="ov-panel-head ov-progress-head">
        <span className="ov-panel-title">执行进度<span className="ov-panel-sub">{card.executed} / {card.cases}</span></span>
        <div className="ov-scope-select" style={{ marginLeft: 'auto' }} title={selectedName}>
          <SelectField label="查看范围" selectedKey={scope} onSelectionChange={k => onScopeChange(String(k))}>
            <ListBoxItem key="all" id="all">全部项目</ListBoxItem>
            {cards.map(c => <ListBoxItem key={c.id} id={c.id}>{c.name}</ListBoxItem>)}
          </SelectField>
          <span className="ov-scope-value" aria-hidden="true">{displayName}</span>
        </div>
      </div>
      <div className="ov-ring-body">
        <div className="ov-ring-wrap">
          <Ring pct={card.pct} size={150} stroke={15} />
          <div className="ov-ring-center">
            <div className="num">{card.pct}%</div>
            <div className="sub">执行进度</div>
          </div>
        </div>
        <div className="ov-ring-legend">
          <div className="ov-ring-legend-item"><i style={{ background: C_PASS }} />通过<b>{card.passed}</b></div>
          <div className="ov-ring-legend-item"><i style={{ background: C_FAIL }} />失败<b>{card.failed}</b></div>
          <div className="ov-ring-legend-item"><i style={{ background: C_BLOCK }} />阻塞<b>{card.blocked}</b></div>
          <div className="ov-ring-legend-item"><i style={{ background: C_PEND }} />未执行<b>{card.pending}</b></div>
        </div>
      </div>
      <div className="ov-progress-divider" />
      <div className="ov-ratio-cols">
        <div>
          <div className="ov-ratio-col-title">优先级分布</div>
          <div className="ov-ratio">
            <RatioRow label="P0" count={card.p0} total={card.cases} color={PRI_COLOR.P0} onClick={canFilter ? () => onJump(scope, { pri: 'P0' }) : undefined} />
            <RatioRow label="P1" count={card.p1} total={card.cases} color={PRI_COLOR.P1} onClick={canFilter ? () => onJump(scope, { pri: 'P1' }) : undefined} />
            <RatioRow label="P2" count={card.p2} total={card.cases} color={PRI_COLOR.P2} onClick={canFilter ? () => onJump(scope, { pri: 'P2' }) : undefined} />
          </div>
        </div>
        <div>
          <div className="ov-ratio-col-title">状态分布</div>
          <div className="ov-ratio">
            <RatioRow label="通过" count={st['通过']} total={card.cases} color={C_PASS} onClick={canFilter ? () => onJump(scope, { st: '通过' }) : undefined} />
            <RatioRow label="失败" count={st['失败']} total={card.cases} color={C_FAIL} onClick={canFilter ? () => onJump(scope, { st: '失败' }) : undefined} />
            <RatioRow label="阻塞" count={st['阻塞']} total={card.cases} color={C_BLOCK} onClick={canFilter ? () => onJump(scope, { st: '阻塞' }) : undefined} />
            <RatioRow label="未执行" count={st['未执行']} total={card.cases} color={C_PEND} onClick={canFilter ? () => onJump(scope, { st: '未执行' }) : undefined} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- 首页 ---------- */
// 首屏下方区域延迟挂载：让 KPI + 主区先绘制，把一次长任务拆成两段。
// 低配机器（4x CPU 降速）实测首屏 longtask 从 ~760ms 明显下降。
function Deferred({ children }) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    // 两帧后再挂载：第一帧完成首屏绘制，第二帧避开布局高峰
    let id2;
    const id1 = requestAnimationFrame(() => { id2 = requestAnimationFrame(() => setMounted(true)); });
    return () => { cancelAnimationFrame(id1); if (id2) cancelAnimationFrame(id2); };
  }, []);
  return mounted ? children : null;
}

export default function StatsPage({ actions }) {
  const { domain } = useApp();
  const model = React.useMemo(() => collectProjectCards(domain), [domain]);
  const { cards, all, totals } = model;
  const [scope, setScope] = React.useState('all');
  const [query, setQuery] = React.useState('');

  // 项目被删除 / 重载后 scope 失效 → 回到全部
  React.useEffect(() => {
    if (scope !== 'all' && !cards.some(c => c.id === scope)) setScope('all');
  }, [cards, scope]);

  const scopedPrid = scope === 'all' ? null : scope;
  const card = scope === 'all' ? all : (cards.find(c => c.id === scope) || all);
  const scopedOv = React.useMemo(() => collectOverviewStats(domain, { prid: scopedPrid }), [domain, scopedPrid]);
  const recent = React.useMemo(() => collectRecentFiles(domain, 8, { prid: scopedPrid }), [domain, scopedPrid]);
  const board = React.useMemo(() => collectBoard(domain, scope), [domain, scope]);
  const poolCards = React.useMemo(() => [all, ...cards], [all, cards]);

  const onSelectPlatform = React.useCallback((it) => {
    if (it.pid) actions.selectNode({ type: 'platform', prid: it.prid, pid: it.pid });
    else actions.selectNode({ type: 'project', prid: it.prid });
  }, [actions]);

  if (!domain.projects.length) {
    return (
      <div className="ov-page ov-empty-wrap">
        <div className="ov-card ov-empty-page">
          <img className="ico" src={emptyData} alt="" />
          <div className="sub">拖入文件夹或点击新增开始管理测试用例</div>
          {/* <Button size="sm" variant="primary" onPress={() => actions.openNewItem && actions.openNewItem()}>新增项目</Button> */}
        </div>
      </div>
    );
  }

  return (
    <div className="ov-page">
      <KpiRow all={all} totals={totals} />
      <section className="ov-main">
        <TaskBoard groups={board.groups} query={query} scope={scope}
          onJump={actions.jumpProject} onScope={setScope} onSelectPlatform={onSelectPlatform} />
        <OrbitDeck cards={poolCards} scope={scope} onScope={setScope} query={query} actions={actions} />
        <ProgressCard card={card} cards={cards} scope={scope} onScopeChange={setScope} onJump={actions.jumpProject} />
      </section>
      <Deferred>
        <section className="ov-bento">
          <ExecTrendCard />
          <FocusList ov={scopedOv} scopeName={card.name} onJump={actions.jumpProject} />
          <ModuleDist ov={scopedOv} onJump={actions.jumpProject} />
          <RecentFiles recent={recent} onJump={actions.jumpProject} />
        </section>
      </Deferred>
    </div>
  );
}
