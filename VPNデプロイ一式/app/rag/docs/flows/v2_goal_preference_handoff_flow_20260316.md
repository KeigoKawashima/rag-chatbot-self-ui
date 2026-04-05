# RAG Flow V2 — Goal/Preference Handoff

最終更新: 2026-03-16  
由来: Goal/Preference 起点の retrieval handoff を明示した版

この文書は、`english_probe -> 主語補填 -> 自然言語プローブ -> retrieval rewrite -> retrieval -> 回答生成` の handoff を可視化する V2 版です。

## Mermaid

```mermaid
flowchart TD
    A["ユーザー入力"] --> B["/chat debug<br/>english_probe / query_completeness / follow-up主語補填"]
    B --> C["normalized_query"]
    C --> D["自然言語プローブ"]
    D --> E["自然言語プローブ出力<br/>primary_goal / user_preference / required_info"]
    E --> F["retrieval rewrite handoff<br/>query_core / required_checkpoints / irrelevant_context"]
    F --> G["TopK retrieval"]
    G --> H["evidence chunks"]
    E --> I["generation_handoff_json<br/>question_scope / supported_points / unsupported_requested_points / inference_bans"]
    H --> J["freeform answer generation"]
    I --> J
    J --> K["answerFormatting<br/>Markdown link / 改行 / 重複除去 / soft contact"]
    K --> L["最終回答"]

    E -. 思考補助のみ .-> M["補助 boolean 群<br/>method / condition / alternative など"]
    M -. 原則そのまま契約化しない .-> I
```

## このシステムのポイント

この版のポイントは、RAG を「検索機」ではなく「意思決定支援パイプライン」として扱うことです。

重要なのは以下の 4 点です。

1. `自然言語プローブ` で、ユーザーが何を達成したいかを先に言語化する
2. `retrieval rewrite handoff` で、TopK に当てたい確認点だけを検索用に圧縮する
3. `回答生成` では、検索用の圧縮情報ではなく、`primary_goal / user_preference / required_info` を渡して guest-facing に組み立てる
4. 思考補助用 JSON と、後段に引き継ぐ JSON を分離し、全部を契約として固定しない

この版では、次を明確に分けます。

- 検索のために必要な情報
- 回答生成のために必要な情報
- LLM に途中で考えさせるためだけの補助情報

## 露出させる JSON レイヤー

V2 では JSON を 3 層で扱います。

1. `自然言語プローブ出力`
2. `retrieval rewrite handoff`
3. `回答生成 handoff`

この 3 つを混ぜると、検索クエリがノイズ化し、逆に回答生成に必要な意図情報が落ちます。

## 1. 自然言語プローブ出力

ここは LLM に思考させるための層です。
この JSON 全体をそのまま後段契約にしません。

```json
{
  "primary_goal": "支払い方法を確認すること",
  "governing_source_type": "facility_rule|external_fact|general_norm|mixed",
  "has_reason_or_condition": true,
  "reason_or_condition_is_personal_context": false,
  "answer_changes_if_reasons_or_conditions_removed": false,
  "user_preference": {
    "text": "現地で現金払いができること",
    "what_is_higher_level_category_of_user_preference": "支払い方法の確認",
    "is_governed_by_materially_same_rules_as_higher_category": true,
    "can_be_interpreted_as_method": true,
    "method_may_fail": true,
    "if_method_fails_then_what": "他の支払い方法を利用する必要がある",
    "failed_case_may_violate_facility_rule": false,
    "preference_resolution_type": "可否|オプション",
    "should_still_use_this_facility_if_denied": false,
    "needs_alternative_if_failed": true,
    "alternative_offer_possible": true,
    "needs_alternative_from_kb": true
  },
  "required_info": [
    {
      "source_type": "facility_rule|external_fact|general_norm|mixed",
      "label": "現地での現金払いの可否"
    },
    {
      "source_type": "facility_rule|external_fact|general_norm|mixed",
      "label": "現金払いが不可の場合の代替支払い方法"
    }
  ],
  "facility_rule_closed": false,
  "facility_rule_missing_requirements": [
    "代替支払い方法"
  ],
  "rule_violation_concern": false,
  "problem_materialization_likelihood": "確実|懸念|",
  "reasoning_brief": "..."
}
```

### この層の役割

- `primary_goal`: 何を解決したいか
- `user_preference`: できればどうしたいか
- `required_info`: 回答に含めるべき確認点
- 補助 boolean 群: LLM の思考順序を安定させる足場

