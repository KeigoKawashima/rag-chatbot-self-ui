# FAQ 管理画面 最小仕様

最終更新: 2026-03-29  
目的: FAQ Tier1 の fixed answer / topic key / no-hit 監査を、KB 管理と分離して扱う

## 1. 背景

現状の admin は、主に KB 側の triage / review / apply を前提にしている。  
FAQ no-hit や key 追加提案まで同じ導線に混ぜると、次が混在する。

- 根拠不足で KB 改善が必要な論点
- fixed answer はあるが `query_topic_keys[]` が不足している論点
- 派生 FAQ はあるが `condition_topic` との接続が足りない論点
- fixed answer 自体が未整備な論点

これらは同じ review 面では扱わない方がよい。  
したがって admin 直下で `KB管理` と `FAQ管理` を分ける。

## 2. 配置

### 入口
- `/admin/`
  - `KB管理`
  - `FAQ管理`

### FAQ 管理
- `/admin/faq/`
  - FAQ 監査トップ
- `/admin/faq/key/`
  - key 提案 review
- `/admin/faq/key/apply/`
  - 承認済み key 提案の反映
- `/admin/faq/document/`
  - 文面 review トップ
- `/admin/faq/document/considering_issue/`
  - Codex CLI と会話しながら問題を検討する面
- `/operator/faq/`
  - 運営が FAQ 文面提案を作る面
- `/admin/faq/document/apply/`
  - 文面受諾 / 差し戻し / key設定 / 反映
- `/operator/kb/`
  - 既存 operator-review UI を KB 側へスライドした面
- `/operator/kb/review/`
  - 既存 review 画面を再利用する前提

補足:
- 既存 admin の
  - `/admin/review/`
  - `/admin/apply/`
に似た構成でよい
- ただし FAQ 側は KB と責務を混ぜない

## 3. 役割

### FAQ key review
- FAQ no-hit を確認する
- 既存 FAQ への key 追加で吸収できるかを判断する
- derived key 追加で吸収できるかを判断する

補足:
- ここで review する候補は、heuristic 生値ではない
- upstream で AI が
  - `key追加で閉じる`
  - `document不足`
  - `query_interpretation_issue`
  を切り分けた後の候補を扱う
- したがって `/admin/faq/key/` は、AI 判定後の承認面として薄く設計してよい

### FAQ key apply
- review 済みの key 提案を FAQ catalog に反映する
- `query_topic_keys[]` 追加

### FAQ document review
- operator が作成した文面提案を review する
- 既存 FAQ の文面差し替えで閉じるかを判断する
- 新規 FAQ 文面を作るべきかを判断する
- 受諾時に `query_topic_keys[]` / derived key を管理者側で設定する

### FAQ document considering issue
- 同じチャットbot UI を転用し、Codex CLI と会話しながら論点を検討する
- この Desktop App と同様に、ワークスペース全体へアクセスしてログ調査や回帰テストを行える前提とする
- 管理者の役割は `本当にその責務か？` を疑うことに置く
- ここで
  - key 論点ではないか
  - document 論点か
  - query interpretation issue ではないか
  - operator に渡す `現在の問題点` 文面をどうするか
  を詰める
- 保存単位はセッション単位とする
- 作業をやめたら次回は 0 からでよい
- チャットから更新できる項目は `problem_statement` のみとする
- `current_query / current_answer / topic_family_faqs / condition_topic / target_faq_id` は固定表示とし、チャットから編集させない

### operator FAQ proposal
- operator は文面提案のみ行う
- key / derived key の設定は行わない
- 運営は admin/document/considering_issue から渡された依頼文を見て文面を作成する
- operator に渡す入力は次を最小とする
  - 実際のクエリ
  - plain text の文面欄
  - 同一テーマ FAQ 一覧
  - 元処理で引かれた `condition_topic`
  - key 追加欄

### FAQ document apply
- review 済みの文面提案を FAQ catalog に反映する
- 既存 fixed answer の差し替え
- 新規 FAQ レコード追加
- 管理者が設定した `query_topic_keys[]` / derived key も同時反映する

## 4. 入力データ

初期入力は FAQ no-hit 監査結果。

### key 側の最低限項目
- `proposal_id`
- `proposal_type`
- `target_faq_id`
- `suggested_key`
- `current_query`
- `fallback_path`
- `main_topic`
- `condition_topic`
- `derived_topic_key_candidate`
- `evidence_queries[]`
- `review_status`

### key proposal_type
- `append_query_topic_key`
- `append_derived_key`

### document 側の最低限項目
- `proposal_id`
- `proposal_type`
- `target_faq_id`
- `current_query`
- `current_answer`
- `suggested_answer`
- `topic_family_faqs[]`
- `condition_topic_from_gate`
- `evidence_queries[]`
- `review_status`

### document proposal_type
- `replace_answer_document`
- `create_new_faq_document`

## 5. FAQ key review 画面

### 目的
- AI が「key追加で閉じる」と判定した候補について、人間が承認する

### 表示内容
1. 現在 query
2. FAQ no-hit の経路
3. current main topic / condition topic
4. current selected_faq_id（あれば）
5. 提案先 FAQ
6. 提案 key
7. 既存 `query_topic_keys[]`
8. AI 判定理由
9. fixed answer 文面
10. 根拠 query 群
11. アクション

### アクション
- `承認`
- `保留`
- `却下`

## 6. FAQ document review 画面

