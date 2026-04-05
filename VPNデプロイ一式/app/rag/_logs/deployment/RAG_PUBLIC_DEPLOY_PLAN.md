# RAG 公開実装計画（dreseo.com サブドメイン構成）

## 0. 目的

ローカル動作に留まらず、  
「dreseo.com 配下で実際に公開できる状態」であることを証跡として確立する。

本ドキュメントはそのための固定タスク計画である。

---

# 1. ゴール定義（証跡成立条件）

以下がすべて満たされた状態を「公開証跡成立」と定義する。

1. https://rag-api.dreseo.com/health が 200 を返す
2. https://rag-ui.dreseo.com/ が外部からアクセス可能
3. dreseo.com 本体に iframe で組み込み表示できる
4. OPENAI_API_KEY はブラウザに露出しない（サーバ保持のみ）
5. CORS が最低限制御されている（* ではない）

---

# 2. 構成設計

## A. API サーバ

ドメイン:
- rag-api.dreseo.com

役割:
- Node RAG サーバ
- OpenAI 呼び出し
- 環境変数管理

構成:
- Node は 127.0.0.1:8787 で待機
- Nginx / Caddy で TLS 終端
- pm2 で常駐管理

---

## B. UI サーバ

ドメイン:
- rag-ui.dreseo.com

役割:
- 静的HTML/CSS/JS
- APIを https://rag-api.dreseo.com/chat にPOST

埋め込み形式:
- iframe

---

# 3. 実行タスク一覧

## Phase 1: DNS準備

- [ ] rag-api.dreseo.com のAレコード作成
- [ ] rag-ui.dreseo.com のAレコード作成

---

## Phase 2: API公開

- [ ] サーバへリポジトリ配置
- [ ] .env 設置（OPENAI_API_KEY）
- [ ] pm2で常駐起動
- [ ] https://rag-api.dreseo.com/health 確認
- [ ] 外部ネットワークからcurl確認

---

## Phase 3: UI公開

- [ ] 静的ファイルを /var/www/rag-ui に配置
- [ ] UIのAPI先URLを本番ドメインに変更
- [ ] https://rag-ui.dreseo.com/ 表示確認

---

## Phase 4: dreseo.com 組み込み

- [ ] WordPress等にiframe挿入

例:

<iframe
  src="https://rag-ui.dreseo.com/embed.html"
  style="width:100%; height:720px; border:0;"
  loading="lazy">
</iframe>

- [ ] 表示確認（PC / SP）

---

## Phase 5: 最低限の公開防御

優先順:

1. CORSを特定Originのみに制限
2. Nginxでレート制限
3. 必要に応じてCloudflare Turnstile

---

# 4. セキュリティ原則

- APIキーは絶対にフロントに置かない
- Nodeは127.0.0.1で待機
- 外部公開はリバースプロキシ経由のみ
- RAG_TEST_MODEは本番で無効

---

# 5. 成功判定

以下が成立すれば公開実装完了とする。

- 外部PCから実際に質問 → 回答が返る
- APIキーがブラウザNetworkに存在しない
- iframe経由でも正常動作

---

# 6. 次段階（商用化準備）

- レート制限の定量設計
- ログ保存戦略（問い合わせ保存）
- 管理画面の設計
- 例外パターン収集フロー

---

# 7. 現在位置（記録用）

技術成熟度: 約70%
運用設計成熟度: 約40%
公開導線構築: 未着手 → 本ドキュメントを起点に着手

---

本ドキュメントは
「ローカル動作」から「公開可能構成」へ移行するための固定指針とする。
