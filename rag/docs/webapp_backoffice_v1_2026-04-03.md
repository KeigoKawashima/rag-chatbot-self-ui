# Web App Backoffice Spec V1

最終更新: 2026-04-03  
対象: backoffice Web アプリ (`/admin/*`, `/operator/*`)  
目的: KB / FAQ の改善運用を、Web アプリ上の一貫した状態遷移として定義する

## 1. この文書の位置づけ

この文書は、backoffice Web アプリの現行正式仕様 V1 です。  
過去のメモ:

- [operator_review_page_spec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/operator_review_page_spec.md)
- [faq_webapp_decisions_2026-03-29.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/faq_webapp_decisions_2026-03-29.md)
- [kb_review_flow_fix_backlog_2026-04-03.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/kb_review_flow_fix_backlog_2026-04-03.md)

は設計経緯・最小要件・修正 backlog として残す。  
運用判断と実装参照は、この V1 を正とする。

## 2. 目的

この Web アプリの目的は次の 3 点です。

1. KB 不足と FAQ 不足を同じ画面に混ぜず、責務ごとに分離して処理できるようにする
2. `人が判断した結果` が、そのまま task の状態遷移として記録されるようにする
3. `operator に確認が必要なケース` と `admin の知識だけで閉じられるケース` を分離し、不要な確認負荷を減らす

## 3. 非目的

この Web アプリは、次の用途を目的としない。

- 公開チャット UI の代替
- facility 固有ロジックの実装場所
- FAQ / KB の最終正本
- 強い認証基盤や厳密な RBAC

最終正本は chunkspec / dataset / FAQ catalog / index であり、この Web アプリは改善判断のフローを担う。

## 4. 情報設計

backoffice は `KB` と `FAQ` に分離する。

```text
/yado-chat/noel/gensen/
├── admin/
│   ├── kb/
│   │   ├── triage/
│   │   ├── review/
│   │   ├── review/considering_issue/
│   │   └── apply/
│   └── faq/
│       ├── triage/
│       ├── key/
│       ├── key/apply/
│       ├── document/
│       ├── document/considering_issue/
│       └── document/apply/
└── operator/
    ├── kb/
    │   └── review/
    └── faq/
```

旧 `admin/triage`, `admin/review`, `admin/apply`, `operator-review` は正式系ではない。  
正式系は `admin/kb/*`, `admin/faq/*`, `operator/kb/*`, `operator/faq/*` のみとする。

## 5. 認証

認証は `Basic Auth` を使う。  
設計原則は次の通り。

- `admin` と `operator` は役割を分ける
- `admin -> operator` は許可する
- `operator -> admin` は許可しない
- 平文の ID / password は repo に保存しない
- 実運用上の operator ログイン ID は `operator`

これは厳格なセキュリティ基盤ではなく、外部公開 URL に対する運用保護である。

## 6. 用語

- `task`
  - Web アプリ上で処理される 1 件の案件
- `considering_issue`
  - 単発 action では閉じない案件を、継続会話で整理する中間状態
- `operator review`
  - 運営に事実確認または文面提案を依頼する段階
- `apply`
  - 反映前の最終判断段階

## 7. KB フロー

KB の正式フローは次の通り。

```mermaid
flowchart TD
    A["admin/kb/triage"] --> B["admin/kb/review"]
    B --> C["運営確認へ回す"]
    B --> D["KB確定でapplyへ送る"]
    B --> E["継続検討"]
    B --> F["却下"]
    C --> G["operator/kb/review"]
    G --> H["admin/kb/apply"]
    D --> H
    E --> I["admin/kb/review/considering_issue"]
    I --> C
    I --> D
    I --> J["新タスクへ置換"]
    I --> F
    H --> K["ブランチへ積む"]
    H --> L["派生論点を切り出す"]
    H --> E
    H --> F
    L --> M["backoffice_followups JSONL"]
```

ただし、`operator` を通さず `admin` の知識だけで閉じられる場合は、

```text
admin/kb/review
  -> admin/kb/apply
```

の短絡経路を許可する。

### 7.1 triage の役割

