# DEPLOY_PROOF_TO_PROD_TASKS — 証跡→本番土台デプロイ手順（dreseo.com / Xserver前提）

## 0. ゴール
- UIを iframe で dreseo.com 配下に埋め込める
- APIがHTTPSで稼働し、最低限の保護とレート制限がある
- “証跡”として再現できるログが残る

---

## 1. 推奨構成（最小で本番土台になる）
### サブドメイン
- UI:  rag-ui.dreseo.com（静的配信）
- API: rag-api.dreseo.com（Nginx → Node 8787）

※ UIとAPIを分ける。後でCORS/iframe制御が簡単。

### 実行環境の選択肢（判断）
A. Xserver共有サーバのみ（推奨しない）
- Node常駐/Nginx制御が制限されやすい
- “証跡”は作れても “本番土台” になりにくい

B. Xserver VPS（推奨）
- Nginx + systemd/pm2 + Certbot が自由
- “証跡→本番土台” を一貫して作れる

C. 既存クラウド（さくら/ConoHa等）
- VPSと同じ判断軸。運用が楽なら可。

結論：本件は B（Xserver VPS）が最適。

---

## 2. デプロイ手順（VPS想定：Ubuntu系）
### 2-1. DNS設定（Xserver側）
- rag-ui.dreseo.com → VPSのIP
- rag-api.dreseo.com → VPSのIP

証跡として：
- DNSレコードのスクショ or 値をログに残す

---

## 3. サーバセットアップ（VPS）
### 3-1. 必要パッケージ
- nginx
- node（v20+ 推奨。現状 v22 でも可だがLTS寄りが無難）
- pm2 もしくは systemd
- certbot（Let’s Encrypt）

証跡として：
- apt install のログ or 実行コマンドを残す

---

## 4. アプリ配置
### 4-1. 配置先例
- /opt/dreseo/rag-api  （API）
- /opt/dreseo/rag-ui   （UI）

### 4-2. 環境変数
- OPENAI_API_KEY（本番のみ）
- RAG_TEST_MODE は本番で絶対に 0（未設定）にする
- PORT=8787
- HOST=127.0.0.1

---

## 5. Node常駐（systemd例：推奨）
### 5-1. unitファイル例
- /etc/systemd/system/dreseo-rag-api.service

要件：
- WorkingDirectory /opt/dreseo/rag-api
- Environment=PORT=8787
- Environment=HOST=127.0.0.1
- Environment=OPENAI_API_KEY=...
- Restart=always
- StandardOutput/StandardError は journald or file

受入：
- systemctl start/restart/status が正常
- reboot後も自動起動

---

## 6. Nginx（API：リバプロ + Must要件）
### 6-1. Basic認証（Must）
- /etc/nginx/.htpasswd を作成
- /chat だけ保護するか、全体を保護するか決める
  - 証跡目的なら /chat 保護が最低ライン

### 6-2. レート制限（Must）
- limit_req_zone を http{} に定義
- /chat に limit_req を適用

### 6-3. 例：/chat を保護する方針
- /health は無認証でも良い（ただしレートは弱くても可）
- /chat は Basic + limit_req

受入：
- curl で認証なしは 401
- 認証ありは 200
- 連打で 429 が返る

---

## 7. UI配信（Nginx 静的 or S3相当）
- rag-ui.dreseo.com を root で配信
- iframeで埋め込むページを用意

---

## 8. iframe / CORS（Shouldだが早め推奨）
### 8-1. iframe制御（CSP）
- API側ではなくUI側/埋め込み先で制御が中心
- ただしAPIレスポンスにもセキュリティヘッダを入れてよい

### 8-2. CORS
- Access-Control-Allow-Origin を rag-ui.dreseo.com に絞る
- 可能ならプリフライトも確認

---

## 9. 証跡ログとして残すもの（必須）
- DNS設定値
- VPSのOS/Node/Nginxバージョン
- systemd/pm2設定ファイル（該当箇所）
- Nginx conf（server block）
- certbot発行結果
- 疎通テスト結果（curl）
  - /health
  - /chat（認証なし→401、認証あり→200）
  - レート制限（429確認）
- iframe表示スクショ（UIがdreseo.comで動いている証拠）

---

## 10. 最終受入チェック（チェックボックス）
- [ ] HTTPSで /health が200
- [ ] /chat は認証なしで 401
- [ ] /chat は認証ありで 200
- [ ] /chat を連打すると 429（レート制限）
- [ ] サーバ再起動後もAPIが自動復帰
- [ ] rag-ui が表示され、iframeで埋め込みできる
- [ ] 上記の証跡ログが保存されている
