# KB Update Runbook

最終更新: 2026-03-28

## 目的

`chunkspec` 更新から `dataset/index` 反映、再テストまでを定型化する。

## 対象

- SoT: `rag/data/processed/HKN001GNSN.chunkspec.md`
- dataset: `rag/data/processed/HKN001GNSN.dataset.jsonl`
- index: `rag/index/HKN001GNSN.index.json`

## 手順

1. SoT更新
- `HKN001GNSN.chunkspec.md` を修正

2. dataset バックアップ
- 既存 `dataset.jsonl` を退避

3. dataset再生成
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI"
node rag/scripts/prepare_dataset.mjs --facility HKN001GNSN
```

4. index再構築
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI"
/bin/zsh -lc 'set -a && source rag/.env && set +a && RAG_EMBED_PROVIDER=openai RAG_EMBED_MODEL=text-embedding-3-small RAG_EMBED_DIM=1536 node rag/scripts/build_index.mjs'
```

注意:
- `rag/.env` を読まずに `build_index` を実行すると、`local-hash` index が生成されうる
- その index を本番に持ち込むと、runtime が `openai` の場合に `Embedder mismatch detected` で本線が壊れる
- したがって、KB更新後は必ず `prepare_dataset` と `build_index` をセットで実行し、embedder metadata を確認すること

5. ローカルRAG再起動
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI"
node scripts/rag_dev_restart.mjs
```

6. ヘルスチェック
```bash
curl -s http://127.0.0.1:8787/healthz
node -e "const fs=require('fs');const j=JSON.parse(fs.readFileSync('rag/index/HKN001GNSN.index.json','utf8')); console.log(JSON.stringify(j.embedder,null,2)); console.log('records='+j.records.length)"
```

7. 回帰実行
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI"
node scripts/run_regression_batch_20260304.mjs
```

8. 必要時デバッグ
```bash
node scripts/rag_debug_query.mjs "<query>" --save
node scripts/rag_debug_query.mjs "<query>" --timing-only
```

## ロールバック

1. バックアップ dataset を復元
2. index 再構築
3. RAG 再起動
4. 主要回帰を再実行
