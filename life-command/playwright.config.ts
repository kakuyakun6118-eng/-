import { defineConfig, devices } from "@playwright/test";
const iphone = devices["iPhone 13"];
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 40000,
  use: {
    baseURL: "http://localhost:4317", viewport: iphone.viewport, isMobile: true, hasTouch: true, userAgent: iphone.userAgent,
    locale: "ja-JP", timezoneId: "America/New_York", // 端末が海外時間でも日本時間で動くことを確認する
    launchOptions: process.env.CI ? {} : { executablePath: "/opt/pw-browsers/chromium" },
  },
  projects: [
    { name: "local", testIgnore: /cloud/ },
    { name: "cloud", testMatch: /cloud/, use: { baseURL: "http://localhost:4318", serviceWorkers: "block" } },
  ],
  webServer: [
    { command: "npx vite build --outDir dist && npx vite preview --outDir dist --port 4317 --strictPort", port: 4317 },
    {
      command: "npx vite build --outDir node_modules/.cloud-dist && npx vite preview --outDir node_modules/.cloud-dist --port 4318 --strictPort", port: 4318,
      env: { VITE_SUPABASE_URL: "https://example.supabase.co", VITE_SUPABASE_ANON_KEY: "test-anon-key" },
    },
  ],
});
