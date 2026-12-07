import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const API_BASE = process.env.VITE_API_BASE || 'https://wlw.wlu0211.workers.dev';
const proxy = { '/api': { target: API_BASE, changeOrigin: true, secure: true } };

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    proxy,
    // Windows 下编辑器/工具的原子写入会短暂产生 .*.tmpdir/*.tmp，chokidar 盯上后
    // 遇文件被锁会抛 EBUSY 直接把 dev server 打挂（已发生两次）。显式忽略这些临时目录。
    watch: {
      ignored: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/.*.tmpdir/**'],
    },
  },
  preview: { proxy },
});


