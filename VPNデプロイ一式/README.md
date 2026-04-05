# VPNデプロイ一式

このフォルダは、VPN先へ配置するための**配布生成物**です。  
正本ではありません。編集は `rag/*` と `hotel-chatbot/frontend/*` の正本側で行い、この bundle は同期スクリプトで再生成してください。

## 正本

- RAG runtime / deploy / docs 正本: `rag/*`
- UI 正本: `hotel-chatbot/frontend/*`

## 同期

bundle の再生成は root で以下を実行します。

```bash
make sync_deploy_bundle
```

## 含まれるもの

- `app/rag`（RAG本体）
- `app/scripts`（再起動・デバッグ・回帰スクリプト）
- `app/hotel-chatbot/frontend`（UI配信元）
- `app/package.json`
- `app/package-lock.json`

## 含めていないもの

- `.git`
- `rag/.env`
- `node_modules`
- `scripts/_logs`
- `scripts/_runtime`
- `scripts/_tmp`
- `scripts/_codex`

## デプロイ先での初回準備

1. `app` ディレクトリへ移動
2. `npm ci`（必要な場合）
3. `app/rag/.env` を配置

注意:
- `make sync_deploy_bundle` は `rag/.env` を bundle に含めない
- secrets は deploy 先で注入する

## 必須ENV（例）

- `OPENAI_API_KEY=...`
- `RAG_EMBED_PROVIDER=openai`
- `RAG_EMBED_MODEL=text-embedding-3-small`
- `RAG_EMBED_DIM=1536`
- `PORT=8787`
- `HOST=127.0.0.1`（必要に応じて）

本番ログを有効化する場合:

- `RAG_PROD_LOG_ENABLED=1`
- `RAG_PROD_LOG_DIR=/path/to/log/dir`（任意）
- `RAG_PROD_LOG_RETENTION_DAYS=30`（任意）
- `RAG_PROD_LOG_TEXT_MAX=1200`（任意）

## 起動

```bash
cd app
node scripts/rag_dev_restart.mjs
```

## 動作確認

```bash
curl -s http://127.0.0.1:8787/healthz
```

## 回帰確認

```bash
cd app
node scripts/run_regression_batch_20260304.mjs
```
