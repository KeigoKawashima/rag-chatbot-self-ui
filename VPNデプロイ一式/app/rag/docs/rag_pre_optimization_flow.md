# RAG Pre-Optimization Flow

最終更新: 2026-03-04

この文書は、速度最適化を入れる前のフローを「設計思想の原石」として残すためのものです。
現行実装の入口制御や early-stop を理解する前提として、まず何を守ろうとしていたのかを固定します。

## Flow

```mermaid
flowchart TD
    Q["ユーザークエリ"] --> ORCH["answerer.js\norchestrator"]:::module
    ORCH --> MQ{"複数質問か"}

    MQ -->|はい| MQM
    MQ -->|いいえ| PRM

    subgraph PRG["Pre-Retrieval Policy"]
        PRM["permissionRisk.js\npermission_sensitive + conduct_risk_category"]:::module --> RWM["rewritePolicy.js\nrewrite scope"]:::module
        RWM --> RS{"rewrite mode"}
        RS -->|follow-up| FR["follow-up rewrite"]:::llm
        RS -->|single-turn| SR["single-turn rewrite"]:::llm
        RS -->|clarify| CLP["clarificationPolicy.js\nclarify response"]:::module
        RS -->|none| RT["retrieval"]:::permanent
        FR --> RT
        SR --> RT
        CLP --> COUT["clarification"]:::temporary
    end

    RT --> EV["candidate evidence chunks"]:::permanent
    EV --> PATH{"permission-sensitiveか"}

    subgraph NRM["Normal Single-Query Path"]
        PATH -->|no| NT["normal answer trials\n(top1 -> topK)"]:::permanent
        NT --> AG["answer generation"]:::llm
        AG --> EVC["evidenceConstraints.js\nqualifier / field validation"]:::module
        EVC --> SG["scopeGuards.js\nscope / substitution guards"]:::module
        SG --> ACT["answer_condition_type inference"]:::llm
        ACT --> CND{"conditionalか"}
        CND -->|no| AF["answerFormatting.js\nsanitize / citation shaping"]:::module
        CND -->|yes| CE["conditional enrichment"]:::llm
        CE --> CAF["conditional composer"]:::llm
        CAF --> AF
        AF --> SD{"groundedか"}
        SD -->|yes| AOUT["answer"]:::permanent
        SD -->|no| EOUT["escalation / tier3"]:::temporary
    end

    subgraph PSM["Permission-Sensitive Path"]
        PATH -->|yes| PT["permission-sensitive answer trials\n(top1 -> topK)"]:::permanent
        PT --> PAG["KBあり answer generation"]:::llm
        PAG --> PEX["permissionSensitive.js\nexact support check\n(behavior / place / condition)"]:::module
        PEX -->|full match| PSAFE["KBなし safety checker"]:::llm
        PSAFE --> PADJ["permission adjudicator"]:::llm
        PADJ --> PDEC{"採用方針"}
        PEX -->|mismatch| PDENY["deny"]:::permanent
        PDEC -->|KB answer採用| AOUT
        PDEC -->|deny| PDENY
        PDEC -->|contact required| EOUT
    end

    subgraph MQF["Multi-Question Path"]
        MQM["multiQuestion.js +\nmultiQuestionFlow.js"]:::module --> ST{"single-topic compoundか"}
        ST -->|はい| PRM
        ST -->|いいえ| SPLIT["A,Bへ分割 + 主語補完"]:::permanent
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
        MG -->|no| MF["従来multi-answer\n(箇条書き or retry)"]:::temporary
        MC --> MM
        MM -->|yes| MERGE["merge composer\n擬似KBとしてA/B回答を統合"]:::llm
        MM -->|no| MF
    end

    MERGE --> AOUT
    MF --> AOUT

    classDef llm stroke:#111,stroke-width:4px,fill:#fff,color:#111;
    classDef temporary stroke:#d66,stroke-width:1px,fill:#fdeaea,color:#111;
    classDef permanent stroke:#c9a600,stroke-width:2px,fill:#fff6bf,color:#111;
    classDef module stroke:#1d5aa6,stroke-width:2px,fill:#eaf3ff,color:#111;
```

## Intent

- 単問でも conditional を丁寧に扱う
- permission-sensitive は `deny / contact` を別経路で扱う
- 複数質問は A/B 本線とダミー cross-check を最後まで回してから merge 可否を決める
- 速度より、責務の明確さと answer 品質を先に優先する

## Difference From Later Versions

- 現行フローは `rewrite scope` を heuristic-first に寄せています
- 現行フローは `permission-sensitive` に early-stop を入れています
- 現行フローは `multi-question` の expensive path を入口で絞っています
- 現行フローは `answer_condition_type` の一部を heuristic short-circuit しています

この文書は、最適化前に守ろうとしていた品質思想を参照するために残します。
