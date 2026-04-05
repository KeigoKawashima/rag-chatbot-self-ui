# RAG Current Flow

最終更新: 2026-03-08

この文書は、現時点の RAG 回答フローを保管するためのドキュメントです。
現行の責務分離と、単問系 / 複数質問系 / permission-sensitive 系の分岐位置を把握することを目的にします。
速度最適化前の原型フローは [rag_pre_optimization_flow.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/rag_pre_optimization_flow.md) に保存しています。

## Flow

```mermaid
flowchart TD
    Q["ユーザークエリ"] --> ORCH["answerer.js\norchestrator"]:::module
    ORCH --> MQ{"複数質問か"}

    MQ -->|はい| MQM
    MQ -->|いいえ| PRM

    subgraph PRG["Pre-Retrieval Policy"]
        ORCH --> PREM["pre_rewrite_machine\n(subject anchor / unit / ellipsis)"]:::permanent
        PREM --> QCOMP["query_completeness\n(missing slots / needs_context_fill)"]:::llm
        QCOMP --> IL["intentLayer.js\n(outside/bringing/condition/substitution)"]:::module
        IL --> ICR["item_category resolution\n(fuel/tools/heat_source/food)"]:::module
        ICR --> CB["contract builder\n(condition/claim/resolution/equipment_mode)"]:::permanent
        ORCH --> PSPEC["permission判定を並列起動\n(permissionRiskPromise)"]:::permanent
        QCOMP --> RWM["rewritePolicy.js\nrewrite scope\n(heuristic-first)"]:::module
        PRM["permissionRisk.js\npolicy-rule matcher(禁止事項)\n+ permission_sensitive + conduct_risk_category + support_trouble_intake\n(+ contextual time-followup override)"]:::module
        RWM --> RS{"rewrite mode"}
        RS -->|follow-up| FR["follow-up rewrite"]:::llm
        RS -->|single-turn| SR["single-turn rewrite"]:::llm
        RS -->|clarify| CLP["clarificationPolicy.js\nclarify response"]:::module
        RS -->|none| RT["retrieval"]:::permanent
        FR --> RT
        SR --> RT
        CLP --> COUT["clarification"]:::temporary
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

## Meaning

- `permission-risk classifier`
  - 許可・免責・危険行為化しやすい質問かを判定します。
  - ここで `permission_sensitive` と `conduct_risk_category`、`support_trouble_intake` を立てます。
  - 先に禁止事項ベースの機械判定（policy-rule matcher）を実行し、該当する conduct 行為は `permission_sensitive=true` を強制します。
  - 禁止事項に直接該当しない通常利用可否は `permission_sensitive=false` を優先します。
  - 直前文脈つきの短い時間追撃（例: `何時まで？`）は、危険シグナル不在なら `permission_sensitive=false` を優先します。
- `speculative reroute`
  - 通常経路を先に進めつつ、permission 判定を並行実行します。
  - 判定が `permission_sensitive=true` なら通常結果を棄却して permission-sensitive 経路に切り替えます。
  - reroute 対象は通常経路の暫定結果のみで、permission-sensitive 経路の出力は再rerouteしません。
- `answerer.js`
  - 司令塔です。
  - 入力を受けて、`multi-question / 通常単問 / permission-sensitive` のどこへ流すかを決めます。
- `rewrite scope`
  - follow-up rewrite / single-turn rewrite / clarify のどれに入るかを決めます。
  - 現在は heuristic-first で、明らかな `none / follow-up / single-turn` は LLM を回しません。
  - `permission_sensitive` と独立して常に評価されます（短追撃の主語復元を維持）。
- `rewritePolicy.js`
  - rewrite の可否、種類、補完方針を受け持ちます。
- `query_completeness`
  - クエリ単体の完全性を JSON で判定します（missing slots / context 補完要否）。
  - heuristic を先に使い、必要時のみ LLM を使います。
  - 英訳は「回答生成」目的ではなく、「文が単体で閉じるか」を測る補助信号です。
  - つまり、英訳で文型成立に失敗すること自体を `missing_slots` 推定の材料として扱います。
  - 経路選択の補助信号であり、単独で最終判定を確定しません。
  - 履歴なしの不完全文は rewrite を抑制し、clarify 側へ倒しやすくします。
- `intentLayer.js`
  - `outside_facility / bringing_or_exist / direct_destination_request / condition_check_query / substitution_eligible` を機械判定します。
  - 判定結果は最終決定ではなく、prompt hints と contract 構築に使います。
- `item_category resolution`
  - `entity/focus` を `fuel / tools / heat_source / food` へ分類します。
  - 目的は、持込質問の語彙差をカテゴリ判定で吸収することです。
- `contract builder`
  - retrieval 後に `condition_contract / claim_contract / resolution_contract / equipment_mode_contract` を構築し、初回 answer generation へ注入します。
  - 目的は後段補正の依存を下げ、一発合格率を上げることです。
  - `equipment_mode_contract` は `item_category` と接続して、`fuel_need / user_fuel_allowed / bring_policy` を定義します。
- `clarificationPolicy.js`
  - clarify が必要なときの分岐と返答整形を受け持ちます。
- `answer trials`
  - top1 から topK まで evidence を段階的に増やしながら answer generation を試します。
- `Fast Track`
  - 単純な単問（設備有無・連絡先・基本仕様など）は重い条件分岐を一部スキップし、最小整形で返します。
  - 速度最適化目的であり、permission-sensitive や条件依存質問には適用しません。
- `answer_condition_type`
  - 通常単問 answer が `universal / conditional` のどちらかを持ちます。
  - `conditional` の時だけ後段の enrichment と composer が発火します。
- `conditional enrichment`
  - `condition_breakdown` を抽出し、条件差分を圧縮するための補助段です。
- `evidenceConstraints.js`
  - qualifier / field / negative constraint の足切りを受け持ちます。
- `Semantic Consistency Layer`
  - answer generation 後の整合判定レイヤーです。
  - `evidenceConstraints / scopeGuards / focus-term validation / contract validation` をまとめて扱います。
- `scope / constraint guards`
  - LLM 後段で、walkability / rain-roof / nearest external / qualifier mismatch などをコード側で補正します。
  - 持込質問では `equipment constraint -> safety constraint -> facility rule -> allow/restrict` の順序で補正します。
- `scopeGuards.js`
  - answer generation 後の主語すり替え禁止や、雨天/屋根、徒歩、外部温浴施設などの guard を受け持ちます。
- `answerFormatting.js`
  - citation 整形、sanitize、fixed answer、used_chunks 生成を受け持ちます。
- `exact support check`
  - permission-sensitive の `KBあり` 回答について、`behavior / place / condition` が直接一致しているかを見ます。
  - 不一致でも `conduct_risk_category=none` の場合は即 `deny` に落とさず、PSM 内の証拠試行と採用裁定を継続します。
  - `mismatch` で通常単問経路（NT）へ戻す設計ではありません。
  - 現在は nuisance / violence 系で early-stop が入り、1回目の trial で不一致なら後続 trial を打ち切る場合があります。
  - validation 入力は `user_query_raw + selected_evidence_chunk` を優先し、retrieval 用 rewrite 文字列に引きずられないようにします。
- `conduct_risk_category`
  - 現在は `none / nuisance_like / violence_or_illegal_like` の最小分類です。
- `deny`
  - Tier3 とは別の出口です。
  - 問い合わせが必要なのではなく、その場で許可回答にしないと決めるケースを受け持ちます。
- `multi-question path`
  - 2問を `A/B` に分け、本線とダミー cross-check を経由して merge 可否を決めます。
  - 現在は expensive path の入口を絞っており、省略主語補完などが不要な並列2問は lightweight fallback に流します。
  - split 時は「疑問文のみ」を subquery 化し、説明文は同一クエリ内アンカー抽出にのみ使います。
- `multiQuestion.js`
  - split 後の省略主語補完を受け持ちます。
- `multiQuestionFlow.js`
  - split / cross-check / merge の主処理を受け持ちます。
- `merge composer`
  - A/B 本線の確定済み回答だけを擬似KBとして受け取り、最終文面だけを整えます。

## Debug View

- 単問系では `debug_retrieval` に以下が入ります。
  - `hits`
  - `candidate_chunk_ids`
  - `evidence_trials`
  - `trace.topK_ids`
  - `query_completeness`（`is_complete / missing_slots / needs_context_fill / english_probe`）
- permission-sensitive 単問系では `debug_retrieval.evidence_trials` と `debug_permission_sensitive` に以下が入ります。
  - `exact_behavior_match`
  - `exact_place_match`
  - `exact_condition_match`
  - `conduct_risk_category`
  - `adjudicator_use_kb_answer`
  - `adjudicator_reason`
- 複数質問 merge 経路では `multi_question_debug` に以下が入ります。
  - `subqueries`
  - `sub_results[].topK_ids`
  - `sub_results[].evidence_trials`
  - `sub_results[].decision_type`
  - `sub_results[].decision_reasons`
  - `aggregated.decision_type`
  - `aggregated.decision_reasons`
- 計測時は `phase_timing_ms` が出ます。
  - `permission_risk`
  - `query_completeness`
  - `rewrite_scope`
  - `answer_generation`
  - `answer_condition_type`
  - `conditional_enrichment`
  - `permission_sensitive_safety`
  - `multi_question_total`
  - `total`

## JSON Dataflow (いつ・何を・どこへ渡すか)

- `P1 pre_rewrite_machine` で観測JSONを作成
  - 例: `subject_anchor`, `unit_token`, `ellipsis`, `warnings`
  - 用途: 補完候補の提示（最終判定には使わない）
- `P2 query_completeness` で完全性JSONを作成
  - 例: `is_complete`, `needs_context_fill`, `missing_slots`, `english_probe`
  - 用途: rewrite/clarify 分岐の補助
- `P3 intentLayer` で意図JSONを作成
  - 例: `outside_facility`, `bringing_or_exist`, `direct_destination_request`, `condition_check_query`, `substitution_eligible`
  - 用途: prompt hint と contract 構築の制御
- `P3.5 item_category resolution` でカテゴリJSONを作成
  - 例: `category=fuel`, `entity_label=炭`
  - 用途: `equipment_mode_contract` のカテゴリ接続
- `P4 retrieval 後` に contract JSON を構築
  - `condition_contract`
  - `claim_contract`
  - `resolution_contract`
  - `equipment_mode_contract`
- `P5 answer generation` に `prompt_input_contract` として注入
  - `required_focus_terms`
  - `condition_contract_json`
  - `claim_contract_json`
  - `resolution_contract_json`
  - `equipment_mode_contract_json`
  - `item_category_resolution_json`
  - `intent_prompt_hints`
  - 正式入力は answerer 内の `promptInputContractLatest` として保持
- `P6 answer parse` で LLM出力JSONを受領
  - 例: `alternative_resolution`（`recognized / included / missing / omitted_intentionally`）
  - 用途: 代替案追記の要否を機械判定（重複追記を防止）
- `P7 debug 出力` に保存
  - `debug_retrieval.prompt_input_contract_latest`
  - `debug_retrieval.query_completeness`
  - `debug_retrieval.intent_layer`
  - `debug_retrieval.condition_contract`
  - `debug_retrieval.resolution_contract`
  - multi-question時は `multi_question_debug.merged_condition_contract` も保持

### Contract例（最終回答LLMに渡す形）

```json
{
  "entity_target": "BBQ",
  "intent_type": "condition_check_query",
  "answer_strategy": {
    "substitution_eligible": false
  },
  "condition_contract_json": {
    "required": true,
    "basis": ["屋根", "雨天"],
    "branches": [
      { "target": "1Fウッドデッキ", "basis": "屋根なし", "accomplish": "不可" },
      { "target": "2Fバルコニー", "basis": "屋根あり", "accomplish": "可" }
    ],
    "must_cover_all_branches": true
  }
}
```

## Scope

- この図は責務境界と分岐順序を固定するためのものです。
- prompt 文言や細かい if 分岐は図に含めません。
- 今後の整理では、個別語彙ルールを増やすより、層ごとの責務を崩さないことを優先します。

## Important Points (Completeness Detection)

- 英訳補助は「正しく訳す」ことが目的ではなく、「主語・述語・目的語の欠損を露出させる」ための診断手段である。
- `query_completeness` が `needs_context_fill=true` でも、履歴アンカーが取れない場合は補完しない（誤補完回避）。
- 履歴アンカー不在、またはアンカー low-confidence の場合は clarify 誘導を優先する。
- 補完の最終採用は rewrite だけで確定せず、後段の evidence / grounded gate を通して確定する。
- 履歴なしの曖昧短文（例: `何合？`, `無料？`）は、品質優先のため clarify 許容を基本とする。

## Non-Interference Principle (Shortcut Machine Layers)

- 適用対象: LLM一般化を代替するためのショートカット（heuristic / fast-track / rule-first）。
- 統治対象外: 決定論で同値性が担保できる機械処理（例: 正規化・構文抽出・ID整形）。これらは原則の制限対象ではない。
- ショートカット処理は、原則として「経路候補の提示」までに限定する。
- ショートカット処理だけで最終回答の真偽を確定しない。
- 最終採否（answer / escalation / deny）は、必ず evidence と grounded gate（accepted citations + constraints pass）を通して確定する。
- 機械処理が不確実な場合（例: 主語欠落、履歴不足、低confidence）は、補完を強行せず clarify / 通常経路へフォールバックする。
- 新しいショートカットを追加する際は、既存の本線ロジックと同値性を満たすか、または本線へ安全にフォールバックすることを受入条件とする。

### Non-Interference by Design (Current Shortcuts)

- `pre_rewrite_machine`:
  - 観測メタ（subject_anchor / unit / ellipsis）を生成するだけで、回答本文を直接確定しない。
  - アンカー不在や低confidence時は warning を立て、後段を clarify 寄りに倒す。
- `query_completeness`:
  - `missing_slots` と `needs_context_fill` を出す判定器であり、回答生成そのものは行わない。
  - 履歴なし不完全文は rewrite を抑制し、誤補完による干渉を防ぐ。
- `rewrite_scope heuristic-first`:
  - LLM呼び出しを省略するための経路選択のみ担当。
  - `followup/single_turn/none/clarify` のモード決定後も、最終採否は evidence / grounded gate で確定。
- `permission rule-first`:
  - 禁止事項に一致する行為を早期判定するが、最終的な deny/contact/answer 採否は permission-sensitive 経路内の証拠・整合判定で確定。
  - `conduct_risk_category=none` では即denyにせず、permission-sensitive 経路内で証拠試行と裁定を継続する。
- `Fast Track`:
  - 条件分解を省略する最適化であり、citation/evidence要件自体は維持。
  - 不十分な根拠なら grounded gate で answer 不採用になる。
