# KB Apply State Inventory (2026-04-05)

## 事実

- `admin/kb/apply` は専用の snapshot JSON を持たない。
- 一覧の正本は `/admin/review` の `awaiting_apply | regression_failed | staged_on_branch` を再解釈したもの。
- apply で参照する主な保存先は次の 3 系統。
  - `operator_review.execution.json`
  - `operator_review.kb-review-state.json` の `items[*].apply_review`
  - `rag/docs/backoffice_followups/*.jsonl`

## 保存責務

### 1. execution

- 保存先:
  - `scripts/_logs/operator_review/<facility>.execution.json`
- 主な状態:
  - `awaiting_apply`
  - `regression_failed`
  - `staged_on_branch`
  - `stopped`
- 主な遷移点:
  - `sendKbReviewToApply()`
  - `updateKbExecutionStatus()`
  - `stageApprovedChunkOnBranch()`
  - `stageAdminConfirmedChunkOnBranch()`

### 2. apply_review

- 保存先:
  - `scripts/_logs/operator_review/<facility>.kb-review-state.json`
- 保持内容:
  - `messages`
  - `custom_query`
  - `selected_modes`
  - `latest_result`
- 主な遷移点:
  - `appendKbApplyReviewMessage()`
  - `saveKbApplyReviewResult()`

### 3. followups

- 保存先:
  - `rag/docs/backoffice_followups/<facility>.followups.jsonl`
- 生成点:
  - `cutKbApplyFollowup()`

## event log

- append-only 正本:
  - `scripts/_logs/operator_review/<facility>.events.jsonl`
- apply で追加した主要 event:
  - `kb_apply.review_message.appended`
  - `kb_apply.review_result.saved`
  - `kb_apply.branch_staged`
  - `kb_apply.followup.cut`
- replay に使う event:
  - `kb_review.state.saved`
  - `operator_review.execution.saved`
  - `kb_apply.followup.cut`
  - `kb_apply.followup.snapshot.seeded`

## rebuild

- コマンド:
  ```bash
  node rag/scripts/rebuild_backoffice_state_from_events.mjs --facility HKN001GNSN --namespace <ns>
  ```
- 再構築対象:
  - `admin-triage.json`
  - `answers.json`
  - `batch-state.json`
  - `evaluation.json`
  - `notification.json`
  - `approval.json`
  - `execution.json`
  - `kb-review-state.json`
  - `followups.tsv`
  - `backoffice_followups.jsonl`

## 判断

- `admin/kb/apply` の復旧性の本丸は `execution` と `kb-review-state.apply_review`。
- apply 専用の snapshot を増やすより、event log と replay を維持する方が安全。
