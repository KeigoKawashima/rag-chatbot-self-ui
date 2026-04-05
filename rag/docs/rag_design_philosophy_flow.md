# RAG Design Philosophy Flow

最終更新: 2026-03-12

## 目的

この文書は「なぜこの構造なのか」を示す設計思想層のドキュメントです。
実装の詳細（モジュール名・分岐条件）は [rag_current_flow.md](./rag_current_flow.md) の索引から各版文書に委ねます。
設計思想は施設非依存であり、原則として変更頻度は低い安定文書です。

---

## 設計の核心

```
「論理・骨格 = RAGシステム（このコード）/ 回答の血肉 = KB（JSONL）」
```

chunkspec → JSONL の差し替えだけで新施設に対応できることが絶対要件。
コードに施設固有情報を書かない。

---

## 設計思想フロー

```mermaid
flowchart TD
    Q["ユーザークエリ"] --> STRUCT

    subgraph RAG["RAGシステム — 論理・骨格（施設非依存）"]

        STRUCT["構造化分析<br>─────────────<br>・クエリ完全性判定<br>・意図分類<br>・エンティティ解決<br>・rewrite / clarify 判断"]

        STRUCT --> RETRIEVE["KB検索<br>（candidate chunks 取得）"]

        STRUCT --> CONTRACT["契約JSON構築<br>─────────────<br>回答が満たすべき条件を<br>事前に定義して注入する<br>（claim / condition / resolution）"]

        RETRIEVE --> CONTRACT

        CONTRACT --> GEN["LLM 回答生成<br>（契約 + 証拠 + 意図を同時注入）"]

        GEN --> VALIDATE["整合性検証<br>─────────────<br>KB証拠に根ざしているか確認<br>（evidence-grounded gate）"]

        VALIDATE -->|証拠あり| ANSWER["answer"]
        VALIDATE -->|証拠なし| FALLBACK["escalation / deny / clarification"]

    end

    subgraph KB["KB — 回答の血肉（施設ごとに差し替え）"]
        DATA["chunkspecで定義した施設固有知識<br>（JSONL形式）"]
    end

    DATA --> RETRIEVE
```

---

## 3つの経路は同じパターンの変形

| 経路 | 構造化分析の重点 | 検索・契約の違い | 検証の違い |
|---|---|---|---|
| 通常単問 | 完全性・意図・entity | conditionContract / claimContract | Semantic Consistency Layer |
| Permission-Sensitive | 危険行為分類・exact match | 許可証拠に特化 | behavior/place/condition 整合 |
| 複数質問 | subquery 分割・cross-check | A/B 独立検索 → merge | merge 可否の grounded gate |

**すべての経路で「最終判定は証拠経由」が共通原則。**

---

## 設計原則

### 1. KB / RAGシステム分離
- KB = 施設固有知識（chunkspec → JSONL）：差し替えで横展開できる
- RAGシステム = 論理・骨格：施設名・アメニティ名・条件シナリオをコードに書かない
- 施設固有設定が必要な場合は `FacilityConfig` オブジェクトとして外から注入する

### 2. ショートカット非干渉原則
- ヒューリスティック・機械処理（regex / heuristic）は「経路候補の提示」まで
- `answer / escalation / deny` の最終確定は必ず「証拠 + 整合性検証（grounded gate）」を通す
- ショートカットが不確実な場合（主語欠落・履歴不足）は補完を強行せず clarify にフォールバック

### 3. 契約先行原則
- 回答生成前に「回答が満たすべき条件」を契約JSONで定義しLLMに注入する
- 後段補正（guard / retry）への依存を下げ、一発合格率を上げることが目的

### 4. 観測可能性原則
- 全フェーズにログ（`phase_timing_ms` / `debug_retrieval` / `failure_breakdown`）
- ブラックボックス化禁止：ログを追えば責務分離と原因追及ができる状態を維持する
- 新しいロジックを追加する際は `debug` フィールドへの記録を怠らない

---

## KB更新フロー（運用ループ）

```mermaid
flowchart LR
    ALERT["KB責務アラート<br>（Slack通知）"] --> IDENTIFY["KB gap 特定<br>（incident_taxonomy）"]
    IDENTIFY --> CHUNKSPEC["chunkspec 更新"]
    CHUNKSPEC --> JSONL["JSONL 再生成"]
    JSONL --> DEPLOY["デプロイ"]
    DEPLOY --> MONITOR["ログ監視<br>（observability）"]
    MONITOR --> ALERT
```

コード変更なしに品質が向上するループが設計の最終ゴール。
