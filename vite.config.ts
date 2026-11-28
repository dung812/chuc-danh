/// <reference types="vitest/config" />
import { webcrypto } from 'node:crypto';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// base '/' keeps every asset URL root-relative so the same build works on
// *.pages.dev and on a custom domain without any change.
export default defineConfig(async () => {
  // Node 18 has no global `crypto` and the service-worker builder (workbox -> terser) needs it: set it before that plugin loads.
  (globalThis as { crypto?: unknown }).crypto ??= webcrypto;
  const { VitePWA } = await import('vite-plugin-pwa');

  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      // Offline: the whole app (code, lazy chunks, fonts, icons) is precached on the first visit. A new version is NOT applied
      // by itself: the user sees "Có phiên bản mới" and chooses when to reload (an open Excel list lives in memory).
      VitePWA({
        registerType: 'prompt',
        injectRegister: false, // registered in src/pwa.ts (no inline script: the CSP forbids it)
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'In bảng chức danh',
          short_name: 'Bảng chức danh',
          description: 'Thiết kế và in bảng chức danh. Chạy trên máy bạn, không gửi dữ liệu đi đâu.',
          lang: 'vi',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#f4f3ef',
          theme_color: '#b83227',
          icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Not minified on purpose: the minifier (terser) runs in worker threads that have no global `crypto` on Node 18. The file is small anyway.
          mode: 'development',
          disableDevLogs: true,
          globPatterns: ['**/*.{js,css,html,woff2,woff,png,svg,webmanifest}'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true, // the very first visit is already served by the worker (no second visit needed to work offline)
          navigateFallback: '/index.html',
        },
      }),
    ],
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  };
});
