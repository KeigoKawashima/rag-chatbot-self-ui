# RAG Flow V2.3 — Mainline Full Transplant Flow

最終更新: 2026-03-17  
由来: V2.2 の mainline guard-lane 版から、isolated chain の本体を `/chat` 本線へ移植した版

この文書は、UI から到達する本線が **isolated 検証線そのもの** を通る状態を説明する。
V2.2 との違いは、旧 mainline の `permission-sensitive / contract / adjudication` を実行せず、
`isolatedMainlineFlow` を `answerQuery()` の入口で使うことにある。

## 目的

この版の目的は 4 つである。

1. 検証で品質確認した isolated chain と、本線 `/chat` の挙動差をなくす
2. 既存本線の旧レイヤー由来の感傷や分岐差分を排除する
3. 観測可能性を保ったまま、`mini回答 + 4o guard` を本線運用へ載せる
4. UI から見える挙動を、検証時のフローと一致させる

## Mermaid

```mermaid
flowchart TD
    A["ユーザー入力"] --> B["英訳プローブ / query completeness"]
    A --> C["自然言語プローブ<br/>gpt-4.1-mini"]
    B --> D["retrieval用正規化"]
    C --> E["probe JSON"]
    D --> F["normalized query"]
    E --> G["retrieval intent 導出"]
    F --> G
    G --> H["TopK retrieval"]
    H --> I["evidence chunks"]
    E --> J["generation handoff 導出"]
    I --> K["回答生成<br/>gpt-4.1-mini"]
    J --> K
    K --> L["guard-lane 機械検知<br/>明示 / 明記 / 記載 / 手元の情報"]
    L -->|違反なし| M["answerFormatting"]
    L -->|違反あり| N["guard-lane rewrite<br/>gpt-4o"]
    N --> M
    M --> O["/chat response"]
    O --> P["UI"]
```

## システムのポイント

### 1. isolated chain を本線にそのまま載せる

V2.2 までは、本線は旧 mainline のままで、guard-lane だけ後段に追加していた。
この状態では、検証時に見ていた isolated chain と挙動が一致しない。

V2.3 では、`answerQuery()` の入口で:

- retrieval 用正規化
- 自然言語プローブ
- retrieval intent 導出
- retrieval
- freeform answer generation
- guard-lane

を行い、旧 mainline 本体は実行しない。

### 2. モデル責務の固定

この版のモデル構成は次の通り。

- 自然言語プローブ: `gpt-4.1-mini`
- 回答生成: `gpt-4.1-mini`
- guard-lane rewrite: `gpt-4o`

背景:

- `4o` は内部語除去や guest-facing rewrite に強い
- ただし回答生成まで `4o` にすると TPM 制限とレイテンシが重い
- `mini回答 + 4o guard` は主要ケースで精度を維持しつつ、全体時間を大きく削れた

### 3. 旧本線レイヤーは残すが使わない

互換性と差分管理のため、旧 mainline のコードは物理的には残す。
ただし V2.3 では入口で isolated flow に切り替えるため、以下は実行されない。

- `permissionSensitive`
- `permissionRisk`
- `claim_contract`
- `condition_contract`
- `resolution_contract`
- 既存 adjudication

## JSON スキーマ構成

この版では JSON を 3 層に分ける。

### 1. 自然言語プローブ JSON

思考補助と handoff の基底。

```json
{
  "primary_goal": "<Japanese sentence>",
  "is_yes_no_question": true,
  "reason_or_condition_is_personal_context": false,
  "answer_changes_if_reasons_or_conditions_removed": false,
  "governing_source_type": "facility_rule|external_fact|general_norm|mixed",
  "user_preference": {
    "text": "<Japanese sentence or empty>",
    "failed_then_what": "<Japanese sentence or empty>",
    "needs_alternative_from_kb": false
  },
  "required_info": [
    { "label": "<Japanese sentence>" }
  ]
}
```

用途:

- retrieval intent の導出
- generation handoff の組み立て

### 1.1. 複数質問の分割方針

