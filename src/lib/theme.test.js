import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_KEY, REVEAL_RADIUS, REVEAL_DURATION,
  readTheme, writeTheme, applyTheme, resolveInitialTheme,
  prefersReducedMotion, revealKeyframes,
} from './theme.js';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    data,
  };
}

function fakeRoot() {
  const classes = new Set();
  const attrs = {};
  const style = {};
  return {
    classList: {
      toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); },
      contains: (name) => classes.has(name),
    },
    setAttribute: (k, v) => { attrs[k] = v; },
    style,
    attrs,
    classes,
  };
}

test('读取主题只认 light / dark，其余一律忽略', () => {
  assert.equal(readTheme(fakeStorage({ [THEME_KEY]: 'dark' })), 'dark');
  assert.equal(readTheme(fakeStorage({ [THEME_KEY]: 'light' })), 'light');
  assert.equal(readTheme(fakeStorage({ [THEME_KEY]: 'blue' })), null);
  assert.equal(readTheme(fakeStorage()), null);
  assert.equal(readTheme(null), null);
});

test('写入主题落到 storage，异常存储不抛错', () => {
  const storage = fakeStorage();
  writeTheme('dark', storage);
  assert.equal(storage.data[THEME_KEY], 'dark');
  assert.doesNotThrow(() => writeTheme('dark', null));
  assert.doesNotThrow(() => writeTheme('dark', { setItem() { throw new Error('denied'); } }));
});

test('applyTheme 同步 class、data-theme 与 color-scheme', () => {
  const root = fakeRoot();
  applyTheme('dark', root);
  assert.ok(root.classList.contains('dark'));
  assert.equal(root.attrs['data-theme'], 'dark');
  assert.equal(root.style.colorScheme, 'dark');
  applyTheme('light', root);
  assert.ok(!root.classList.contains('dark'));
  assert.equal(root.attrs['data-theme'], 'light');
  assert.equal(root.style.colorScheme, 'light');
});

test('首次主题：用户选择优先，其次跟随系统', () => {
  const win = (dark) => ({ matchMedia: (q) => ({ matches: q.includes('dark') ? dark : false }) });
  assert.equal(resolveInitialTheme(fakeStorage({ [THEME_KEY]: 'light' }), win(true)), 'light');
  assert.equal(resolveInitialTheme(fakeStorage(), win(true)), 'dark');
  assert.equal(resolveInitialTheme(fakeStorage(), win(false)), 'light');
  assert.equal(resolveInitialTheme(fakeStorage(), null), 'light');
});

test('遮罩关键帧从点击处扩到 535px', () => {
  const frames = revealKeyframes(120, 48);
  assert.equal(frames.length, 2);
  assert.equal(frames[0].clipPath, 'circle(0px at 120px 48px)');
  assert.equal(frames[1].clipPath, 'circle(' + REVEAL_RADIUS + 'px at 120px 48px)');
  assert.equal(REVEAL_RADIUS, 535);
  assert.equal(REVEAL_DURATION, 1450);
  assert.equal(revealKeyframes(1, 2, 10)[1].clipPath, 'circle(10px at 1px 2px)');
});

test('减少动态效果时不做动画', () => {
  const win = { matchMedia: (q) => ({ matches: q.includes('reduced-motion') }) };
  assert.equal(prefersReducedMotion(win), true);
  assert.equal(prefersReducedMotion(null), false);
});
