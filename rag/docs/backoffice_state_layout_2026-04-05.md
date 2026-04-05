# Backoffice State Layout 2026-04-05

## 目的

Backoffice state を `active / completed / archive` に分ける。

- `active`: 現在の backlog として UI が読む state
- `completed`: 業務上の完了案件
- `archive`: 開発中の試行錯誤、復旧途中のスナップショット、旧 recovery 生成物

`archive = 処理済み` ではない。`archive` は参考資料置き場であり、UI 正本には使わない。

## 現在の正本

- active namespace: `recovery-20260405-historical-codex`
- facility: `HKN001GNSN`

構成:

- `11 awaiting_operator_review`
- `4 considering_issue`
- `1 stopped`

この 16 件だけを現行 backlog の対象とする。

## 物理配置

- active:
  - `scripts/_logs/operator_review/recovery-20260405-historical-codex/`
- completed:
  - `scripts/_logs/operator_review_completed/recovery-20260405-historical-codex/`
- archive:
  - `scripts/_logs/operator_review_archive/<label>/`

## 正本と不変条件

- question ID は `buildQuestionId()` の 1 系統だけを正本にする
- `admin/review` / `operator/review` / `considering_issue` は同じ canonical ID を共有する
- 旧 ID は runtime lookup に使わない
- `scripts/_logs/operator_review/<namespace>/HKN001GNSN.events.jsonl` を append-only の正本とする
- `admin-triage.json` / `answers.json` / `approval.json` / `execution.json` / `kb-review-state.json` は snapshot とみなす

## migration / rebuild

ID 正規化:

```bash
node rag/scripts/migrate_backoffice_state_ids.mjs \
  --facility HKN001GNSN \
  --namespace recovery-20260405-historical-codex
```

snapshot から event seed:

```bash
node rag/scripts/seed_backoffice_events_from_snapshot.mjs \
  --facility HKN001GNSN \
  --namespace recovery-20260405-historical-codex
```

event から snapshot 再構築:

```bash
node rag/scripts/rebuild_backoffice_state_from_events.mjs \
  --facility HKN001GNSN \
  --namespace recovery-20260405-historical-codex
```

## 整理スクリプト

```bash
node rag/scripts/organize_operator_review_state.mjs \
  --facility HKN001GNSN \
  --active-namespace recovery-20260405-historical-codex
```

このスクリプトは:

1. active namespace の `execution.json` から `stopped/applied` を `completed-summary.json` に切り出す
2. active 以外の namespace directory を archive へ退避する

## 運用メモ

- `OPERATOR_REVIEW_STATE_NAMESPACE` は active namespace を指す
- `completed` は監査・参照用であり、runtime queue の入力ではない
- `archive` は削除しない。後追い調査のため保持する
