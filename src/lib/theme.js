/**
 * 主题切换：light / dark。
 *
 * 深色主题由两层组成：
 *   1. html.dark —— HeroUI 自带的深色令牌（按钮、输入框、表格、弹窗等组件自动变深）；
 *   2. globals.css 里 html.dark 的平台自有样式覆盖（玻璃卡片、侧栏、页头等）。
 *
 * 切换动效用径向揭示（Circular Reveal）：以点击处为圆心，把遮罩半径扩到 535px，
 * 1.45 秒内深色从点击处逐步铺开，内容位置完全不动。
 */

export const THEME_KEY = 'wtest-theme';
export const REVEAL_RADIUS = 535;
export const REVEAL_DURATION = 1450;
/** 扩到 535px 后继续铺满视口所需的时间，避免未覆盖区域在切换瞬间闪屏。 */
export const COVER_DURATION = 320;

export function readTheme(storage) {
  try {
    const value = storage && storage.getItem(THEME_KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

export function writeTheme(theme, storage) {
  try {
    if (storage) storage.setItem(THEME_KEY, theme);
  } catch {
    /* 隐私模式下 localStorage 不可写：忽略即可 */
  }
}

/** 把主题写进根元素：class 供 HeroUI 用，data-theme 供自定义样式用。 */
export function applyTheme(theme, root) {
  if (!root) return;
  root.classList.toggle('dark', theme === 'dark');
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
}

/** 首次进入：优先用户上次的选择，其次跟随系统。 */
export function resolveInitialTheme(storage, win) {
  const saved = readTheme(storage);
  if (saved) return saved;
  const prefersDark = !!(win && win.matchMedia && win.matchMedia('(prefers-color-scheme: dark)').matches);
  return prefersDark ? 'dark' : 'light';
}

export function prefersReducedMotion(win) {
  return !!(win && win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/**
 * 点击处到视口最远角的距离：遮罩必须扩到这个半径才能盖住整屏。
 * 只扩到 535px 会在切换主题时留下一圈未覆盖的旧主题区域，看起来就是闪屏。
 */
export function coverRadius(x, y, width, height) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const dx = Math.max(Number(x) || 0, w - (Number(x) || 0));
  const dy = Math.max(Number(y) || 0, h - (Number(y) || 0));
  return Math.ceil(Math.sqrt(dx * dx + dy * dy));
}

const circleAt = (radius, x, y) => 'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)';

/** 遮罩关键帧：从点击处半径 0 扩到目标半径。 */
export function revealKeyframes(x, y, radius = REVEAL_RADIUS) {
  return [
    { clipPath: circleAt(0, x, y) },
    { clipPath: circleAt(radius, x, y) },
  ];
}

/**
 * 一条连续时间线上的两段扩张：0 → 535px 占前 82%，再顺势铺满整屏。
 *
 * 之前把它写成两条首尾相接的动画，第一条结束后要重新启动第二条，
 * 中间有停顿和重新加速，看起来像"铺满了又重新铺一次"。
 * 这里用带 offset 的关键帧，下一次扩张接着上一次的速度走，没有接缝。
 */
export function coverKeyframes(x, y, radius = REVEAL_RADIUS, cover = radius, ratio = 0.82) {
  if (!(cover > radius)) return revealKeyframes(x, y, radius);
  return [
    { clipPath: circleAt(0, x, y), offset: 0, easing: 'cubic-bezier(.32, .72, .28, 1)' },
    { clipPath: circleAt(radius, x, y), offset: ratio, easing: 'ease-out' },
    { clipPath: circleAt(cover, x, y), offset: 1 },
  ];
}

/**
 * 径向揭示切换主题。
 *
 * 遮罩用「目标主题的背景色」绘制并从点击处扩散，动画结束后再真正切换根元素主题，
 * 遮罩与新主题同色，切换瞬间看不出接缝。
 */
export async function circularReveal({
  theme, x, y,
  doc = typeof document !== 'undefined' ? document : null,
  win = typeof window !== 'undefined' ? window : null,
  radius = REVEAL_RADIUS,
  duration = REVEAL_DURATION,
} = {}) {
  const root = doc && doc.documentElement;
  const storage = win && win.localStorage;
  if (!doc || !doc.body || !root || prefersReducedMotion(win) || typeof doc.createElement !== 'function') {
    applyTheme(theme, root);
    writeTheme(theme, storage);
    return { animated: false };
  }

  const overlay = doc.createElement('div');
  overlay.className = 'theme-reveal theme-reveal-' + theme;
  overlay.style.setProperty('--reveal-x', x + 'px');
  overlay.style.setProperty('--reveal-y', y + 'px');
  doc.body.appendChild(overlay);

  if (typeof overlay.animate !== 'function') {
    applyTheme(theme, root);
    writeTheme(theme, storage);
    overlay.remove();
    return { animated: false };
  }

  // 535px 只能盖住点击处周围一片，直接换主题会让屏幕其余部分"啪"地变黑。
  // 所以一条动画直接扩到整屏：535px 落在 82% 的时间点上，之后顺势铺满，没有第二段重启。
  const cover = coverRadius(x, y, win ? win.innerWidth : 0, win ? win.innerHeight : 0);
  const total = cover > radius ? duration + COVER_DURATION : duration;
  const ratio = total > 0 ? duration / total : 1;
  const animation = overlay.animate(coverKeyframes(x, y, radius, cover, ratio), {
    duration: total,
    easing: 'linear',
    fill: 'forwards',
  });
  try {
    await animation.finished;
  } catch {
    /* 动画被中断也要保证主题最终切换 */
  }

  applyTheme(theme, root);
  writeTheme(theme, storage);

  // 遮罩与新主题同色，直接移除会让卡片/侧栏"弹"出来；淡出一次过渡更自然。
  try {
    await overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out' }).finished;
  } catch {
    /* 淡出失败不影响主题已落地 */
  }
  overlay.remove();
  return { animated: true };
}
