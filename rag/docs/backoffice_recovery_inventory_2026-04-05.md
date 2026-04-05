# Backoffice Recovery Inventory (2026-04-05)

目的:
- `admin/review` / `admin/kb/apply` / `operator/kb/review` / `faq_review` まわりの復旧可能状態を固定する
- 運用再開時に、どこまで state を戻せるかを明確化する
- `コーヒーメーカー` / `エレベーター` の現時点の回収状況を切り分ける

## 1. 結論

- `admin/review` の backlog は復旧できる
- `faq_review` の archived state も復旧できる
- `admin/kb/apply` 機能のコードは残っている
- question ID は canonical 1系統へ正規化済み
- event log を append-only 正本として追加済み
- ただし、`apply 完了` / `staged_on_branch` / `followup 切り出し` の実行証跡は現時点で未回収
- `コーヒーメーカー` は batch merged 側に一時採用の痕跡あり
- `エレベーター` は `considering_issue` 止まりで、final 反映証跡は未回収

## 2. 復旧できる state

### 2-1. Admin review triage

参照:
- `scripts/_logs/operator_review/HKN001GNSN.admin-triage.json`

復旧できる内容:
- triage ID
- admin decision
- admin note
- topic
- current KB
- missing
- verification needed

### 2-2. KB review seeded state

参照:
- `scripts/_logs/operator_review/HKN001GNSN.kb-review-state.json`
- `~/.codex/sessions/...`

復旧できる内容:
- `considering_issue` 用の chunk ID
- created/updated timestamp
- heartbeat seeded の痕跡
- 一部 chunk については Codex CLI 対話セッション

解釈:
- live state の `considering_issue_sessions` は空
- ただし `.codex/sessions` を recovery source に使える
- ここは「review 結果」ではなく、「review を始めるための seeded state」が残っているとみなす

確認済み:
- `a3201b78330d` については `kb-considering-ad3aa101-f7df-416d-9ea4-eb73bf2217d6` を回収できた
- Playwright 保存物から `a3201b78330d` の別 session id
  - `kb-considering-a4dbc3b8-f165-462b-8f9c-5665c49928fa`
  も確認できた
- `a3201b78330d` の `problem_statement` は
  - `この内容を確認すること自体は必要。ただし「温泉詳細」として聞くのはおかしい。`
  まで回収できた
- 回収できたメッセージは 8 件で、少なくとも以下を含む
  - user: `返信確認3`
  - assistant: `Codex が確認中です。数十秒かかる場合があります。`
  - assistant: `調査を実行できませんでした: empty_assistant_response`
  - user: `返信確認4`
  - user: `返信確認5`
- `32310699e895` については `kb-considering-d58d0ae4-2e47-4a4e-a478-1fa19a7fe65a` の session bootstrap と
  - `エレベーターなしで閉じてよいかを確認する。`
  の `problem_statement` まで回収できた
- `180b3366630f` / `d2d6515d19d8` は現時点で `.codex/sessions` 上の確定 hit なし
- ただし 2 件とも triage row と historical execution note は残っているため、`problem_statement` は安全側で補完して復旧 state に反映した
  - `180b3366630f`: `子ども向け貸出品の確認自体は必要。運営向け文面では child ではなく子ども表記に寄せる。`
  - `d2d6515d19d8`: `コーヒーメーカーは無しで閉じてよいかを確認する。`

### 2-3. FAQ review archived state

参照:
- `scripts/_logs/faq_review/HKN001GNSN.state.archived_2026-04-03T10-56-44.json`

復旧できる内容:
- `documentProposals` の対象 query
- `target_faq_id`
- `status=considering_issue`

### 2-4. 文面候補

参照:
- `scripts/_fixtures/manual260318.tsv`
- `rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv`
- `scripts/_logs/2026-04-02/faq_population_batch_2026-04-02T18-39-31-090Z.json`

復旧できる内容:
- manual fixture の prior answer
- batch 上で一時採用された merged 文面

### 2-5. historical operator-review corpus

参照:
- `rag/docs/operator_review_answer_remap/HKN001GNSN.json`
- `rag/docs/operator_review_historical_inventory_2026-04-05.md`

復旧できる内容:
- legacy operator-review answer ID
- topic
- 対応 chunk
- 一部 note

解釈:
- これは live queue ではない
- 過去に operator-review answered corpus が少なくとも 33 回答 / 30 topic 存在していた証跡として使う

## 3. backlog と未回収 state

### 3-1. backlog として復旧できるもの

`admin/review` backlog は 16件ある。

参照:
- `scripts/_logs/operator_review/HKN001GNSN.admin-triage.json`

一覧:
- ホワイトボード周辺備品
- ワークスペース
- BBQ設備の台数
- 浴槽の広さ感
- サウナ後のクールダウン設備
- 幼児向け浴室備品
- 大型犬可否
- ペット備品の細目
- 子ども向け貸出品
- 哺乳瓶消毒セット
- 補助便座・踏み台
- テレビ
- エレベーター
- コーヒーメーカー
- 加湿器・空気清浄機
- 救急箱

