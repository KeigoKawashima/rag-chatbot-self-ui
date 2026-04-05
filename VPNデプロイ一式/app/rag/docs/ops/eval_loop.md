# Eval Loop

最終更新: 2026-03-05

## 目的

本番ログを定常的に改善へ接続し、`再発防止` を回帰セットへ蓄積する。

## 週次ループ

1. ログ収集
- `log_collection.md` に従い集約

2. インシデント分類
- `incident_taxonomy.md` の L1/L2 を付与

3. 対応方針決定
- `kb_gap` -> chunkspec 更新
- `retrieval_conflict` -> KB粒度/キーワード補強、必要時ロジック調整
- `policy_mismatch` -> ルーティング/出口意味論修正
- `composition_quality` -> 低優先の文面改善
- `latency_regression` -> 最適化タスク化

4. 回帰ケース追加
- 失敗クエリを回帰セットへ追加
- `expected_decision_type`
- `expected_chunk_ids_must`
- `forbidden_chunk_ids`
を定義

5. 実行
```bash
node scripts/run_regression_batch_20260304.mjs
```

6. 合格判定
- 重大ケースで誤答なし
- decision_type が期待一致
- 主要ケースの `phase_timing_ms.total` が許容範囲

## 受け入れ基準（目安）

- 回帰セットで `policy_mismatch=0`
- 重大ケースの `kb_gap` はチケット化済み
- p95 レイテンシが前週比 +20% 以内

## 出力物

- 週次サマリ（1ページ）
  - 件数
  - L1分類内訳
  - 今週の反映
  - 残課題