`admin/kb/triage` は一次仕分けである。

- review に上げる
- 低価値として閉じる
- 既存 backlog から除外する

ここでは詳細な文面調整や operator 送信は行わない。

### 7.2 review の役割

`admin/kb/review` は、案件の出口を決める画面である。

action は次の 4 つに限定する。

- `運営確認へ回す`
- `KB確定でapplyへ送る`
- `継続検討`
- `却下`

意味:

- `運営確認へ回す`
  - `awaiting_operator_review`
  - admin だけでは事実が閉じない
- `KB確定でapplyへ送る`
  - `awaiting_apply`
  - operator 不要、admin の認識で反映候補に進める
- `継続検討`
  - `considering_issue`
  - 単発 action では閉じないので作業部屋へ入る
- `却下`
  - `stopped`
  - この task は閉じる

### 7.3 considering_issue の役割

`admin/kb/review/considering_issue/` は継続検討の作業部屋である。  
この画面では、次の 2 領域だけを持つ。

- 左: 固定情報
- 右: 継続検討ログ + 下書き入力欄 + 操作

入力欄は 1 つだけ持つ。

- `検討メモ / operator確認文の下書き`

この入力欄は、

- Codex 相談の prompt
- task 下書き
- operator に渡す文面

の共通入力とする。

`problem statement` と `調査依頼/仮説/書き換え依頼` の 2 入力構成は採用しない。  
理由は、どちらも実質的に同じ prompt 文脈であり、責務が重複して利用者を迷わせるため。

#### 画面操作

- `Codexに相談`
- `下書きとして保存`
- `この文面でoperatorへ送る`
- `この内容でapplyへ送る`
- `この内容で新タスクを作り直す`
- `却下して閉じる`

#### Codex の役割

Codex は会話相手ではなく、**分岐提案器** として使う。  
返せる recommendation は次の通り。

- `keep_review`
- `send_to_operator`
- `send_to_apply`
- `reject`
- `close_and_recreate`

つまり Codex は「同じ task の中で詰めるべきか」「operator へ回すべきか」「admin 確定で apply へ送るべきか」「task 自体を作り直すべきか」を提案する。

#### 新タスク再生成

`close_and_recreate` の場合は、

- 現タスクを `stopped`
- 新 task を review 対象として再生成
- topic / currentKb / missing / verificationNeeded / risk まで作り直す

ことを許可する。  
単に文言を書き換えるだけで構造が直らないケースでは、こちらを正とする。

### 7.4 operator/kb/review の役割

operator は KB 事実確認を担う。  
ここでは文面設計や key 設計は行わない。

operator に渡る中心文は `problem_statement` またはその確定下書きである。  
operator はそれに対して事実回答を返す。

### 7.5 apply の役割

`admin/kb/apply` は反映前の最終判断段階である。  
apply は 2 系統を扱う。

- `operator確認済み apply`
- `admin確定 apply`

後者は、operator を経由せず `KB確定でapplyへ送る` または `send_to_apply` 提案から入る。

action は次の 4 つに限定する。

- `回帰テストを実施`
- `ブランチへ積む`
- `再検討へ戻す`
- `却下`

加えて、チャットログ上の即時操作として次を持つ。

- `派生論点を切り出す`

意味:

- `回帰テストを実施`
  - 複数クエリを同時実行し、結果を apply review log に蓄積する
  - 実行対象は現行KBではなく **仮最新KB** とする
  - 仮最新KBとは、`targetChunkId + proposedChunkspecAdditions + admin確定文` を前提に **git worktree 上で dataset/index まで再生成した作業ブランチ** を指す
  - `operator確認済み apply` では `passed=true` なら `awaiting_apply`、失敗なら `regression_failed`
  - `admin確定 apply` では情報的な判断支援として扱い、失敗しても `awaiting_apply` を維持できる
- `ブランチへ積む`
  - `staged_on_branch`
  - 本番 SoT は直接更新しない
  - 作業ブランチに chunkspec / dataset / index の差分を積む
  - 回帰テスト時に既に作業ブランチが作られている場合は、その同じ branch/worktree を再利用する
