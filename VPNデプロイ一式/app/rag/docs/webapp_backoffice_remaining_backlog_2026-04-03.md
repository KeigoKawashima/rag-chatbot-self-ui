# Web App Backoffice Remaining Backlog

最終更新: 2026-04-03  
対象: backoffice Web アプリの未整備・legacy 残件  
前提: KB review フローの本線は成立済み。ここでは「まだ壊れ気味」または「正式化されていない」項目だけを扱う。

## 1. 現状の事実

- KB review 本線は成立している
  - `admin/kb/triage -> admin/kb/review -> operator/kb/review -> admin/kb/apply`
  - `admin確定でapplyへ送る`
  - `considering_issue`
  - `close_and_recreate`
  まで入っている
- KB apply は 2 系統化済み
  - `operator review 後の apply`
  - `admin 確定で apply`
- apply 回帰は仮最新KBベースで実行できる
- apply にも `Codexに相談` を置き、ログ解釈を対話で詰められる
- Slack 通知はまだ `operator-review/batch/*` の legacy 系に残っている
- FAQ 側は KB 側ほど出口分岐が強くない
- 旧 admin route の実体ファイルが repo 上にまだ残っている
- queue/batch legacy のコードも残っている

## 2. 問題の整理

### A. operator 通知文が legacy batch 実装のまま

事実:
- Slack 通知 route は `/operator-review/batch/notify-slack`
- payload は `buildAdminReviewSlackPayload(...)`
- 現行 Web フローと通知文仕様が一致していない

影響:
- Web app の正式フローに対して、通知文だけが別系統
- `タスク種別 / 件数 / 要件・要約 / ID / Pass` という運用要件がまだ固定化されていない

必要な修正:
1. Web app 正式フロー用の通知 payload を定義する
2. legacy batch 通知との責務を分離する
3. operator/kb と operator/faq で通知種別を分ける

### C. FAQ 側の運用強度が KB 側に追いついていない

事実:
- FAQ `considering_issue` は 1 入力欄 + 2 ペイン化済み
- ただし recommendation は KB より弱く、`send_to_apply` や `close_and_recreate` を持たない
- operator に渡る中心依頼文も KB ほど明示されていない

影響:
- FAQ document 側は「相談と operator 送信」まではできるが、構造再編や apply への短絡ができない
- KB と FAQ で作業モデルが揃いきっていない

必要な修正:
1. FAQ `considering_issue` の recommendation を見直す
2. operator に渡る中心文を明示フィールド化する
3. FAQ document 側で `same_task_refine` と `close_and_recreate` の境界を仕様化する

### D. old admin route の repo 実体が残っている

事実:
- `hotel-chatbot/frontend/admin/review/*`
- `hotel-chatbot/frontend/admin/triage/*`
- `hotel-chatbot/frontend/admin/apply/*`
がまだ存在する
- prod では redirect で回避しているが、repo 上の ownership は曖昧

影響:
- どれが正式 UI かが repo だけでは分かりにくい
- 将来の修正時に誤編集が起きる

必要な修正:
1. 旧 UI を redirect stub のみに縮小
2. 実体 JS/CSS は `admin/kb/*` 側に寄せる

### E. queue/batch legacy が残留している

事実:
- `queued_review`
- `queued_apply`
- `operator-review/batch/*`
- `adminActionQueue.js`
がまだコードベースに残る
- Web 正常経路では使わないが、legacy を完全には剥がしていない

影響:
- 状態の意味が二重化しやすい
- 将来の不具合調査で「正式経路」と「残骸経路」が混ざる

必要な修正:
1. Web 経路と batch 経路を文書・コードで明確に分ける
2. 使っていない queue 状態を縮退する
3. 最終的に `operator-review/batch/*` を再設計する

## 3. 実装タスク

### Task 1. operator 通知文を正式化する
状態: 未着手

対象:
- `rag/server/app.js`
- `rag/server/operatorReviewNotifier.js`
- 関連 docs

内容:
- `operator/kb`
- `operator/faq`
ごとに通知 payload を定義
- 通知文に次を含める
  - タスク種別
  - 件数
  - 要件・要約
  - ID / Pass

完了条件:
- Web app で operator に送った案件が、同じ情報設計で Slack 通知される

### Task 2. FAQ considering_issue を KB と同水準まで引き上げる
状態: 未着手

対象:
- `rag/server/faqConsideringIssueAgent.js`
- `rag/server/faqReviewStore.js`
- `hotel-chatbot/frontend/admin/faq/document/considering_issue/*`

内容:
- operator に渡る中心依頼文を明示する
- `same_task_refine`
- `close_and_recreate`
の区別を仕様化する
- apply への短絡を入れるかは別途判断する

完了条件:
- KB / FAQ で `considering_issue` の作業モデルが揃う

### Task 3. 旧 admin UI 実体を縮退する
状態: 未着手

対象:
- `hotel-chatbot/frontend/admin/review/*`
- `hotel-chatbot/frontend/admin/triage/*`
- `hotel-chatbot/frontend/admin/apply/*`

内容:
- redirect stub 以外の実体を削る
- 正式実体は `admin/kb/*` のみとする

完了条件:
- repo 上で KB admin の ownership が `admin/kb/*` に一本化される

### Task 4. queue/batch legacy を整理する
状態: 未着手

対象:
- `rag/server/adminActionQueue.js`
- `rag/server/operatorReviewStore.js`
- `rag/server/operatorReviewBatchWorker.js`
- `rag/server/operatorReviewNotifier.js`

内容:
- Web 正式経路と batch 経路を分けて明文化
- `queued_review / queued_apply` の役割を縮小
- legacy status を UI 正常経路から完全に切り離す

完了条件:
- Web フローの状態定義と batch 実装の状態定義が混線しない

## 4. 推奨順

1. Task 1 operator 通知文正式化
2. Task 3 旧 admin UI 縮退
3. Task 2 FAQ considering_issue 強化
4. Task 4 queue/batch legacy 整理

## 5. 完了の定義

この backlog が消化された状態とは、次を満たすことである。

- KB apply で `反映したが何も起きない` ように見えない
- operator 送信の通知文が Web app の正式フローと一致している
- FAQ 側も KB 側と同じ思想で `considering_issue` を扱える
- 旧 admin route の実体を誤って触る余地がない
- Web 正常経路と legacy batch 経路が、状態定義とコード上で分離されている
