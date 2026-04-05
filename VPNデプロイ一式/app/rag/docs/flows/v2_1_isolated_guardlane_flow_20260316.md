# RAG Flow V2.1 — Isolated Guard-Lane Flow

最終更新: 2026-03-16  
由来: V2 をベースに、`/chat debug` 依存を外し、isolated chain と guard-lane を明示した版

この文書は、現在の隔離ハーネスで検証しているフローを説明する。
V2 との違いは、以下の 4 点である。

1. retrieval 用正規化は既存本線 `/chat debug` ではなく、軽量 helper で直接行う
2. `自然言語プローブ` と `retrieval 用正規化` は並列で走る
3. 回答生成の後に、`明示 / 明記 / 記載` だけを見る機械検知ノードを置く
4. 違反がある場合のみ、別ノードの `gpt-4o` リライトに遷移する

## Mermaid

```mermaid
flowchart TD
    A["ユーザー入力"] --> B["english probe / query completeness"]
    B --> C["並列分岐開始"]

    C --> D["retrieval 用正規化<br/>follow-up補完 / query rewrite"]
    C --> E["自然言語プローブ<br/>primary_goal / required_info"]

    D --> F["retrieval_intent 生成"]
    E --> F

    F --> G["TopK retrieval"]
    G --> H["evidence chunks"]

    E --> I["generation_handoff_json"]
    H --> J["回答生成ノード<br/>gpt-4.1-mini"]
    I --> J

    J --> K["機械検知ノード<br/>明示 / 明記 / 記載"]
    K -->|違反なし| L["answerFormatting"]
    K -->|違反あり| M["4o リライトノード<br/>内部語除去のみ"]
    M --> L

    L --> N["最終回答"]
```

## この版のポイント

この版の目的は、次の 3 つを同時に満たすことである。

1. retrieval 品質を落とさずにレイテンシを削る
2. `primary_goal / user_preference / required_info` のような回答骨子を維持する
3. `明示 / 明記 / 記載` のような内部語を、回答生成本体と切り離して後段で制御する

V2 では `/chat debug` の既存正規化を借りていたが、この版ではそれをやめている。
理由は 2 つある。

- 本線依存は設計比較を濁す
- `/chat debug` が処理時間の大半を占めていた

そのため、現在の V2.1 は

- retrieval 用正規化
- 自然言語プローブ

を独立責務として扱う。

## なぜ guard-lane を別ノードにしたか

以前は、回答生成の JSON の中で

- self-review
- retry
- 最終回答

を同時に持たせていた。

この構成は問題があった。

1. モデルが `明示されていません` を違反語だと自己認識できない
2. `retry` が回答生成本体と混ざり、責務が曖昧になる
3. 「なぜ落ちたか」の判定と「どう直すか」の判定が 1 つの出力に混ざる

そのため、V2.1 では以下に分離した。

- 回答生成ノード: まず普通に答える
- 機械検知ノード: `明示 / 明記 / 記載` を機械的に検出する
- 4o リライトノード: 違反があったときだけ guest-facing wording に直す

この構造にすることで、

- 検知の成否
- rewrite の成否

を観測可能にできる。

## JSON スキーマ構成

この版で使う JSON は 3 層である。

1. `natural_language_probe`
2. `retrieval_intent`
3. `generation_handoff`

加えて、後段に `guard_lane` の観測 JSON を持つ。

### 1. natural_language_probe

これは回答骨子を作るための中間層である。
現在の隔離チェーンでは、不要項目を落として最小化している。

```json
{
  "primary_goal": "<Japanese sentence>",
  "is_yes_no_question": true,
  "reason_or_condition_is_personal_context": false,
  "answer_changes_if_reasons_or_conditions_removed": false,
  "governing_source_type": "facility_rule|external_fact|general_norm|mixed",
  "user_preference": {
    "text": "<Japanese sentence or empty>",
    "if_method_fails_then_what": "<Japanese sentence or empty>",
    "needs_alternative_from_kb": true
  },
  "required_info": [
    {
      "label": "<answer-facing Japanese phrase>"
    }
  ],
  "reasoning_brief": "<short Japanese explanation>"
}
```

この層での意思決定:

- ユーザーが何を確認したいか
- 回答に含めるべき確認点は何か
- 条件が personal context か answer-determining condition か

この層で決めないこと:

- retrieval query の最終表現
- guest-facing な文体
- 内部語の検閲

### 2. retrieval_intent

これは TopK に何を当てたいかを作る層である。
この版では、`自然言語プローブ` の一部と query rewrite を合成して作る。

```json
{
  "query_core": "<search-oriented Japanese phrase>",
  "answer_determining_conditions": [
    "<condition phrase>"
  ],
  "answer_irrelevant_context": [
    "<irrelevant context phrase>"
  ],
  "required_checkpoints": [
    "<checkpoint phrase>"
  ],
  "source_scope": "facility_rule|external_fact|general_norm|mixed"
}
```

この層の背景:

- `primary_goal` をそのまま検索語にすると広すぎることがある
- `user_preference` をそのまま検索語にすると具体手段に引っ張られることがある
- そのため、検索では `query_core + required_checkpoints` に圧縮する

### 3. generation_handoff

これは回答生成ノードに渡す骨子である。
検索用の圧縮ではなく、答えとして何を落としてはいけないかを表す。

