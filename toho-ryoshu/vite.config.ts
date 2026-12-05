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
        orientation: 'landscape',
        background_color: '#0b0608',
        theme_color: '#0b0608',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webp,json}'], maximumFileSizeToCacheInBytes: 8 * 1024 * 1024 },
    }),
  ],
  build: { chunkSizeWarningLimit: 2000 },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] },
});
