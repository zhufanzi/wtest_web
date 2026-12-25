import React from 'react';
import { IconPlus, IconProject, IconDoc } from '../common/Icons.jsx';

/** 展开后左右两个入口各自离中心的距离（px）。 */
export const LIQUID_OFFSET = 84;

/**
 * 液态融合新增按钮。
 *
 * 三个圆点放在同一个 SVG 滤镜容器里（模糊 + alpha 对比度）：
 * 距离拉开时连接处会像水滴一样拉细、断开，合拢时又融回同一滴。
 * 图标层不参与滤镜，保证图标始终清晰。
 * 加号旋转 45° 即为关闭键；再点一次，两个入口带过冲弹性回收。
 */
export default function LiquidCreateButton({ onCreateProject, onCreateCase, onOpenChange }){
  const [open,setOpen]=React.useState(false);

  const toggle=React.useCallback(()=>{
    setOpen(prev=>{
      const next=!prev;
      if(onOpenChange) onOpenChange(next);
      return next;
    });
  },[onOpenChange]);

  // 展开时按 Esc 收起，避免焦点留在已隐藏的入口上
  React.useEffect(()=>{
    if(!open) return undefined;
    const onKey=(e)=>{ if(e.key==='Escape'){ setOpen(false); if(onOpenChange) onOpenChange(false); } };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[open,onOpenChange]);

  const run=(fn)=>()=>{ setOpen(false); if(onOpenChange) onOpenChange(false); if(fn) fn(); };

  return <div className={'sb-liquid'+(open?' is-open':'')}>
    <svg className="sb-liquid-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <filter id="sb-liquid-goo" x="-20%" y="-80%" width="140%" height="260%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur"/>
          <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 26 -11" result="goo"/>
        </filter>
      </defs>
    </svg>

    <div className="sb-liquid-goo" aria-hidden="true">
      <span className="sb-liquid-blob sb-liquid-blob-l"/>
      <span className="sb-liquid-blob sb-liquid-blob-c"/>
      <span className="sb-liquid-blob sb-liquid-blob-r"/>
    </div>

    <button type="button" className="sb-liquid-hit sb-liquid-hit-l" title="新建项目" aria-label="新建项目"
      tabIndex={open?0:-1} aria-hidden={!open} onClick={run(onCreateProject)}>
      <IconProject size={18}/>
    </button>
    <button type="button" className="sb-liquid-hit sb-liquid-hit-c" title={open?'收起':'新增'} aria-label={open?'收起':'新增'}
      aria-expanded={open} onClick={toggle}>
      <span className="sb-liquid-plus"><IconPlus size={18}/></span>
    </button>
    <button type="button" className="sb-liquid-hit sb-liquid-hit-r" title="新建用例" aria-label="新建用例"
      tabIndex={open?0:-1} aria-hidden={!open} onClick={run(onCreateCase)}>
      <IconDoc size={18}/>
    </button>

    <span className="sb-liquid-tag sb-liquid-tag-l" aria-hidden="true">新建项目</span>
    <span className="sb-liquid-tag sb-liquid-tag-c" aria-hidden="true">新增</span>
    <span className="sb-liquid-tag sb-liquid-tag-r" aria-hidden="true">新建用例</span>
  </div>;
}