補足:
- 16件は `admin/review` の候補母集団として復旧できる
- 現在地は `11 pending_review + 4 considering_issue + 1 awaiting_operator_review`
- `kb-review-state` に残っている 4件は、このうち `considering_issue` に一度入れた seeded state にすぎない
- ただし triage 16件の `adminNote` には全件 `Codex auto-routed to operator KB review queue on 2026-04-03` が残っている
- そのため、operator 復旧としては `12 awaiting_operator_review + 4 considering_issue` を別 namespace で再構成できる
- さらに `.codex/sessions/2026/03/04/...` から 2026-04-03 時点の larger execution snapshot を回収できた
- その snapshot では
  - `11 awaiting_operator_review`
  - `4 considering_issue`
  - `1 stopped`
  だった
- `stopped` の 1 件は `522331dd9f71 = サウナ後のクールダウン設備`
- したがって、現時点の最良復旧基準は `1件版` ではなく `historical-codex snapshot` 側

### 3-2. 未回収 state

未回収:
- `admin/kb/apply` 実行結果
- `staged_on_branch`
- `branchName`
- `worktreePath`
- `commitSha`
- `backoffice followup` JSONL
- `コーヒーメーカー` / `エレベーター` の最終 KB apply 証跡

確認済み:
- `scripts/_logs/operator_review/HKN001GNSN.execution.json` は `results: []`
- `rag/docs/backoffice_followups/` は空
- `.backoffice-worktrees/` は現 workspace / related clone に存在しない

## 4. backlog 内の重点案件

### 4-1. エレベーター

ID:
- `32310699e895`

現在地:
- `admin review backlog`: あり
- `kb-review-state`: seeded のみ
- `faq_review archived`: あり
- `apply result`: なし
- `branch staging`: なし
- `final KB reflect`: 未確認

回収済み事実:
- topic: `エレベーター`
- currentKb: `SoT なし`
- verificationNeeded: `施設内にエレベーターがあるかを確認する`
- manual fixture には
  - `施設内にエレベーターは設置されていません。そのため、階段などの他の移動手段をご利用いただく必要があります。`
  が残っている

運用再開時の扱い:
- `admin/review` の重点案件として戻す
- 必要なら manual fixture 文面を参考文面として添える

### 4-2. コーヒーメーカー

ID:
- `d2d6515d19d8`

現在地:
- `admin review backlog`: あり
- `kb-review-state`: seeded のみ
- `faq_review archived`: あり
- `apply result`: なし
- `branch staging`: なし
- `final KB reflect`: 未確認
- `batch merged`: 一時採用痕跡あり

回収済み事実:
- topic: `コーヒーメーカー`
- currentKb: `古い履歴に「コーヒーメーカーはございません」あり`
- verificationNeeded: `コーヒーメーカーの有無と、ある場合は種類を確認する`
- manual fixture には
  - `当施設にはコーヒーメーカーの設置は確認できませんが、キッチンには電気ポットやマグカップ、調味料などが備えられており、ご自身でお湯を沸かしてコーヒーを淹れることは可能です。`
  が残っている
- batch merged には
  - `施設内にコーヒーメーカーはありませんが、電気ポットやマグカップが用意されておりますので、お湯を使ってコーヒーをお楽しみいただけます。`
  が残っている

運用再開時の扱い:
- `admin/review` の重点案件として戻す
- `manual fixture` と `batch merged` の両方を候補文面として再評価する

## 5. 復旧不能とまでは言えないが、今は未確認のもの

- 別端末 / 別 clone / Time Machine / 外付けに残っている branch staging 痕跡
- `コーヒーメーカー` / `エレベーター` の apply 完了後 state
- `ドリップコーヒー` / `給湯器` を含む richer な最終文面

現時点の判断:
- この workspace と現在のサーバで確認できる範囲では、上記は未回収
- ただし完全喪失とは断定していない

補足:
- live queue の復旧結果 `operator/review = 1件` は historical operator corpus の件数と矛盾する
- この差分自体が、live state 欠損の追加根拠になる

## 6. 運用再開の最短手順

1. `admin/review` に triage 16件を backlog として戻す
2. 重点案件として `32310699e895` と `d2d6515d19d8` を先頭で扱う
3. `events.jsonl` を正本、各 JSON を snapshot として扱う
4. state 破損時は `rebuild_backoffice_state_from_events.mjs` で再構築する
3. 候補文面として以下を添える
   - elevator: `manual260318` 文面
   - coffee: `manual260318` 文面 + `batch merged` 文面
4. `awaiting_operator_review` の 1件は operator 送付済みとして別管理する
5. `admin/kb/apply` は空の前提で再開し、旧 apply 履歴が無い前提で扱う
6. 必要なら `followup` / `branch staging` の監査証跡を durable に残す別タスクを切る

## 7. 復旧 state の再生成

復旧 state を既存 JSON に上書きせず再生成するため、namespace 付きの rehydrate スクリプトを追加した。

スクリプト:
- `rag/scripts/rehydrate_admin_review_state.mjs`

実行例:

```bash
node rag/scripts/rehydrate_admin_review_state.mjs --facility HKN001GNSN --namespace recovery-20260405
```

