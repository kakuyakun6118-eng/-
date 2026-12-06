import { defineConfig } from '@playwright/test';

// iPhone 縦画面（主）と横画面の各サイズで検証（実機ではありません）
const touch = { hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:4173', trace: 'off' },
  webServer: { command: 'npx vite build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: false, timeout: 120_000 },
  projects: [
    { name: 'iPhone 縦 393x852', use: { viewport: { width: 393, height: 852 }, ...touch } },
    { name: 'iPhone 縦 402x874', use: { viewport: { width: 402, height: 874 }, ...touch } },
    { name: 'iPhone 874x402', use: { viewport: { width: 874, height: 402 }, ...touch } },
    { name: 'iPhone 844x390', use: { viewport: { width: 844, height: 390 }, ...touch } },
  ],
});