- `再検討へ戻す`
  - `considering_issue`
- `却下`
  - `stopped`

- `派生論点を切り出す`
  - 元 task の state は維持する
  - `rag/docs/backoffice_followups/<facility>.followups.jsonl` に 1 行追加
  - apply 本線と共存し、派生課題 backlog として別追跡する

branch staging と followup backlog は役割を分ける。

- `ブランチへ積む`
  - SoT に影響する候補差分を git branch/worktree に積む
- `派生論点を切り出す`
  - SoT を変えず、本番 JSONL に append して追跡する

つまり、

- SoT 候補変更 = branch staging
- 追跡ログ / 技術課題 = production JSONL append

とする。

`追記` や `差し戻し` のような曖昧 action は apply では持たない。

#### 回帰テスト UI

`admin/kb/apply` には manual regression panel を置く。

#### 派生論点 backlog

apply 中に「この task 自体は KB 反映対象だが、別の技術論点が見つかった」場合は、Markdown ではなく JSONL に切り出す。  
正本は次の append-only JSONL とする。

- `rag/docs/backoffice_followups/<facility>.followups.jsonl`

各行には少なくとも次を持つ。

- `id`
- `created_at`
- `status`
- `facility_id`
- `source_stage`
- `source_task_id`
- `topic`
- `symptom`
- `details.note`
- `details.execution_note`
- `details.regression_summary`
- `details.failures`
- `details.queries`
- `details.facts`
- `details.hypotheses`
- `details.treatments`
- `details.target_chunk_id`
- `details.proposed_chunkspec_additions`

用途:

- apply の本線とは別に、派生して見つかった技術論点の backlog として使う
- task を close しても、派生論点は JSONL 側で追跡できるようにする
- JSONL は backlog / 観測ログであり、branch staging の対象にはしない

- `原因クエリでテストする`
- `指定クエリでテストする`
- `AI提案クエリでテストする`

をチェックボックスで複数選択できる。  
指定クエリを選んだ場合、query 入力は必須である。  
選択された query 群は同時実行し、結果は chat-like log として保存する。

AI 提案クエリは個別ルールで増やすのではなく、**仮最新KB state と矛盾しない最小件数** を提案する。  
たとえば「存在しない」と admin が確定している対象について、`種類` や `ブランド` のような到達不能な下位属性 query は提案しない。
また AI 提案クエリは、原因クエリまたは admin 確定文から作る **会話 seed を前提にした follow-up query** として評価する。

#### 回帰結果の保存項目

現行実装では少なくとも以下を保存する。

- `selectedModes`
- `customQuery`
- `causeQueries`
- `aiSuggestedQueries`
- `targetChunkId`
- `proposedChunkspecAdditions`
- `queries`
- `summary`
- `facts`
- `hypotheses`
- `treatments`
- `recommendation`

#### admin確定 apply の積込条件

`admin確定 apply` は operator を経由しない代わりに、回帰テスト時に以下を確定する。

- `targetChunkId`
- `proposedChunkspecAdditions`

`ブランチへ積む` はこの 2 つが揃って初めて実行できる。  
実行時は本番 SoT を直接更新せず、作業ブランチに対して

- `rag/data/processed/<facility>.chunkspec.md`
- `rag/data/processed/<facility>.dataset.jsonl`
- `rag/index/<facility>.index.json`

を生成して commit する。

保存する情報:

- `branchName`
- `worktreePath`
- `commitSha`
- `changedFiles`
- `diffSummary`

main への反映は Web アプリでは行わず、このチャットで差分確認後に別途実施する。

#### apply の対話レビュー

`admin/kb/apply` にも `Codexに相談` を置く。  
ここでは回帰ログと admin 確定文を材料に、

- この分析のどこがおかしいか
- 仮最新KB前提でどう解釈すべきか
- 反映可否をどう判断すべきか

を対話的に詰められるようにする。

## 8. FAQ フロー

FAQ の正式フローは次の 2 本に分ける。