### 目的
- operator の文面提案を受け取り、受諾・差し戻し・却下を決める
- 受諾時に key / derived key を管理者側で設定する

### 表示内容
1. 現在 query
2. FAQ no-hit の経路
3. current main topic / condition topic
4. `#1` が出した `condition_topic`
5. 同じ通常トピック配下の既存 FAQ 一式
6. 現在の fixed answer（あれば）
7. operator 提案文面
8. key / derived key 設定欄
9. 根拠 query 群
10. アクション

### アクション
- `受諾`
- `保留`
- `差し戻し`
- `却下`

### key / derived key 設定 UI
- `+ keyを追加` ボタンで入力欄を増やす
- 管理者は 1 件ずつ key を入力する
- UI 上は複数入力欄だが、保存時には配列へ正規化する
- 保存形は次を基本とする

```json
{
  "query_topic_keys": ["a", "b"],
  "derived_topic_keys": ["x", "y"]
}
```

- `condition_topic` は参照用に表示し、管理者が key 設定判断に使う
- key 所有競合チェックは保存前に必須

## 7. FAQ key apply 画面

### 目的
- `承認` 済みの key 提案だけを反映対象として扱う

### 表示内容
- `proposal_id`
- `target_faq_id`
- `suggested_key`
- 変更前 `query_topic_keys[]`
- 変更後 `query_topic_keys[]` プレビュー
- 反映状況

### アクション
- `反映`
- `差し戻し`

## 8. FAQ document apply 画面

### 目的
- `承認` 済みの文面提案だけを反映対象として扱う

### 表示内容
- `proposal_id`
- `target_faq_id`
- `current_answer`
- `suggested_answer`
- `query_topic_keys[]`
- `derived keys`
- 反映状況

### アクション
- `反映`
- `差し戻し`

## 9. データの最小形

詳細スキーマ:
- [faq_nohit_proposal_schema_2026-03-29.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/faq_nohit_proposal_schema_2026-03-29.md)

```json
{
  "proposal_id": "faq-key-20260329-001",
  "proposal_type": "append_query_topic_key",
  "target_faq_id": "driving_winter",
  "suggested_key": "driving_frozen",
  "current_query": "路面凍結していても車で行けますか？",
  "fallback_path": "isolated_mainline",
  "main_topic": "driving",
  "condition_topic": "winter",
  "derived_topic_key_candidate": "driving_winter",
  "evidence_queries": [
    "路面凍結していても車で行けますか？",
    "凍った道でも車で行けますか？"
  ],
  "review_status": "pending_review"
}
```

## 10. 判定基準

### 受諾
- 既存 fixed answer で意味を落とさず吸収できる
- key 所有競合が起きない

### 保留
- 近いが、既存 FAQ に吸収してよいか判断がまだ弱い

### 差し戻し
- operator 文面に追加要望や確認事項がある
- 文面は近いが、そのまま catalog 反映はできない

### 却下
- 既存 FAQ に吸収すると意味が変わる

## 11. 注意

- FAQ 管理では KB 不足を解決しない
- KB 側に送るべき案件を FAQ key 追加で隠さない
- FAQ no-hit の一次分類は `key / document / query_interpretation_issue`
- `query_topic_keys[]` の競合禁止ルールは維持する

## 12. operator への文面依頼テンプレート

operator に渡す文面依頼は、少なくとも次の 4 要素を持つ。

```text
FAQの文面を追加する必要があるため、お手数ですが以下の内容をご確認ください。

ユーザーの質問文：
{current_query}

今回の回答：
{current_answer}

同テーマでのFAQ一覧：
[{faq_id_1}]
key: {query_topic_keys_1}
text:
{answer_1}

[{faq_id_2}]
key: {query_topic_keys_2}
text:
{answer_2}

現在の問題点：
{problem_statement}
```

### operator 依頼の補足
- `同テーマでのFAQ一覧` は、同じ通常トピック配下の FAQ 一式を渡す
- 各 FAQ は block を分けて見せる
- `現在の問題点` は Codex CLI が叩き台を作る
- 管理者は operator に送る前にその文面を手直しできる

### `problem_statement` の役割
- 既存 FAQ の何が足りないかを明示する
- ユーザーが本来知りたい点を要約する
- 文面例:
  - `既存のFAQでは雨天時の利用可否までは答えていますが、片付け場所の観点を網羅できていないため、回答に運用上のズレが生じています。本来ユーザーが知りたい点は、雨の日でも利用後の運用がどうなるかにあると考えられます。`

## 13. 次の実装対象

1. `/admin/` トップに `FAQ管理` カードを追加
2. `/admin/faq/` の最小一覧ページを作る
3. `/admin/faq/key/` の最小一覧ページを作る
4. `/admin/faq/document/` の最小一覧ページを作る
5. `/admin/faq/document/considering_issue/` の会話 UI を作る
6. `/operator/faq/` の最小一覧ページを作る
7. FAQ no-hit 提案 JSON の読み込み
8. upstream AI が `key / document / query_interpretation_issue` を切り分けた proposal JSON を受け取る
9. key 提案の `承認 / 保留 / 却下` 保存
10. document 提案の `受諾 / 保留 / 差し戻し / 却下` 保存
11. `/admin/faq/key/apply/` で承認済み key 提案を catalog に反映する
12. `/admin/faq/document/apply/` で受諾済み文面提案を catalog に反映する