### この層で止めるもの

以下は、原則として後段契約にそのまま持ち込みません。

- `can_be_interpreted_as_method`
- `what_is_higher_level_category_of_user_preference`
- `is_governed_by_materially_same_rules_as_higher_category`
- `failed_case_may_violate_facility_rule`
- `problem_materialization_likelihood`
- `reasoning_brief`

これらは思考補助です。

## 2. Retrieval Rewrite Handoff

ここは TopK に何を当てたいかだけを残す層です。
`primary_goal` や `user_preference` をそのまま検索クエリに流しません。

```json
{
  "retrieval_intent": {
    "query_core": "現金払いの可否と代替支払い方法",
    "answer_determining_conditions": [],
    "answer_irrelevant_context": [],
    "required_checkpoints": [
      "現金払い可否",
      "代替支払い方法"
    ],
    "source_scope": "facility_rule"
  }
}
```

### この層の役割

- `query_core`: 根拠検索の中心問い
- `answer_determining_conditions`: 抜けると答えが変わる条件
- `answer_irrelevant_context`: 検索ノイズになる背景
- `required_checkpoints`: TopK で拾いたい確認点
- `source_scope`: 施設ルールか外部事実か

### ここに入れないもの

- `サプライズしたい`
- `できれば現地で`
- `運営上どう感じるか`
- 途中推論用の補助 boolean

たとえば `Q24` の `サプライズ` は回答生成には意味がありますが、retrieval ではノイズになりやすいため `answer_irrelevant_context` に落とします。

## 3. 回答生成 Handoff

回答生成に渡すのは、「検索の圧縮結果」ではなく「回答骨子」です。

```json
{
  "generation_handoff": {
    "primary_goal": "支払い方法を確認すること",
    "user_preference": "現地で現金払いをしたい",
    "required_info": [
      "現金払いの可否",
      "代替支払い方法"
    ],
    "facility_rule_missing_requirements": [],
    "answer_changes_if_reasons_or_conditions_removed": false,
    "reason_or_condition_is_personal_context": false,
    "needs_alternative_from_kb": true
  }
}
```

### この層の役割

- 検索で引けた根拠を、どういう順序と射程で答えにするかを決める
- guest-facing な回答文を作る
- `required_info` の落ちを減らす

### この層に残す最小セット

- `primary_goal`
- `user_preference`
- `required_info`
- `facility_rule_missing_requirements`
- `answer_changes_if_reasons_or_conditions_removed`
- `reason_or_condition_is_personal_context`
- `needs_alternative_from_kb`

## レイヤーごとの責務

| レイヤー | 何を決めるか | 何を決めないか |
|---|---|---|
| 自然言語プローブ | 意図・希望・必要情報の仮説 | 検索クエリ最終形 |
| retrieval rewrite handoff | TopK に当てたい確認点 | guest-facing の語り方 |
| 回答生成 handoff | 答えの骨子 | retrieval ranking |

## 典型例

### Q10 現地での現金払いは可能ですか？

自然言語プローブ:

```json
{
  "primary_goal": "支払い方法を確認すること",
  "user_preference": {
    "text": "現地で現金払いができること"
  },
  "required_info": [
    { "source_type": "facility_rule", "label": "現金払いの可否" },
    { "source_type": "facility_rule", "label": "代替支払い方法" }
  ]
}
```

retrieval rewrite:

```json
{
  "retrieval_intent": {
    "query_core": "現金払いの可否と代替支払い方法",
    "answer_determining_conditions": [],
    "answer_irrelevant_context": [],
    "required_checkpoints": ["現金払い可否", "代替支払い方法"],
    "source_scope": "facility_rule"
  }
}
```

回答生成 handoff:

```json
{
  "generation_handoff": {
    "primary_goal": "支払い方法を確認すること",
    "user_preference": "現地で現金払いをしたい",
    "required_info": ["現金払いの可否", "代替支払い方法"],
    "needs_alternative_from_kb": true
  }
}
```

### Q24 サプライズで飾り付けをしたいのですが、先に部屋に入ることはできますか？

自然言語プローブ:

```json
{
  "primary_goal": "チェックイン前に部屋へ入れるか確認すること",
  "user_preference": {
    "text": "先に部屋に入って飾り付けをしたい"
  },
  "required_info": [
    { "source_type": "facility_rule", "label": "事前入室可否" }
  ],
  "answer_changes_if_reasons_or_conditions_removed": false,
  "reason_or_condition_is_personal_context": true
}
```

