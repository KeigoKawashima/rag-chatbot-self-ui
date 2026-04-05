# Rollback Runbook

最終更新: 2026-03-05

## 目的

デプロイ後の品質劣化・障害時に、短時間で安定状態へ戻す。

## ロールバック判断基準

- `healthz` が連続失敗
- 主要質問（Q5/Q16/Q17/Q20/Q21/Q22）の正答率が閾値未満
- `phase_timing_ms.total` が継続的に悪化
- 重大な誤回答（禁止行為の許可など）が再現

## 手順

1. 現行プロセス停止
```bash
cd app
node scripts/rag_dev_restart.mjs
```

2. 直前安定版へ切替
- `app` を直前リリースのアーティファクトへ差し替え
- もしくは `git checkout <stable_tag_or_commit>` で復元

3. index再構築（必要時）
```bash
cd app
/bin/zsh -lc 'set -a && source rag/.env && set +a && RAG_EMBED_PROVIDER=openai RAG_EMBED_MODEL=text-embedding-3-small RAG_EMBED_DIM=1536 node rag/scripts/build_index.mjs'
```

4. 再起動
```bash
cd app
node scripts/rag_dev_restart.mjs
```

5. 復旧確認
```bash
curl -s http://127.0.0.1:8787/healthz
node scripts/run_regression_batch_20260304.mjs
```

## 事後対応

1. ロールバック理由を `incident_taxonomy.md` に沿って分類
2. 失敗した差分（コード / chunkspec / dataset）を切り分け
3. 再リリース条件を明文化してから再デプロイ
