# FAQ No-Hit Proposal Schema

最終更新: 2026-03-29

## 目的

FAQ no-hit を heuristic で粗く収集した後、AI が次の 3 分類に切り分けるための最小 proposal JSON を定義する。

- `key_extend`
- `document_gap`
- `query_interpretation_issue`

ここでいう proposal は、`/admin/faq/key/` または `/admin/faq/document/` の review 面に渡す前の AI 判定結果である。

## 共通フィールド

すべての proposal は次を持つ。

```json
{
  "proposal_id": "faq-nohit-20260329-001",
  "proposal_kind": "key_extend",
  "current_query": "路面凍結していても車で行けますか？",
  "fallback_path": "isolated_mainline",
  "main_topic": "driving",
  "condition_topic": "winter",
  "derived_topic_key_candidate": "driving_winter",
  "current_selected_faq_id": "",
  "ai_reasoning_brief": "既存FAQの回答範囲で閉じるが、key不足により到達していない。",
  "evidence_queries": [
    "路面凍結していても車で行けますか？",
    "凍った道でも車で行けますか？"
  ],
  "review_status": "pending_review"
}
```

### 共通フィールドの意味

- `proposal_id`
  - proposal の一意 ID
- `proposal_kind`
  - `key_extend | document_gap | query_interpretation_issue`
- `current_query`
  - 観測された no-hit query
- `fallback_path`
  - 最終的にどの経路で Tier2 へ流れたか
- `main_topic`
  - no-hit 時点の main topic
- `condition_topic`
  - no-hit 時点の condition topic
- `derived_topic_key_candidate`
  - もし組み上がっていれば derived key 候補
- `current_selected_faq_id`
  - precheck 時点で近かった FAQ があればその ID
- `ai_reasoning_brief`
  - AI がその分類にした短い理由
- `evidence_queries`
  - 類似 query のサンプル
- `review_status`
  - `pending_review | approved | rejected | deferred`

## 1. key_extend

意味:
- 既存 FAQ の回答文面で閉じる
- 足りないのは `query_topic_keys[]` か derived key だけ

```json
{
  "proposal_id": "faq-nohit-20260329-001",
  "proposal_kind": "key_extend",
  "target_faq_id": "driving_winter",
  "suggested_key": "driving_frozen",
  "key_type": "derived",
  "current_query": "路面凍結していても車で行けますか？",
  "fallback_path": "isolated_mainline",
  "main_topic": "driving",
  "condition_topic": "winter",
  "derived_topic_key_candidate": "driving_winter",
  "current_selected_faq_id": "",
  "ai_reasoning_brief": "既存の driving_winter で答えてよく、凍結系キー追加で吸収できる。",
  "evidence_queries": [
    "路面凍結していても車で行けますか？",
    "凍った道でも車で行けますか？"
  ],
  "review_status": "pending_review"
}
```

### key_extend 専用フィールド

- `target_faq_id`
  - key を追加したい既存 FAQ
- `suggested_key`
  - 追加候補 key
- `key_type`
  - `main | derived`

## 2. document_gap

意味:
- key 設定の前に、operator に文面提案を作らせる必要がある
- admin/document 側で受諾時に key / derived key を設定する

```json
{
  "proposal_id": "faq-nohit-20260329-002",
  "proposal_kind": "document_gap",
  "target_faq_id": "bbq_rain",
  "document_action": "replace_answer_document",
  "operator_instruction": "現在回答と既存FAQ群を見て、固定回答として閉じる文面を提案する。",
  "current_query": "雨の日でもBBQの片付け場所はありますか？",
  "current_answer": "1階のウッドデッキには屋根がないため、雨の日のBBQは基本的におすすめしておりません。2階のバルコニーには屋根があるため、雨の日でもBBQをご利用いただけます。",
  "topic_family_faqs": [
    {
      "faq_id": "bbq",
      "answer": "BBQは1階のウッドデッキと2階のバルコニーでご利用いただけます。..."
    },
    {
      "faq_id": "bbq_rain",
      "answer": "1階のウッドデッキには屋根がないため、雨の日のBBQは基本的におすすめしておりません。..."
    }
  ],
  "problem_statement": "既存のFAQでは雨天時の利用可否までは答えていますが、片付け場所の観点を網羅できていないため、回答に運用上のズレが生じています。本来ユーザーが知りたい点は、雨の日でも利用後の運用がどうなるかにあると考えられます。",
  "fallback_path": "isolated_mainline",
  "main_topic": "bbq",
  "condition_topic": "rain",
  "derived_topic_key_candidate": "bbq_rain",
  "current_selected_faq_id": "bbq_rain",
  "ai_reasoning_brief": "topic 到達はしているが、既存文面では質問意図を閉じきれない。",
  "evidence_queries": [
    "雨の日でもBBQの片付け場所はありますか？"
  ],
  "review_status": "pending_review"
}
```

### document_gap 専用フィールド

- `target_faq_id`
  - 既存 FAQ を差し替えるならその ID。新規なら空でもよい
- `document_action`
  - `replace_answer_document | create_new_faq_document`
- `operator_instruction`
  - operator に渡す文面作成依頼
- `current_answer`
  - 現時点の回答
- `topic_family_faqs`
  - 同じ通常トピック配下の既存 FAQ 一式
- `problem_statement`
  - 既存 FAQ では何が足りず、ユーザーが本来何を知りたいかを説明する文

## 3. query_interpretation_issue

意味:
- FAQ 側で閉じる前に、query normalization / topic interpretation が壊れている
- FAQ review ではなく開発監査へ送る

```json
{
  "proposal_id": "faq-nohit-20260329-003",
  "proposal_kind": "query_interpretation_issue",
  "suspected_issue": "wrong_main_topic",
  "expected_topic_family": "bbq",
  "current_query": "空から水滴る日は？",
  "fallback_path": "isolated_mainline",
  "main_topic": "",
  "condition_topic": "rain",
  "derived_topic_key_candidate": "",
  "current_selected_faq_id": "",
  "ai_reasoning_brief": "本来は BBQ 雨天文脈に寄るべきだが、topic 解釈が弱く FAQ 側で救済できない。",
  "evidence_queries": [
    "空から水滴る日は？"
  ],
  "review_status": "pending_review"
}
```

### query_interpretation_issue 専用フィールド

- `suspected_issue`
  - `wrong_main_topic | missing_main_topic | wrong_condition_topic | bad_normalization`
- `expected_topic_family`
  - 期待される topic family があれば記録

## admin 側の流し先

- `key_extend`
  - `/admin/faq/key/`
- `document_gap`
  - `/admin/faq/document/`
- `query_interpretation_issue`
  - FAQ review ではなく開発監査

## 運用ルール

- heuristic は proposal 候補の粗収集まで
- 最終分類は AI が行う
- `key_extend` では
  - 「この query はこの FAQ で答えてよいか」
  - 「この key を足してよいか」
  の 2 論点を review する
- `document_gap` では operator が文面を提案し、admin/document が受諾時に key / derived key を設定する
- `query_interpretation_issue` は FAQ 側で握りつぶさない
