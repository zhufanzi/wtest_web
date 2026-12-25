import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/globals.css';
import App from './App.jsx';
import { installScrollbarAutoHide } from './lib/scrollbar.js';
import { applyTheme, resolveInitialTheme } from './lib/theme.js';
import faviconUrl from './assets/favicon.png';

// 浏览器 tab 图标：由 Vite 打包出带 hash 的资源路径，这里动态写入 head
const iconLink = document.querySelector('link[rel="icon"]') || document.createElement('link');
iconLink.rel = 'icon';
iconLink.type = 'image/png';
iconLink.href = faviconUrl;
if (!iconLink.parentNode) document.head.appendChild(iconLink);

installScrollbarAutoHide();

// 首屏先定好主题，避免深色用户看到一瞬间的浅色闪烁
applyTheme(resolveInitialTheme(window.localStorage, window));

createRoot(document.getElementById('root')).render(
  <React.StrictMode><App /></React.StrictMode>
);