複数質問対応の目的は、**複数質問をすべて機械的に分割することではなく、retrieval 混線を防ぐこと**にある。

したがって、本線は

- 「質問が複数含まれるなら必ず分割する」

という直接ルールでは動かさない。

代わりに、設計意図として次を置く。

- 互いに独立した根拠束を必要とする複数質問は、分割して retrieval した方が自然である
- 同一論点の派生確認や、同じ KB chunk / 同じ根拠束で自然に答えられる補助論点は、結果として分割不要になることが多い

例:

- 分割価値が高い:
  - `アーリーチェックインはできますか？周辺にスーパーはありますか？`
  - `人数追加はできますか？身分証の提出は必要ですか？`
- 分割不要になりやすい:
  - `雨の日でもBBQはできますか？屋根ある？`

実装上は、この意図を

1. 自然言語プローブの `sub_questions`
2. retrieval 上の分離必要性
3. 最終的な answer composition

で表現する。

つまり、**「分割するかどうか」自体を hard rule で直接制御するのではなく、retrieval を分ける必要性という判断原理で扱う**。

### 2. retrieval intent

retrieval のための最小意味表現。

```json
{
  "query_core": "<Japanese phrase>",
  "answer_determining_conditions": [],
  "answer_irrelevant_context": [],
  "required_checkpoints": [],
  "source_scope": "facility_rule|external_fact|general_norm|mixed",
  "rewrite_query": "<search query>"
}
```

用途:

- TopK に当てたい内容を検索クエリに落とす
- irrelevant context を retrieval へ混ぜない

### 3. generation handoff

回答生成に渡す、質問スコープと推論禁止条件。

```json
{
  "question_scope": "<Japanese sentence>",
  "supported_points": [],
  "unsupported_requested_points": [],
  "irrelevant_context": [],
  "inference_bans": []
}
```

用途:

- 回答生成に「どこまでは言えるか」を明示する
- unsupported な detail から過剰推論しないよう拘束する

## guard-lane の役割

guard-lane は自己検証ではない。
責務は 2 つだけである。

1. 機械検知
2. 必要時の `4o` リライト

機械検知対象:

- `記載`
- `明記`
- `明示`
- `手元の情報`
- `手元では`
- `手元にある情報`

### なぜ内部語を禁止するか

内部語禁止は tone の好みではなく、product risk 制御である。

- 内部資料の存在を示唆する
- ユーザーに `その資料を見せてください` と言わせやすい
- チャット側には KB を開示する権限がない
- 対応不能なクレーム経路を作る

したがって、ゲストには

- `何が言えるか`
- `この場では確認できません`

だけを伝える。

## 実装上の意思決定

### 1. `answerer.js` には接続だけを置く

AGENTS 原則どおり、ロジック本体は新サブモジュールに置く。

- 新規主モジュール:
  - [isolatedMainlineFlow.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/answerer/isolatedMainlineFlow.js)
- `answerer.js` は orchestration のみ

### 2. 観測可能性は debug_retrieval に残す

この版では `debug_retrieval` に少なくとも次を残す。

- `normalized_query`
- `pre_rewrite_machine`
- `query_completeness`
- `rewrite_scope`
- `followup_rewrite`
- `clarify_followup`
- `retrieval_intent`
- `isolated_probe`
- `hits`
- `flow_version`

さらに `phase_timing_ms` には:

- `retrieval_normalization_ms`
- `natural_language_probe_ms`
- `retrieval_ms`
- `answer_generation_ms`
- `guard_lane`
- `total_mainline_ms`

を持たせる。

## V2.2 からの更新点

- mainline 入口を isolated flow へ切替
- 旧 `permission-sensitive / contract / adjudication` を実行しない
- 挙動差分をなくし、検証結果と UI 本番の差を解消

## 現時点の残件

V2.3 でも残る論点はある。

- `Q23` のような unsupported recommendation 系
- KB / retrieval 側の粒度問題
- 一部 unknown 回答の soft contact 過剰付与

これらは isolated chain と本線で共通の残件であり、旧 mainline との差分ではない。
