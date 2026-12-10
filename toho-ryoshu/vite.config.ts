import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// GitHub Pages 等のサブパスで公開する場合は VITE_BASE_PATH=/リポジトリ名/ を指定
export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: '東方領主 ― 百花の館 ―',
        short_name: '百花の館',
        lang: 'ja',
        display: 'fullscreen',
        orientation: 'portrait',
        background_color: '#0b0608',
        theme_color: '#0b0608',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,json}'],
        // 内蔵AIの部品（約12MB）は、使う人だけが初回に取得して保存する
        globIgnores: ['**/lib-*.js', '**/localWorker-*.js'],
        runtimeCaching: [{ urlPattern: /\/assets\/(lib|localWorker)-[^/]+\.js$/, handler: 'CacheFirst', options: { cacheName: 'local-ai-code', expiration: { maxEntries: 6 } } }],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 2000 },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] },
});
