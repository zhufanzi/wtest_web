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

/** 遮罩关键帧：从点击处半径 0 扩到目标半径。 */
export function revealKeyframes(x, y, radius = REVEAL_RADIUS) {
  return [
    { clipPath: 'circle(0px at ' + x + 'px ' + y + 'px)' },
    { clipPath: 'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)' },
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

  const animation = overlay.animate(revealKeyframes(x, y, radius), {
    duration,
    easing: 'cubic-bezier(.65, 0, .35, 1)',
    fill: 'forwards',
  });
  try {
    await animation.finished;
  } catch {
    /* 动画被中断也要保证主题最终切换 */
  }
  applyTheme(theme, root);
  writeTheme(theme, storage);
  overlay.remove();
  return { animated: true };
}