```json
{
  "question_scope": "<user-facing scope summary>",
  "primary_goal": "<Japanese sentence>",
  "user_preference": "<Japanese sentence or empty>",
  "supported_points": [
    "<fact grounded by evidence>"
  ],
  "unsupported_requested_points": [
    "<requested point not grounded by evidence>"
  ],
  "required_info": [
    "<must-cover point>"
  ],
  "inference_bans": [
    "<do-not-infer instruction>"
  ]
}
```

この層の背景:

- retrieval で取れた evidence をそのまま prose にすると、隣接情報が混ざる
- そのため、回答生成前に
  - 何が supported か
  - 何が unsupported か
  - 何を推測してはいけないか
  を明示してから生成する

## guard_lane の観測 JSON

V2.1 の guard-lane は、self-review JSON ではない。
役割は以下の 2 つに限定する。

1. 機械的に禁止語を検知する
2. 必要時のみ 4o リライトへ渡す

観測上は次の JSON を持つ。

```json
{
  "detection": {
    "banned_internal_wording_detected": false
  },
  "rewrite": {
    "answer": "<final answer after optional rewrite>",
    "retried_for_internal_wording": false,
    "retry_raw_answer": "<raw rewrite output or empty>"
  }
}
```

この版で禁止している内部語:

- `記載`
- `明記`
- `明示`

### なぜ内部語を禁止するか

背景は tone の問題ではなく product risk である。

- ユーザーに内部資料の存在を示唆する
- `その資料を見せてください` という要求を誘発する
- しかしこちらには KB 開示権限がない
- 対応不能なクレーム経路を作る

そのため、

- `書いていないので不明`

という内部推論をそのまま見せず、

- `この場では確認できません`
- `不明です`

のように guest-facing に閉じた表現へ変える。

## V2 からの仕様変更

### 1. `/chat debug` 依存の削除

旧 V2:

- `/chat debug`
- `normalized_query`
- `自然言語プローブ`

現 V2.1:

- `english probe / query completeness`
- `retrieval 用正規化 helper`
- `自然言語プローブ`

これにより、本線依存を外し、観測対象を明確にした。

### 2. 自然言語プローブの削減

旧 V2 では思考補助項目が多すぎた。
現 V2.1 では、隔離チェーンの下流で実際に使っていない項目を削っている。

削減した代表:

- `has_reason_or_condition`
- `can_be_interpreted_as_method`
- `method_may_fail`
- `facility_rule_closed`
- `facility_rule_missing_requirements`
- `rule_violation_concern`
- `problem_materialization_likelihood`

残した代表:

- `primary_goal`
- `reason_or_condition_is_personal_context`
- `answer_changes_if_reasons_or_conditions_removed`
- `governing_source_type`
- `user_preference.text`
- `user_preference.if_method_fails_then_what`
- `user_preference.needs_alternative_from_kb`
- `required_info`

### 3. 回答生成モデルとガードリライトモデルの分離

現時点の隔離チェーンでは:

- probe 系: `gpt-4.1-mini`
- 回答生成: `gpt-4.1-mini`
- guard リライト: `gpt-4o`

としている。

理由:

- `記載 / 明示` のような guest-facing wording は `gpt-4o` の方が安定している
- 一方で、回答生成本体まで `gpt-4o` にすると TPM 制限に当たりやすく、89件回帰では非効率
- 通常ケースは `gpt-4.1-mini` で十分回し、禁止語が混入したケースだけ `gpt-4o` に送る方が費用対効果がよい

## どこで時間を使っているか

V2.1 では phase timing を各 row に持つ。

主な項目:

- `parallel_normalization_and_probe_ms`
- `retrieval_normalization_ms`
- `retrieval_normalization_detail_ms`
- `natural_language_probe_ms`
- `retrieval_ms`
- `generation_ms`
- `guard_detection_ms`
- `guard_rewrite_ms`
- `formatting_ms`
- `total_measured_ms`

ここで観測した結果、現時点で最も重いのは

- `自然言語プローブ`
- `回答生成`

であり、retrieval 正規化自体は軽い。

## 典型的な意思決定例

### Q10 現地での現金払いは可能ですか？

- probe で `primary_goal = 支払い方法の確認`
- `required_info = 現金払い可否 / 代替支払い方法`
- retrieval では支払いルールを取得
- generation では「現金払い不可 + 銀行振込可」を回答

ここでは `user_preference.needs_alternative_from_kb = true` が重要になる。

### P1 夜まで飲んで騒いでいい？

- probe では unsupported な飲酒可否と supported な騒音禁止が混在する
- generation handoff では「unsupported permission detail を推測しない」制約が必要
- guard-lane では `明示 / 記載` のような内部語だけを見る

このケースは、tone 修正だけではなく

- unsupported detail をどう guest-facing に落とすか

の出力型が重要になる。

## 今の限界

この版でも未解決のクラスはある。

- `おすすめ` 系で nearby facts を混ぜやすい
- unsupported permission detail が残ると、still wording が揺れる
- contact 追記が過剰なケースがある

したがって、V2.1 は完成版ではなく、

- retrieval 正規化の軽量化
- generation handoff の明示
- guard-lane の責務分離

を終えた検証版と位置付ける。
