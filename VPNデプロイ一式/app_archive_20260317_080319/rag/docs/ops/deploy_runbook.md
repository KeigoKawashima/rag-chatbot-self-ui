# Deploy Runbook

最終更新: 2026-03-05

## 目的

VPN配下サブドメインへのデプロイを、再現性と安全性を持って実行する。

## 前提

- 配布物は `VPNデプロイ一式/app` を使用
- 秘密情報は配布物に同梱しない（`.env` 非同梱）
- デプロイ先で環境変数または `.env` を注入

## 標準手順

1. 配布物転送
- `VPNデプロイ一式/app` をデプロイ先へ配置

2. 依存インストール
```bash
cd app
npm ci
```

3. 環境変数注入
- `OPENAI_API_KEY` ほか必要ENVを設定
- 推奨: サービスマネージャまたは安全なシークレット注入

4. index構築
```bash
cd app
/bin/zsh -lc 'set -a && source rag/.env && set +a && RAG_EMBED_PROVIDER=openai RAG_EMBED_MODEL=text-embedding-3-small RAG_EMBED_DIM=1536 node rag/scripts/build_index.mjs'
```

5. 起動
```bash
cd app
node scripts/rag_dev_restart.mjs
```

6. ヘルスチェック
```bash
curl -s http://127.0.0.1:8787/healthz
```

7. 回帰スモーク
```bash
cd app
node scripts/run_regression_batch_20260304.mjs
```

## デプロイ後チェック

- `decision_type` 分布が急変していない
- `phase_timing_ms.total` が急悪化していない
- 代表質問（Q5/Q16/Q17/Q20/Q21/Q22）が期待どおり

## 本番ログ有効化

- `RAG_PROD_LOG_ENABLED=1`
- `RAG_PROD_LOG_DIR=/path/to/log/dir`（任意）
- `RAG_PROD_LOG_RETENTION_DAYS=30`（任意）
- `RAG_PROD_LOG_TEXT_MAX=1200`（任意）
