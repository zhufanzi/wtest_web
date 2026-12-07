/**
 * 全局滚动条行为：默认隐藏，滚动时显示，停止滚动 900ms 后淡出。
 *
 * 实现方式：单一全局 scroll 监听（捕获阶段，passive）。
 * 只有真正的滚动容器才会派发 scroll 事件，因此无需逐容器绑定监听，
 * 也不会因为事件冒泡把父容器误点亮。
 *
 * 与 globals.css 顶部的 .is-scrolling 规范配合：
 *   - 静止态 thumb 透明（滚动条槽位恒定 6px，避免出现/消失引发布局抖动）
 *   - 滚动态由 .is-scrolling 让 thumb 显形
 */

const HIDE_DELAY = 900;   // 停止滚动后多久淡出（ms）

const timers = new WeakMap();
const known = new WeakSet();   // 已判定为滚动容器的元素，跳过重复样式计算
let installed = false;

function isScrollTarget(el) {
  if (!(el instanceof HTMLElement)) return false;
  // 文档级滚动（window / html / body）直接放行
  if (el === document.documentElement || el === document.body) return true;
  if (known.has(el)) return true;

  const cs = getComputedStyle(el);
  const canY = /auto|scroll|overlay/.test(cs.overflowY) && el.scrollHeight - el.clientHeight > 1;
  const canX = /auto|scroll|overlay/.test(cs.overflowX) && el.scrollWidth - el.clientWidth > 1;
  if (canY || canX) { known.add(el); return true; }
  return false;
}

function onScroll(e) {
  const el = e.target;
  if (!isScrollTarget(el)) return;

  el.classList.add('is-scrolling');

  const prev = timers.get(el);
  if (prev) clearTimeout(prev);
  timers.set(el, setTimeout(() => {
    el.classList.remove('is-scrolling');
    timers.delete(el);
  }, HIDE_DELAY));
}

/** 安装全局行为（幂等，重复调用无副作用） */
export function installScrollbarAutoHide() {
  if (installed) return;
  installed = true;
  // scroll 事件不冒泡，必须 capture 才能接收到所有滚动容器的事件
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
}