```mermaid
flowchart TD
    T["admin/faq/triage"] --> A["admin/faq/key"]
    T --> C["admin/faq/document"]
    A --> B["admin/faq/key/apply"]
    C --> D["admin/faq/document/considering_issue"]
    D --> E["operator/faq"]
    E --> F["admin/faq/document/apply"]
```

`admin/faq/` 自体は処理画面ではなく、`triage / key / document / operator` への分岐メニューとする。

### 8.0 FAQ triage

`admin/faq/triage/` は、機械確定ではなく **仮判定と推奨 lane を提示する入口** である。

ここで扱うもの:

- 既存の `key proposal`
- 既存の `document proposal`

ここでやらないこと:

- 自動確定
- 自動反映
- operator 直接送信

triage が表示する最小情報:

- 現クエリ
- 現時点の回答
- 仮判定
- 推奨 lane
- 推奨 action
- 理由
- target FAQ / condition topic

現行の仮判定:

- `key proposal` -> `suspected_class = key_gap`
- `document proposal` -> `suspected_class = document_gap`

現行の推奨 lane:

- `key proposal` -> `faq_key`
- `document proposal` -> `faq_document`

つまり triage は、判定器ではなく **proposal を整理して人に見せる提案器** である。

### 8.1 FAQ key

`admin/faq/key/*` は、key 追加・derived key 追加の承認フローである。  
operator はここに入らない。

action は現行実装上、次を持つ。

- `承認`
- `保留`
- `却下`
- `差し戻し`
- `反映`

状態遷移:

- `承認` -> `approved`
- `保留` -> `pending`
- `却下` -> `rejected`
- `差し戻し` -> `pending`
- `反映` -> `applied`

### 8.2 FAQ document

`admin/faq/document/*` は、FAQ 文面の改善フローである。  
ここでも `considering_issue` は KB と同じ思想を採る。

- 入力欄は 1 つ
- 右ペインに継続検討ログ
- `Codexに相談 / 下書きとして保存 / この文面でoperatorへ送る`

FAQ 側で operator に渡すのは、文面提案作成の依頼である。  
KB 側のような事実確認とは役割が異なる。

document 系の現行状態:

- `considering_issue`
- `sent_to_operator`
- `operator_submitted`
- `applied`
- `rejected`

document apply の action:

- `受諾`
- `保留`
- `差し戻し`
- `却下`

状態遷移:

- `受諾` -> `applied`
- `保留` -> `operator_submitted`
- `差し戻し` -> `sent_to_operator`
- `却下` -> `rejected`

補足:
- FAQ `considering_issue` は KB と同様に 1 入力欄構成だが、現行実装では `send_to_apply` や `close_and_recreate` は持たない
- operator に渡る中心入力は、`problem_statement` を核にした文面依頼である

## 9. 状態定義

### 9.1 KB

主要状態:

- `pending_review`
- `considering_issue`
- `awaiting_operator_review`
- `awaiting_apply`
- `regression_failed`
- `staged_on_branch`
- `stopped`

補足:
- `queued_review`
- `queued_apply`

は Web 通常経路では使わない。  
これらは legacy / batch 由来の中間状態であり、Web UX の正式状態に含めない。

### 9.2 FAQ

主要状態:

- key:
  - `pending`
  - `approved`
  - `applied`
  - `rejected`
- document:
  - `considering_issue`
  - `sent_to_operator`
  - `operator_submitted`
  - `applied`
  - `rejected`

## 10. UI 原則

```mermaid
flowchart LR
    A["入力欄ひとつ"] --> B["Codexに相談"]
    A --> C["下書きとして保存"]
    A --> D["この文面でoperatorへ送る"]
    A --> E["この内容でapplyへ送る"]
    A --> F["この内容で新タスクを作り直す"]
```

### 10.1 役割は入力欄ではなくボタンで分ける

同じ情報を 2 つの text area に分けない。  
入力は 1 箇所に集約し、用途は action ボタンで分ける。

### 10.2 ログと入力は同じ作業面に置く

`considering_issue` は 3 領域にしない。  
右ペインに

- 継続検討ログ
- 入力欄
- 実行ボタン

をまとめる。

