# 会話の中継サーバー（AI会話を使うための設定）

AI会話（Claude Haiku 5.5）を使うには、APIキーを預かる「中継サーバー」が必要です。
APIキーをゲーム（ブラウザ）に置くと誰でも読み取れてしまうため、キーは中継サーバーにだけ保管します。
ゲームに入れるのは、中継サーバーのURLと、自分で決めた「合言葉」だけです。

すべて iPhone の Safari でも設定できます（パソコンは不要です）。

## 費用
- **Anthropic API**：使った分だけの従量課金（Claude Code や Claude.ai の契約とは別です）。
  Claude Haiku 5.5 の料金は、入力100万トークンあたり $0.10、出力100万トークンあたり $0.50 です。
  会話1回はおおよそ入力2,000〜3,000・出力200〜500トークン程度の見込みで、計算上は1回あたり0.1円前後です（実際の使用量は Anthropic Console の利用状況で確かめてください）。
- **Cloudflare Workers**：無料プラン（1日10万回まで）で足ります。
- 使いすぎ防止のため、**Anthropic Console で月の利用上限（Spend limit）を必ず設定してください。**

## 手順

### 1. Anthropic の API キーを作る
1. https://console.anthropic.com にアカウントを作る（Claude.ai とは別のアカウントです）
2. Billing でクレジットを購入し、Limits で月の上限を設定する
3. API Keys →「Create Key」でキーを作り、表示されたキー（`sk-ant-…`）を控える
   （このキーは誰にも見せず、チャットにも貼らないでください）

### 2. Cloudflare の準備
1. https://dash.cloudflare.com にアカウントを作る（無料プラン）
2. 左のメニュー「Workers & Pages」を一度開く（初回は workers.dev のサブドメイン名を決める画面が出ます）
3. 画面右側などに表示される **Account ID** を控える
4. 右上の人型アイコン → My Profile → API Tokens →「Create Token」→ テンプレート **Edit Cloudflare Workers** を選んで作成し、トークンを控える

### 3. GitHub に秘密の設定を登録する
リポジトリ `toho-ryoshu` の Settings → Secrets and variables → Actions →「New repository secret」で、次の4つを登録します。
（ここに登録した値は暗号化され、公開リポジトリでも他人には見えません）

| 名前 | 中身 |
|---|---|
| `ANTHROPIC_API_KEY` | 手順1のキー |
| `CLOUDFLARE_API_TOKEN` | 手順2-4のトークン |
| `CLOUDFLARE_ACCOUNT_ID` | 手順2-3の Account ID |
| `RELAY_PASS` | 自分で決めた合言葉（英数字20文字以上など、推測されにくいもの） |

### 4. 中継サーバーを公開する
リポジトリの Actions →「会話の中継サーバーを公開」→「Run workflow」。
成功すると、ログの最後に `https://toho-ryoshu-relay.<サブドメイン>.workers.dev` のようなURLが表示されます。

### 5. ゲームに設定する
ゲームの「目録」→「設定」→「会話エンジン」で
- 「AI会話を使う」にチェック
- 手順4のURL
- 手順3の合言葉
を入れ、「接続を確かめる」を押します。「つながりました」と出れば完了です。

## しくみと安全のための決まり
- 作品の決まり（最上級敬語・「ご主人様」と呼ぶ・性的な描写をしない・奴隷身分の人物について服従や身分を恋愛や性的な同意と結びつけない、など）は中継サーバー側に固定してあり、ゲームから書き換えられません。
- 好感度・感情・記憶の変化はゲーム内（オフラインエンジン）で計算し、AIは台詞と表情だけを作ります。
- 許可したサイト（`ALLOWED_ORIGIN`）から、合言葉つきで呼ばれた時だけ応答します。
- AIが返事を控えた時・通信できない時・時間切れの時は、ゲームが自動でオフラインの会話に切り替えます。
- `wrangler.toml` の `DAILY_LIMIT` は1日の回数の目安です（確実な上限は Anthropic Console の利用上限で設定してください）。