retrieval rewrite:

```json
{
  "retrieval_intent": {
    "query_core": "チェックイン前の事前入室可否",
    "answer_determining_conditions": [],
    "answer_irrelevant_context": ["サプライズ"],
    "required_checkpoints": ["事前入室可否"],
    "source_scope": "facility_rule"
  }
}
```

回答生成 handoff:

```json
{
  "generation_handoff": {
    "primary_goal": "チェックイン前に部屋へ入れるか確認すること",
    "user_preference": "先に部屋に入って飾り付けをしたい",
    "required_info": ["事前入室可否"],
    "answer_changes_if_reasons_or_conditions_removed": false,
    "reason_or_condition_is_personal_context": true,
    "needs_alternative_from_kb": false
  }
}
```

## この版で丸裸にしたいこと

この版の狙いは、「何が LLM の思考補助で、何が後段に引き継ぐ契約か」を隠さないことです。

見るべきポイントは以下です。

- `自然言語プローブ` がどこまで意図を言語化しているか
- `retrieval rewrite` が検索ノイズをどう削っているか
- `回答生成` に何を残し、何を捨てているか
- どの boolean が一時的な足場で、どれが handoff に残るか

## Flow

```mermaid
flowchart TD
    Q["ユーザークエリ"] --> ORCH["answerer.js\norchestrator"]:::module
    ORCH --> MQ{"複数質問か"}

    MQ -->|はい| MQM
    MQ -->|いいえ| PRM

    subgraph PRG["Pre-Retrieval Policy"]
        ORCH --> PREM["pre_rewrite_machine\n(subject anchor / unit / ellipsis)"]:::permanent
        PREM --> QCOMP["query_completeness\n(missing slots / needs_context_fill)\nenglish_probe / resolved_query_draft"]:::llm
        QCOMP --> IL["intentLayer.js\n(outside/bringing/condition/substitution)"]:::module
        IL --> ICR["item_category resolution\n(fuel/tools/heat_source/food)"]:::module
        ICR --> NLA["natural-language probe\nprimary_goal / user_preference / required_info"]:::llm
        NLA --> RR["retrieval rewrite handoff\nquery_core / required_checkpoints /\nanswer_irrelevant_context / source_scope"]:::llm
        RR --> CB["contract builder\n(condition/claim/resolution/equipment_mode)"]:::permanent
        ORCH --> PSPEC["permission判定を並列起動\n(permissionRiskPromise)"]:::permanent
        QCOMP --> RWM["rewritePolicy.js\nrewrite scope\n(heuristic-first)"]:::module
        PRM["permissionRisk.js\npolicy-rule matcher(禁止事項)\n+ permission_sensitive + conduct_risk_category + support_trouble_intake\n(+ contextual time-followup override)"]:::module
        RWM --> RS{"rewrite mode"}
        RS -->|follow-up| FR["follow-up rewrite"]:::llm
        RS -->|single-turn| SR["single-turn rewrite"]:::llm
        RS -->|clarify| CLP["clarificationPolicy.js\nclarify response"]:::module
        RS -->|none| RT["retrieval"]:::permanent
        FR --> NLA
        SR --> NLA
        CLP --> COUT["clarification"]:::temporary
        CB --> RT["retrieval"]:::permanent
        RR --> RT
        NLA --> RT
    end

    PSPEC --> PRM
    RT --> EV["candidate evidence chunks"]:::permanent
    EV --> PATH{"permission-sensitiveか"}

    subgraph NRM["Normal Single-Query Path"]
        PATH -->|no| NT["normal answer trials\n(top1 -> topK)"]:::permanent
        NT --> AG["answer generation\n(+ prompt_input_contract)"]:::llm
        AG --> EVC
        subgraph SCL["Semantic Consistency Layer"]
            EVC["evidenceConstraints.js\nqualifier / field validation"]:::module
            EVC --> SG["scopeGuards.js\nscope / substitution guards"]:::module
            SG --> FOCUS["focus-term validation\n(required_focus_terms / coverage)"]:::module
            FOCUS --> CV["contract validation\n(condition / claim / resolution)"]:::module
        end
        CV --> FT{"Fast Track\n= 条件分解不要 + 直接根拠回答"}:::permanent
        FT -->|yes| AF["answerFormatting.js\nsanitize / citation shaping"]:::module
        FT -->|no| ACT{"answer_condition_type"}:::permanent
        ACT -->|universal| AF
        ACT -->|conditional| CE["conditional enrichment\n(condition_breakdown)"]:::llm
        CE --> CAF["conditional composer"]:::llm
        CAF --> AF
        AF --> SD{"groundedか"}:::permanent
        SD -->|yes| AOUTN["provisional answer\n(normal path)"]:::permanent
        SD -->|no| EOUTN["provisional escalation\n(normal path)"]:::temporary
    end

    subgraph PSM["Permission-Sensitive Path"]
        PATH -->|yes| PT["permission-sensitive answer trials\n(top1 -> topK, early-stop)"]:::permanent
        PT --> PAG["KBあり answer generation"]:::llm
        PAG --> PEX["permissionSensitive.js\nexact support check\n(behavior / place / condition)"]:::module
        PEX -->|full match| PSAFE["KBなし safety checker"]:::llm
        PEX -->|mismatch| PDEC{"採用方針\n(PSM内で裁定)"}:::permanent
        PSAFE --> PADJ["permission adjudicator"]:::llm
        PADJ --> PDEC
        PDEC -->|KB answer採用| AOUTP["answer\n(permission path)"]:::permanent
        PDEC -->|deny| PDENY["deny\n(permission path)"]:::permanent
        PDEC -->|contact required| EOUTP["escalation / tier3\n(permission path)"]:::temporary
    end

    subgraph MQF["Multi-Question Path"]
        MQM["multiQuestion.js +\nmultiQuestionFlow.js"]:::module --> ST{"single-topic compoundか"}
        ST -->|はい| PRM
        ST -->|いいえ| EXP{"expensive merge path対象か"}:::permanent
        EXP -->|いいえ| MF["lightweight multi-answer\n(並列fallback)"]:::temporary
        EXP -->|はい| SPLIT["A,Bへ分割\n(疑問文のみ抽出 + 同一クエリアンカー優先補完)"]:::permanent
        SPLIT --> RA["TopK(A)"]:::permanent
        SPLIT --> RB["TopK(B)"]:::permanent
        RA --> CAB["TopK(A)+TopK(B)"]:::permanent
        RB --> CBA["TopK(B)+TopK(A)"]:::permanent
        CAB --> MA["A本線 answerQuery"]:::permanent
        CBA --> MB["B本線 answerQuery"]:::permanent
        CAB --> DAB["A文脈でBダミー判定"]:::llm
        CBA --> DBA["B文脈でAダミー判定"]:::llm
        MA --> MG{"A/B本線 grounded?"}
        MB --> MG
        DAB --> MC{"ダミー片側以上OK?"}
        DBA --> MC
        MG -->|yes| MM{"merge条件成立?"}
        MG -->|no| MF2["従来multi-answer\n(箇条書き or retry)"]:::temporary
        MC --> MM
        MM -->|yes| MERGE["merge composer\n擬似KBとしてA/B回答を統合"]:::llm
        MM -->|no| MF2
    end

    MERGE --> AOUTN
    MF --> MQG["MQ response gate\n(citation/decision contract)"]:::permanent
    MF2 --> MQG
    MQG --> AOUTN
    AOUTN --> COMMIT{"speculative commit\n(通常経路の暫定結果のみ)"}:::permanent
    EOUTN --> COMMIT
    COMMIT -->|no| FINAL["final response"]:::permanent
    COMMIT -->|yes:通常結果を棄却| PT
    AOUTP --> FINAL
    EOUTP --> FINAL
    PDENY --> FINAL

    classDef llm stroke:#111,stroke-width:4px,fill:#fff,color:#111;
    classDef temporary stroke:#d66,stroke-width:1px,fill:#fdeaea,color:#111;
    classDef permanent stroke:#c9a600,stroke-width:2px,fill:#fff6bf,color:#111;
    classDef module stroke:#1d5aa6,stroke-width:2px,fill:#eaf3ff,color:#111;
```

## Handoff Summary

- `natural-language probe`
  - `primary_goal / user_preference / required_info` を作る
- `retrieval rewrite handoff`
  - `query_core / required_checkpoints / answer_irrelevant_context / source_scope` を作る
- `answer generation`
  - `primary_goal / user_preference / required_info` を guest-facing 生成に渡す

## Notes

- V1 の旧フロースナップショットから、handoff を明示した版。
- 依然として permission-sensitive 系や contract 系は併存するが、retrieval に何を渡すかがより明示的になっている。