### 10.3 状態を必ず明示する

少なくとも次を区別する。

- `待機中`
- `処理中`
- `Codex待機`
- `完了`
- `失敗`

「送れたのか、まだ待っているのか、失敗したのか分からない」UI は採用しない。

### 10.4 初期タブは案件実態に合わせる

`要レビュー 0 / 継続検討 n` なら、初期タブは `継続検討` に寄せる。  
空タブを最初に見せて、案件が無いように見せない。

### 10.5 apply でも対話的な review log を持つ

`admin/kb/apply` は単発の反映ボタンだけではなく、回帰テスト結果を chat-like log として蓄積する。  
さらに `Codexに相談` による apply review 会話も同じ log に積む。  
管理者はこの log を読み、反映可否を人間判断で確定する。

つまり apply も review の延長であり、単なる最終ボタン画面ではない。

## 11. operator 通知

### 11.1 現行実装

現行の Slack 通知は、legacy の batch operator review 系に残っている。

- route:
  - `/operator-review/batch/notify-slack`
- 用途:
  - batch で溜まった operator review chunk を Slack thread に通知する
- payload 生成:
  - `buildAdminReviewSlackPayload(...)`

現行の V1 正式フローにおいて、`operator/kb/review` と `operator/faq` の Web 導線自体は成立しているが、  
Slack 通知文はまだ legacy batch 実装に寄っており、V1 の正式通知仕様としては未統一である。

### 11.2 次に固定すべき通知文

operator に送る Slack 通知文は、少なくとも次を含む仕様に寄せる。

- タスク種別
- 件数
- 要件 / 要約
- ID / password

これは運用簡便性のための要件であり、厳格な秘密情報管理ではなく、限定チャネル内での backoffice 導線の簡略化を優先する。

## 11.3 deploy / runtime SoT

Web アプリと chatbot runtime の本番 SoT は、repo 内の `rag/deploy/vps/*` とする。  
本番で直接入れた hotfix は、deploy 資材へ戻して一致させることが必須である。

特に `rag-api.service` は `ProtectSystem=full` 前提なので、runtime writable path は deploy 資材側で固定する。

現行の writable path:

- `/opt/rag-app/scripts/_logs`
- `/opt/rag-app/scripts/_codex`
- `/opt/rag-app/rag/data/processed`
- `/opt/rag-app/rag/index`
- `/opt/rag-app/rag/docs`
- `/var/tmp`

加えて、初期セットアップ時に以下は `www-data:www-data` に揃える。

- `/opt/rag-app/rag/data/processed`
- `/opt/rag-app/rag/index`
- `/opt/rag-app/rag/docs`
- `/opt/rag-app/scripts/_logs`
- `/opt/rag-app/scripts/_codex`
- `/var/www/rag-ui`

この条件を満たさないと、KB apply の

- chunkspec 更新
- dataset 再生成
- index 再生成

が `EACCES` で失敗する。

## 12. 何が強くなったか

この運用が強い理由は、出口が明確になったことにある。

1. `operator に回す`
2. `admin の知識で apply へ送る`
3. `継続検討する`
4. `却下する`
5. `task 自体を作り直す`

を区別できるので、曖昧な相談がそのまま task 化されず、状態遷移として残せる。

達成できるようになったこと:

- operator に不要な確認を回さない
- admin の現場知識で task を閉じられる
- 既存 task の主語や論点がズレている時に、構造ごと作り直せる
- `差し戻し / 追記` のような曖昧 action に依存しない
- 何がどこで止まっているかを summary と state から追える

## 13. 今後の拡張余地

V1 の次で扱う候補は次の通り。

- operator Slack 通知文の正式化
- FAQ operator 側にも中心依頼文を明示する
- multi-facility 運用時の facility switch

## 14. 参照

- [operator_review_page_spec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/operator_review_page_spec.md)
- [kb_review_flow_fix_backlog_2026-04-03.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/kb_review_flow_fix_backlog_2026-04-03.md)
- [faq_webapp_decisions_2026-03-29.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/faq_webapp_decisions_2026-03-29.md)
