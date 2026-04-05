# Webapp Consistency Rollout Backlog (2026-04-03)

対象: backoffice Web アプリ全体  
基準: `admin/kb/review` と `admin/kb/review/considering_issue` で固めた運用原則を、他画面へ横展開する

## 目的

review 系で固めた次の原則を、KB / FAQ / operator / summary に横展開する。

1. 入力は 1 つに寄せる
2. ログと入力は同じ作業面に置く
3. 状態を `待機中 / 処理中 / Codex待機 / 完了 / 失敗` で明示する
4. action は責務で分ける
5. LLM は確定判定ではなく提案に徹する

---

## Task 1. FAQ document considering_issue を KB と同じ水準に揃える

### 対象
- `hotel-chatbot/frontend/admin/faq/document/considering_issue/index.html`
- `hotel-chatbot/frontend/admin/faq/document/considering_issue/main.js`

### 現状の問題
- 1入力欄化と2ペイン化は済んでいる
- ただし KB 側ほど action semantics が明文化されていない
- `send_to_apply / close_and_recreate` を持たないのは仕様として妥当だが、その代わり operator handoff の中心文と状態表示が弱い

### やること
- KB 側と同じ状態表示モデルを適用
- `Codexに相談 / 下書きとして保存 / この文面でoperatorへ送る` の意味を UI で固定
- operator に渡る中心文の扱いを明文化

### 完了条件
- FAQ considering_issue で「送れたのか / 待機中か / 失敗か」が UI で明示される
- 入力欄とログの責務が曖昧でない

---

## Task 2. FAQ document apply の待機・完了・失敗表示を強化する

### 対象
- `hotel-chatbot/frontend/admin/faq/document/apply/index.html`
- `hotel-chatbot/frontend/admin/faq/document/apply/main.js`

### 現状の問題
- apply 操作中の可視性が低い
- KB apply で入れた `running / done / error / idle` の考え方が未展開

### やること
- `受諾 / 保留 / 差し戻し / 却下` の各 action で状態文を出し分ける
- 読込中・実行中・成功・失敗を色と文言で統一する

### 完了条件
- FAQ document apply でも「処理が進行中なのか、終わったのか、失敗なのか」が明確

---

## Task 3. FAQ key 一式の action / status / 表示責務を揃える

### 対象
- `hotel-chatbot/frontend/admin/faq/key/index.html`
- `hotel-chatbot/frontend/admin/faq/key/main.js`
- `hotel-chatbot/frontend/admin/faq/key/apply/index.html`
- `hotel-chatbot/frontend/admin/faq/key/apply/main.js`

### 現状の問題
- key 側は lane 分離はできている
- ただし UI 原則の横展開が弱く、状態表示・待機挙動・action の意味が review 基準に揃っていない

### やること
- status 表示を review/apply 基準へ寄せる
- `承認 / 保留 / 却下 / 差し戻し / 反映` の意味を画面上で明示する
- apply 側も待機状態の明示を入れる

### 完了条件
- key 側で action 実行時の状態が分かる
- `key の問題` を扱う lane として UI 意味が固定される

---

## Task 4. FAQ triage を「仮判定 + 推奨 lane」画面として磨く

### 対象
- `hotel-chatbot/frontend/admin/faq/triage/index.html`
- `hotel-chatbot/frontend/admin/faq/triage/main.js`

### 現状の問題
- triage の入口はできた
- ただし review 基準の状態表示や、判定理由の説明強度はまだ弱い

### やること
- `仮判定 / 推奨 lane / 推奨 action / 理由` を UI 上でより明確に出す
- status / empty / loading を他画面と整合させる

### 完了条件
- FAQ triage が「自動判定器」ではなく「提案器」であることが画面から読み取れる

---

## Task 5. operator/faq を KB operator と同じ観測性に揃える

### 対象
- `hotel-chatbot/frontend/operator/faq/index.html`
- `hotel-chatbot/frontend/operator/faq/main.js`

### 現状の問題
- operator/faq は動いているが、loading / empty / submit 後の状態表示が review 基準に揃っていない

### やること
- `待機中 / 処理中 / 完了 / 失敗` を明示
- 空状態と件数表示を KB operator と同水準にする

### 完了条件
- operator/faq でも「入力できたのか / 失敗したのか」が UI で分かる

---

## Task 6. operator/kb/review を apply/review 基準で再点検する

### 対象
- `hotel-chatbot/frontend/operator/kb/review/index.html`
- `hotel-chatbot/frontend/operator/kb/review/main.js`

### 現状の問題
- 0件時の empty state は直した
- ただし送信中 / 完了 / 失敗の出し分けは review/apply ほど明示的ではない

### やること
- submit 系 action の状態表示を review/apply 基準へ寄せる
- status 文言を operator 向けに固定する

### 完了条件
- operator/kb/review でも送信状態の観測性が揃う

---

## Task 7. admin index の summary 文言と link ownership を整理する

### 対象
- `hotel-chatbot/frontend/admin/index.html`
- `hotel-chatbot/frontend/admin/main.js`

### 現状の問題
- route ownership は大きく整理済み
- ただし home summary の文言と counts は、現在の review/apply/triage semantics を十分に表していない可能性がある

### やること
- `admin/kb/*` / `admin/faq/*` の lane 分離に合わせて summary 文言を見直す
- actionable / total / pending の意味を現行フローに揃える

### 完了条件
- home から見える数字が、現在の状態遷移と齟齬なく読める

---

## Task 8. old admin 実体の縮退完了

### 対象
- `hotel-chatbot/frontend/admin/review/*`
- `hotel-chatbot/frontend/admin/triage/*`
- `hotel-chatbot/frontend/admin/apply/*`

### 現状の問題
- route は redirect で逃がしているが、repo 上には旧実体が残っている
- ownership が濁る

### やること
- redirect 専用として残すか、完全削除するかを決めて整理する
- `admin/kb/*` を唯一の正式実体にする

### 完了条件
- KB admin の SoT が `admin/kb/*` に一本化される

---

## 推奨順

1. Task 1 `FAQ document considering_issue`
2. Task 2 `FAQ document apply`
3. Task 3 `FAQ key`
4. Task 4 `FAQ triage`
5. Task 5 `operator/faq`
6. Task 6 `operator/kb/review`
7. Task 7 `admin index`
8. Task 8 `old admin 実体の縮退`

## 判断基準

各タスクで必ず確認すること:

- 入力欄が責務ごとに重複していないか
- 状態が `待機中 / 処理中 / Codex待機 / 完了 / 失敗` で観測できるか
- action が結果責務に対応しているか
- LLM が確定判定器ではなく提案器として使われているか
- UI の意味が `admin/kb/review` 基準と矛盾していないか