生成先:
- `scripts/_logs/operator_review/recovery-20260405/HKN001GNSN.admin-triage.json`
- `scripts/_logs/operator_review/recovery-20260405/HKN001GNSN.execution.json`
- `scripts/_logs/operator_review/recovery-20260405/HKN001GNSN.approval.json`
- `scripts/_logs/operator_review/recovery-20260405/HKN001GNSN.kb-review-state.json`

auto-route 根拠ベースの operator 復旧:

```bash
node rag/scripts/rehydrate_admin_review_state.mjs --facility HKN001GNSN --namespace recovery-20260405-autorouted --mode autorouted-operator
```

既知の Codex CLI session も注入して復旧:

```bash
node rag/scripts/rehydrate_admin_review_state.mjs --facility HKN001GNSN --namespace recovery-20260405-autorouted-codex --mode autorouted-operator --include-known-codex-sessions 1
```

4/3 時点の larger execution snapshot ベースで復旧:

```bash
node rag/scripts/rehydrate_admin_review_state.mjs --facility HKN001GNSN --namespace recovery-20260405-historical-codex --mode historical-codex-snapshot --include-known-codex-sessions 1
```

生成先:
- `scripts/_logs/operator_review/recovery-20260405-autorouted/HKN001GNSN.admin-triage.json`
- `scripts/_logs/operator_review/recovery-20260405-autorouted/HKN001GNSN.execution.json`
- `scripts/_logs/operator_review/recovery-20260405-autorouted/HKN001GNSN.approval.json`
- `scripts/_logs/operator_review/recovery-20260405-autorouted/HKN001GNSN.kb-review-state.json`

確認済み件数:
- `admin/review` default view: `11 pending_review + 4 considering_issue`
- `admin/review` all statuses: `11 pending_review + 4 considering_issue + 1 awaiting_operator_review`
- `operator/review`: `1件（ホワイトボード周辺備品）`
- `operator/review` auto-route recovery: `12件`
- `execution` auto-route recovery: `12 awaiting_operator_review + 4 considering_issue`

利用方法:
- サーバまたはローカル起動時に `OPERATOR_REVIEW_STATE_NAMESPACE=recovery-20260405` を付ける
- これで既存 state を壊さず、復旧用 state を UI から参照できる
- operator queue を triage 根拠ベースで復旧する場合は `OPERATOR_REVIEW_STATE_NAMESPACE=recovery-20260405-autorouted` を使う

## 8. 参照ファイル

- `scripts/_logs/operator_review/HKN001GNSN.admin-triage.json`
- `scripts/_logs/operator_review/HKN001GNSN.kb-review-state.json`
- `scripts/_logs/operator_review/HKN001GNSN.execution.json`
- `scripts/_logs/operator_review/recovery-20260405/HKN001GNSN.admin-triage.json`
- `scripts/_logs/operator_review/recovery-20260405/HKN001GNSN.execution.json`
- `scripts/_logs/operator_review/recovery-20260405/HKN001GNSN.approval.json`
- `scripts/_logs/operator_review/recovery-20260405/HKN001GNSN.kb-review-state.json`
- `scripts/_logs/operator_review/recovery-20260405-autorouted/HKN001GNSN.admin-triage.json`
- `scripts/_logs/operator_review/recovery-20260405-autorouted/HKN001GNSN.execution.json`
- `scripts/_logs/operator_review/recovery-20260405-autorouted/HKN001GNSN.approval.json`
- `scripts/_logs/operator_review/recovery-20260405-autorouted/HKN001GNSN.kb-review-state.json`
- `scripts/_logs/faq_review/HKN001GNSN.state.archived_2026-04-03T10-56-44.json`
- `scripts/_fixtures/manual260318.tsv`
- `rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv`
- `scripts/_logs/2026-04-02/faq_population_batch_2026-04-02T18-39-31-090Z.json`
- `rag/docs/operator_review_answer_remap/HKN001GNSN.json`
- `rag/docs/operator_review_historical_inventory_2026-04-05.md`
- `rag/docs/operator_review_historical_inventory_2026-04-05.tsv`

## 9. Active / Completed / Archive

整理方針:
- `active`: 現在の backlog として runtime が読む state
- `completed`: 業務上の完了案件
- `archive`: 開発中の試行錯誤、復旧途中の生成物、旧 recovery namespace

現時点の配置:
- active:
  - `scripts/_logs/operator_review/recovery-20260405-historical-codex/`
- completed:
  - `scripts/_logs/operator_review_completed/recovery-20260405-historical-codex/HKN001GNSN.completed-summary.json`
- archive:
  - `scripts/_logs/operator_review_archive/archive-20260405-081943/`

整理スクリプト:
- `rag/scripts/organize_operator_review_state.mjs`

実行例:

```bash
node rag/scripts/organize_operator_review_state.mjs \
  --facility HKN001GNSN \
  --active-namespace recovery-20260405-historical-codex
```

補足:
- backlog に出すのは件の16件だけ
- `archive` は処理済み保管庫ではなく、開発・復旧の痕跡保管庫
- `completed` は active queue の入力ではない
