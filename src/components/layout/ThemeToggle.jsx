import React from 'react';
import { IconSun, IconMoon } from '../common/Icons.jsx';
import { circularReveal, resolveInitialTheme } from '../../lib/theme.js';

/**
 * 日月切换按钮（侧栏品牌区右上角）。
 *
 * 点击时以按钮中心为圆心做径向揭示：遮罩半径在 1.45 秒内扩到 535px，
 * 深色（或浅色）从点击处逐步铺开，页面内容位置完全不动。
 */
export default function ThemeToggle(){
  const [theme,setTheme]=React.useState(()=>resolveInitialTheme(
    typeof window==='undefined'?null:window.localStorage,
    typeof window==='undefined'?null:window,
  ));

  const onClick=React.useCallback(async (event)=>{
    const next = theme==='dark' ? 'light' : 'dark';
    const button = event.currentTarget;
    const rect = button.getBoundingClientRect();
    const x = Math.round(event.clientX || rect.left + rect.width/2);
    const y = Math.round(event.clientY || rect.top + rect.height/2);
    setTheme(next);
    await circularReveal({ theme: next, x, y });
  },[theme]);

  const dark = theme==='dark';
  return <button
    type="button"
    className="sb-theme-btn"
    title={dark?'切换到浅色主题':'切换到深色主题'}
    aria-label={dark?'切换到浅色主题':'切换到深色主题'}
    onClick={onClick}
  >
    {dark ? <IconSun size={16}/> : <IconMoon size={16}/>}
  </button>;
}
