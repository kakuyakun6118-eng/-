import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import vercel from "./vercel.json";

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  // 設定画面に表示し、端末が最新ビルドで動いているかを確認できるようにする。
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"),
  },
  // 本番と同じセキュリティヘッダーで動作確認する。
  preview: { headers: Object.fromEntries(vercel.headers[0].headers.map((h) => [h.key, h.value])) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 入力途中に勝手に再読み込みされないよう、更新は本人の操作で適用する。
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icons/icon-180.png"],
      manifest: {
        name: "LIFE COMMAND 2027",
        short_name: "LIFE COMMAND",
        description: "年間目標達成・行動管理アプリ",
        lang: "ja",
        start_url: ".",
        display: "standalone",
        orientation: "portrait",
        background_color: "#0b0b0b",
        theme_color: "#0b0b0b",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: { globPatterns: ["**/*.{js,css,html,png,svg,ico}"] },
    }),
  ],
});
