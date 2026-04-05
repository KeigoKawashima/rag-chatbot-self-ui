# KB Review Flow Fix Backlog

最終更新: 2026-04-03  
対象: `/admin/kb/*` `/operator/kb/*`  
目的: KB review フローの重複・未整備・意味不整合を潰し、`admin/triage -> admin/review -> operator/review -> admin/apply` を一貫した Web フローとして成立させる

## 1. 現状の事実

- `admin/kb/review` は Web UI 上で `運営確認へ回す / 追記 / 差し戻し / 却下` を同列 action として出している
- しかし server 側では、`運営確認へ回す` だけが `awaiting_operator_review` に進み、それ以外は `queued_review` に積まれる
- `admin/kb/review` 一覧は `pending_review / continued / redesigned` しか表示しない
- したがって、`追記 / 差し戻し / 却下` は Web から押すと一覧から消える
- FAQ document 側には `considering_issue` セッション面があり、継続対話で論点を詰める仕様がすでに存在する
- KB 側には同等の `considering_issue` 面が存在しない
- frontend / api namespace には旧 `admin/triage|review|apply` と新 `admin/kb/*` の重複が残っている

## 2. 問題の整理

### A. action の意味が Web UX と一致していない

- `追記`
  - 今の意味は実質 `継続対話`
- `差し戻し`
  - 今の意味は実質 `再設計`
- どちらも単発 action ではなく、継続検討セッションで扱うべき

### B. KB review には `considering_issue` が無い

- 管理者が
  - その場で棄却して閉じる
  - 自分の認識で KB 追加して閉じる
  - 論点を sharpen して operator に回す
 ことを継続会話で進める面が無い

### C. 旧 route / 旧 UI が残っている

- `admin/triage`
- `admin/review`
- `admin/apply`
- 旧 API path
がまだ共存しており、KB 正式系の ownership が曖昧

### D. apply 面の action も未整理

- `admin/kb/apply` にも `追記 / 差し戻し / 却下` が残っている
- 反映前レビュー面の責務が `反映可否判断` と `継続検討` に分離されていない

## 3. 目標フロー

```text
admin/kb/triage
  -> admin/kb/review
    -> admin/kb/review/considering_issue
      -> operator/kb/review
        -> admin/kb/apply
```

### review 段階の action

- `運営確認へ回す`
- `継続検討`
- `却下`

### apply 段階の action

- `反映`
- `再検討へ戻す`
- `却下`

補足:
- `追記` と `差し戻し` は KB review/apply の直接 action から外す
- 意味差は session 内のメモ・problem statement・review mode に寄せる

## 4. 実装タスク

### Task 1. KB considering_issue 面を追加する
状態: 完了

対象:
- `frontend/admin/kb/review/considering_issue/`
- `server` の session API

要件:
- FAQ `document/considering_issue` を踏襲する
- session 単位で継続対話できる
- 固定表示:
  - `topic`
  - `currentKb`
  - `verificationNeeded`
  - `risk`
  - `sourceChunkIds`
- セッションで更新するのは
  - `problem_statement`
  - `notes`
 まで
- ここから
  - `operator へ送る`
  - `却下`
  - `admin apply へ進める`
を分岐できる

完了条件:
- `追記 / 差し戻し` を押さずとも、継続検討が成立する

### Task 2. review action を再定義する
状態: 完了

対象:
- `frontend/admin/kb/review/index.html`
- `frontend/admin/kb/review/main.js`
- `server/app.js`

変更:
- `追記` を削除
- `差し戻し` を削除
- `継続検討` を追加

遷移:
- `運営確認へ回す` -> `awaiting_operator_review`
- `継続検討` -> `considering_issue`
- `却下` -> `stopped`

完了条件:
- `queued_review` を Web review action の通常経路から消す

### Task 3. apply action を再定義する
状態: 完了

対象:
- `frontend/admin/kb/apply/index.html`
- `frontend/admin/apply/main.js` と `frontend/admin/kb/apply/*`
- `server/app.js`

変更:
- `追記 / 差し戻し` を削除
- `再検討へ戻す` を追加

遷移:
- `反映` -> `applied`
- `再検討へ戻す` -> `considering_issue` or `pending_review`
- `却下` -> `stopped`

完了条件:
- apply 面が `反映前レビュー` に責務集中する

### Task 4. queued_review / queued_apply の扱いを整理する
状態: 完了

対象:
- `adminActionQueue.js`
- `adminReviewStore.js`
- `adminApplyStore.js`

変更候補:
- Web action では queue を経ず即時 status 遷移する
- queue は Slack / batch 専用に閉じる

完了条件:
- Web UI で押した action が「消えるだけ」の状態をなくす

### Task 5. KB session store を FAQ considering_issue と整合させる
状態: 完了

対象:
- 新規 `kbReviewStore` or 既存 `operatorReviewStore` 拡張

要件:
- session 保存
- messages 保存
- problem_statement 保存
- operator 送信時の payload 固定

完了条件:
- KB でも FAQ と同じく継続対話前提で仕事できる

### Task 6. 旧 admin route を redirect のみにする
状態: 完了

対象:
- `frontend/admin/triage/*`
- `frontend/admin/review/*`
- `frontend/admin/apply/*`
- `server/app.js`

変更:
- 実体を `admin/kb/*` のみに寄せる
- 旧 path は redirect または互換 shim に限定

完了条件:
- KB フローの route ownership が `admin/kb/*` に一本化される

### Task 7. summary 集計を新 action/新 status に合わせる
状態: 完了

対象:
- `admin/home/summary`
- `admin/kb/review`
- `admin/kb/apply`
- `operator/kb/review`

要件:
- `considering_issue`
- `awaiting_operator_review`
- `awaiting_apply`
- `stopped`
を誤集計しない

完了条件:
- home summary が実際の作業中案件数を正しく表す

## 5. 実装結果

- `admin/kb/review` の action は `運営確認へ回す / 継続検討 / 却下` に統一した
- `admin/kb/apply` の action は `反映 / 再検討へ戻す / 却下` に統一した
- `admin/kb/review/considering_issue/` を追加し、KB review でも継続対話セッションを扱えるようにした
- Web 経路では `queued_review / queued_apply` を使わず、即時に `considering_issue / awaiting_operator_review / stopped / applied` へ遷移する
- 旧 `queued_review` 残骸は `considering_issue / stopped / awaiting_operator_review` に正規化した
- home summary は `pending_review / considering_issue / awaiting_apply / regression_failed` 基準へ更新した

## 6. 実装順

1. Task 2 review action 再定義
2. Task 1 KB considering_issue 面追加
3. Task 4 queued_review / queued_apply 整理
4. Task 3 apply action 再定義
5. Task 7 summary 集計調整
6. Task 6 旧 route 整理

## 7. 完了の定義

- `admin/kb/review` で `追記 / 差し戻し` を押して案件が消えることがない
- 管理者は KB 案件を継続会話で扱える
- `operator/kb/review` に流れるのは `運営確認へ回す` を押したものだけ
- `admin/kb/apply` は `反映可否判断` に集中する
- 旧 route / 旧 action semantics が KB フローを汚さない
