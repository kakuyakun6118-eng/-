# 東方領主 ― 百花の館 ―

中世東洋の架空世界で若き大領主として邸宅生活を送る、大人向け箱庭型恋愛シミュレーション（iPhone横画面・PWA）。
このフォルダは同リポジトリの「NY旅のしおり」とは完全に独立したプロジェクトです（専用リポジトリへ移す予定）。

- 現在の版: **v0.1.0（Phase 1：基本ゲーム）** → [docs/03_v0.1.0_報告.md](docs/03_v0.1.0_報告.md)
- 設計書: [docs/00_設計書.md](docs/00_設計書.md)
- 初期女性30人: [docs/02_初期女性30人.md](docs/02_初期女性30人.md)
- イラスト制作依頼一覧: [design/illustrations.csv](design/illustrations.csv)

## 遊び方（開発用）

```bash
npm install
npm run dev          # 開発サーバー
npm run build        # 公開用ビルド（dist/）
npm test             # 単体テスト
npm run e2e          # iPhone 横画面サイズでのブラウザテスト
npm run assets:check # 画像素材の検査
npm run design       # 人物設定(design/characters.mjs)から一覧・JSON・CSVを再生成
```

操作: 左下のジョイスティック／地面をタップで移動、人物をタップまたは「話す」で会話、ピンチで拡大縮小、右上のミニマップをタップで高速移動。
PCでは WASD・矢印キーで移動、Space で話す、E で調べる。

## 画像の差し替え

`public/assets/chars/C001/portrait_C001_default_normal_front.webp` のように、人物IDのフォルダに人物IDを含むファイル名で置き、`npm run assets:check` を実行します。PNG/JPEG のままでも使えます。無い画像は自動で代わりの画像（最後は仮素材）になります。
