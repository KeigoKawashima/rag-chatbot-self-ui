# RAG Legacy Flow Snapshot V1

最終更新: 2026-03-07  
由来: 旧 `rag_current_flow.md` スナップショット

この文書は、V1 時点の RAG 回答フローを保管するためのスナップショットです。
単問系 / 複数質問系 / permission-sensitive 系の分岐位置を、当時の命名のまま残します。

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
        IL --> CB["contract builder\n(condition/coverage/resolution)"]:::permanent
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

## Notes

- `condition/coverage/resolution` 契約が中心だった段階の記録。
- `natural-language probe` と `retrieval rewrite handoff` はまだ導入していない。
- 旧フローを参照用に固定した V1 スナップショット。
