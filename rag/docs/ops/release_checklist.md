# Release Checklist

最終更新: 2026-03-05

## デプロイ前

- [ ] `chunkspec` 変更差分を確認
- [ ] dataset 再生成済み
- [ ] index 再構築済み
- [ ] `run_regression_batch_20260304.mjs` 実行済み
- [ ] 重大ケース（Q5/Q16/Q17/Q18/Q20/Q21/Q22）手動確認済み
- [ ] `permission-sensitive` 代表ケース確認済み
- [ ] `phase_timing_ms` の重大劣化なし
- [ ] ロールバック用 dataset バックアップあり

## デプロイ直後

- [ ] health check 正常 (`/healthz`)
- [ ] 代表クエリ3件の smoke test 正常
- [ ] `decision_type` 分布が極端に偏っていない
- [ ] エラー率急増なし

## 24時間監視

- [ ] `llm_escalation` 比率
- [ ] `deny` 比率
- [ ] `permission_sensitive` 比率
- [ ] p95 レイテンシ
- [ ] 新規 `policy_mismatch` の有無

## ロールバック条件

以下のいずれかで即ロールバック検討。

- 重大質問で誤答が再現
- `policy_mismatch` が連続発生
- p95 レイテンシが基準超過を継続
- health 不安定
