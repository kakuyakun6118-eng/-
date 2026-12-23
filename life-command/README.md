# LIFE COMMAND 2027

年間目標を毎日の行動に落とし込むための、個人専用アプリ(PWA)。
主要画面は「ホーム / 目標 / ToDo / 予定」の4つ。設定は右上のアイコンから開く。

同じリポジトリの旅行アプリとは独立している。GitHub Pages への自動公開の対象にもなっていない。

## 個人データの扱い(重要)

- **ソースコード、テスト、ビルド結果に個人データを入れない。** 目標名や金額は、非公開の初期データファイル(JSON)をアプリで読み込んで登録する。
- `VITE_SUPABASE_*` が未設定のビルドは、外部と一切通信しない。データは端末のブラウザ(IndexedDB)だけに保存される。
- 公開前に、初期データの内容が混ざっていないか検査する。
  `npm run build && npm run check:private -- <初期データ.json>`

## 開発

```
npm install
npm run dev         # 開発
npm run build       # 型チェックと本番ビルド
npm test            # 単体テスト
npm run e2e         # 画面操作のテスト(iPhone相当の画面サイズのChromium)
```

- `src/lib` 計算・保存・同期(画面なし) / `src/modules` 目標ごとの個別管理 / `src/screens` 画面
- 成果の判定は `src/lib/logic.ts` の `outcome`。ToDoの完了率とは独立していて、実績が未入力なら「未確認」になる。
- `supabase/rls-test.sql` は、素の PostgreSQL でアクセス制御を確かめるテスト。

## 公開の手順(クラウド同期あり)

1. Supabase でプロジェクトを作り、SQL Editor で `supabase/schema.sql` を実行する。
2. Authentication の設定で**新規登録(Sign up)を無効**にし、管理画面から自分のユーザーを1人だけ作る。
3. Vercel に接続し、Root Directory を `life-command` にする。
4. Vercel の環境変数に `VITE_SUPABASE_URL` と `VITE_SUPABASE_ANON_KEY`(公開用のキー)を設定する。`service_role` キーは絶対に入れない。
5. 公開URLを iPhone の Safari で開き、共有 →「ホーム画面に追加」。追加したアイコンから開いてログインし、初期データを読み込む。

写真はクラウドに送らず、端末とJSONバックアップだけに保存する。

## データを失わないために

- 復元やクラウドとの競合解決の前には、今のデータを端末内に自動で退避する(直近5件)。
- 2台の両方に変更があるときは、自動で上書きせず、どちらを使うか確認する。
- Safari のタブとホーム画面のアプリでは保存場所が別になる。初期データはホーム画面のアプリで読み込む。
- クラウド同期を使わない場合は、月に1回はバックアップを書き出す。
