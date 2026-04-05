# GNSN KB ユーザー指示監査

最終更新: 2026-03-27
目的:
- ユーザーがこのスレッドで明示した KB論点に対して、未反映・誤反映・取り違えがないかを確認する
- KB更新タスク棚卸しに漏れがないかを、**ユーザー発言ベース**で再点検する

前提:
- フロー実装は対象外
- 対象は KB / chunkspec / KB計画文書のみ

## 1. 監査結果サマリ

現時点での判定:
- `反映済み`: 12
- `部分反映`: 0
- `未反映`: 0
- `文書へ反映済みだが実装未完`: 0

注記:
- 「未反映」は現時点では見当たらない
- 「文書へ反映済みだが chunkspec 変更は未完」のものも現時点では残っていない

## 2. 論点監査

| ユーザー指示 | 期待される扱い | 現状判定 | 根拠 |
|---|---|---|---|
| FAQ文が正しいので、宿泊人数変更は KB を修正する | `HKN001GNSN-032` を FAQ に合わせる | 反映済み | [HKN001GNSN.chunkspec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.chunkspec.md), [gensen_kb_task_inventory.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_task_inventory.md) |
| 夜間利用制限は運営マニュアルに記載がある | `operator-review` ではなく既存根拠反映として扱う | 反映済み | [HKN001GNSN.chunkspec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.chunkspec.md), [gensen_kb_diff_plan.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_diff_plan.md) |
| `66,000円` は KB に入れない | 夜間利用制限の金額は除外 | 反映済み | [gensen_kb_diff_plan.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_diff_plan.md) |
| Wi‑Fi は Mbps を深掘りせず、`速度は良好` 程度でよい | KB深掘り不要 | 反映済み | [gensen_kb_candidate_triage.tsv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_candidate_triage.tsv), [gensen_kb_task_inventory.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_task_inventory.md) |
| 家電備品は場所ではなく個数が重要 | `HKN001GNSN-013` を個数中心で再設計 | 反映済み | [HKN001GNSN.chunkspec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.chunkspec.md), [gensen_kb_task_inventory.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_task_inventory.md) |
| アクセスと駐車場は分ける | `HKN001GNSN-004-A` と `HKN001GNSN-004-B` に物理分割 | 反映済み | [HKN001GNSN.chunkspec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.chunkspec.md), [gensen_kb_task_inventory.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_task_inventory.md) |
| 駐車台数は 5 台で確定 | 一般車向け駐車情報は `5台` で固定 | 反映済み | [HKN001GNSN.chunkspec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.chunkspec.md) |
| 周辺施設は、宿泊中需要を満たすものと旅行体験設計に効くものを分ける | `HKN001GNSN-019` を `周辺買い物` と `外部温浴施設` に分離 | 反映済み | [HKN001GNSN.chunkspec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.chunkspec.md), [gensen_kb_task_inventory.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_task_inventory.md) |

## 3. 取りこぼし判定

### 取りこぼしなし
- `宿泊人数変更`
- `夜間利用制限`
- `Wi‑Fi深掘り不要`
- `夜間利用制限の金額を入れない`

### 取りこぼしではないが、未完
特になし。

## 4. 次に実装すべきユーザー指示起点タスク

現時点では、ユーザーが明示した KB 指示について、直ちに実装が必要な未完は見当たらない。
今後の残タスクは、既存反映内容の再点検と、運営確認待ち論点の扱いの精査である。
