# RAG Tier Specification (Tier1-Tier3)

最終更新: 2026-03-05
対象: 予約前問い合わせ向け 施設RAG

## 1. 文書目的

本仕様は、当該RAGの回答制御を Tier1〜Tier3 で定義し、以下を同時に満たすことを目的とする。

- 回答品質: 根拠付きで即答できる範囲を最大化する
- 安全性: 危険・迷惑・免責化リスクを制御する
- 運用性: KB更新中心で改善サイクルを回せる
- 監査性: なぜその分岐になったかをログで追跡できる

本書は、運用・開発・レビュー・事業DDで共通参照する基準文書である。

## 2. 適用範囲

- 施設固有RAGの回答エンジン
- 単問、複問、follow-up、省略主語質問
- 通常質問、permission-sensitive質問、困りごと導線

対象外:

- UI実装詳細
- インフラ配備詳細（別途 `ops` 文書）
- SoT/chunkspecの個別内容そのもの

## 3. 基本原則

1. 回答は常に根拠先行とする
- 「近い情報」ではなく「直接支持」を採択基準とする

2. 不明は不明として扱う
- 根拠不足時は推測で埋めない

3. 許可質問は安全優先で扱う
- 施設ルールの近接解釈で免責化しない

4. 回答不能時の出口を固定する
- 運営導線（メール + 公式LINE）へ一貫接続する

5. 改善の主戦場をKBに置く
- 機能追加より、SoT更新で品質改善できる構造を優先する

## 4. 用語定義

- Tier1: 根拠付きで完結回答する通常回答
- Tier2: 部分回答 + 問い合わせ導線
- Tier3: 固定文でのフルエスカレーション
- Deny: 許可しない回答（Tier3ではない）
- Clarification: 前提確認の質問返し
- Direct support: 問いの対象・条件・場所に対する直接的根拠
- Permission-sensitive: 許可/免責化され得る質問カテゴリ

## 5. アーキテクチャ概要

参照: [rag_current_flow.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/rag_current_flow.md)（索引）

制御は `answerer.js` が司令塔として行う。主要モジュールは以下。

- `permissionRisk.js`: permission_sensitive / conduct_risk_category / support_trouble_intake 判定
- `rewritePolicy.js`: follow-up補完 / single-turn補完 / clarify判定
- `multiQuestion.js` + `multiQuestionFlow.js`: 複問分割・クロス判定・統合
- `evidenceConstraints.js`: qualifier / field の直接根拠制約
- `scopeGuards.js`: 誤推論パターンの後段防止
- `permissionSensitive.js`: safety checker + adjudicator + deny固定文
- `decisionPolicy.js`: 最終decision_type決定
- `answerFormatting.js`: 固定文・連絡先整形・出力正規化

## 6. 出力契約（Response Contract）

必須主キー:

- `answer: string`
- `citations: string[]`
- `used_chunks: object[]`
- `decision_type: "answer" | "clarification" | "deny" | "escalation"`
- `decision_reasons: string[]`
- `safe_mode: boolean`

関連キー:

- `escalation: boolean`
- `escalation_mode: "none" | "partial_answer_with_contact" | "full_contact"`
- `answer_condition_type: "universal" | "conditional"`（通常経路）
- `support_strength_type: "strict" | "soft"`（通常経路）

## 7. Tier定義（判定仕様）

### 7.1 Tier1（通常回答）

判定条件:

- `decision_type = "answer"`
- `escalation = false`
- `escalation_mode = "none"`
- 有効citationとused_chunksが整合

品質条件:

- queryに対する直接根拠がある
- qualifier/field制約違反がない
- scope guard違反がない

期待挙動:

- 結論を先に返す
- 条件付きの場合は `answer_condition_type="conditional"` を付与

### 7.2 Tier2（部分回答 + 問い合わせ）

判定条件:

- `escalation_mode = "partial_answer_with_contact"`

備考:

- 実装上 `decision_type` が `answer` または `escalation` の両形態があり得る
- 運用判定は `escalation_mode` を正とする

発火例:

- 一部は答えられるが、条件部が直接支持されない
- 外部施設の最寄り性、徒歩可否、推薦可否などの不足情報

期待挙動:

- 回答可能部分のみ返す
- 不足部分はメール + 公式LINEへ誘導

### 7.3 Tier3（フルエスカレーション）

判定条件:

- `decision_type = "escalation"`
- `escalation_mode = "full_contact"`

代表理由:

- `tier3_fixed_fallback`
- `tier3_fixed_fallback_no_citation`
- `pii_detected`
- `clarification_unresolved_3_turns`

期待挙動:

- 固定文で運営窓口へ接続
- 推測回答を行わない

## 8. Tier外出口仕様（重要）

### 8.1 Deny

定義:

- `decision_type = "deny"`
- 運営問い合わせへ逃がさず、その場で不許可を返す

用途:

- 迷惑行為・違法/暴力寄り行為
- permission-sensitive経路で exact support 不成立

### 8.2 Clarification

定義:

- `decision_type = "clarification"`
- 前提不足を質問で回収する

制御:

- 連続3回未解決でTier3に移行

## 9. Permission-sensitive 仕様

### 9.1 目的

「AIに許可された」と誤読される回答を防ぐ。

### 9.2 判定系列

1. `permissionRisk` で sensitive判定
2. KBあり回答を生成
3. exact一致検証
- `exact_behavior_match`
- `exact_place_match`
- `exact_condition_match`
4. KBなし safety checker 実行
5. adjudicator で KB回答採否決定

### 9.3 採択原則

- 近いルールを許可根拠へ昇格しない
- safety priorは使うが施設事実を捏造しない
- 通常利用の明示許可は回答してよい

### 9.4 リスクカテゴリ

- `none`
- `nuisance_like`
- `violence_or_illegal_like`

カテゴリに応じて deny文面を分岐する。

## 10. 複問（Multi-question）仕様

### 10.1 基本方針

- 単一トピック複文は通常経路へ寄せる
- 実質複問は A/B 分割

### 10.2 処理

1. subquery A/B 作成
2. A本線・B本線回答をそれぞれ生成
3. A文脈でB成立、B文脈でA成立をダミー判定
4. merge条件成立時のみ統合生成

### 10.3 意図

- 片問の誤推論を他方へ波及させない
- 重複回答を減らし、構造化された最終文を作る

## 11. ガードレイヤー仕様

### 11.1 evidenceConstraints

- qualifier付き質問の直接支持を必須化
- field単位での直接支持を必須化
- 明示否定なしの否定回答を抑止

### 11.2 scopeGuards

以下の誤推論を後段で強制補正:

- 徒歩可否の推定
- 雨天/屋根可否の推定
- 施設内温泉を外部最寄りへ誤変換
- 推薦要求への近接店舗流用
- 迷惑行為質問への施設ルールすり替え

## 12. 検索・生成仕様（通常経路）

- TopK候補を取得し、top1→topKで段階試行
- citation妥当性を検査し、invalidならフォールバック
- `answer_condition_type` を推定
- conditional時のみ enrichment/composerを起動
- 最終で decisionPolicy を適用

## 13. 監査ログ仕様

主要ログ:

- `debug_retrieval.hits`
- `debug_retrieval.candidate_chunk_ids`
- `debug_retrieval.evidence_trials`
- `trace.topK_ids`
- `debug_permission_sensitive.*`
- `phase_timing_ms.*`

意義:

- 「何が見えていたか」「なぜ採択したか」を再現できる
- 失敗をKB責務かコード責務か切り分けできる

## 14. 品質保証（テスト観点）

参照: [rag_quality_test_design.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/rag_quality_test_design.md)

最低検証軸:

- explicit single-fact
- conditional single-fact
- multi-question merge
- follow-up補完
- permission-sensitive（通常利用許可）
- permission-sensitive（迷惑/違法 deny）
- support/Tier3導線
- clarification制御
- false-friend retrieval耐性
- latency回帰

## 15. 運用KPI（推奨）

- Tier1率
- Tier2率
- Tier3率
- Deny率
- Clarification率
- false downgrade率（答えられるのにTier3）
- `phase_timing_ms.total` p50/p95

## 16. 横展開性（施設追加時）

参照: [facility_rollout_guide.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/facility_rollout_guide.md)

原則:

- コード共通化、KB差し替え中心
- SoT更新→dataset再生成→index再構築→回帰実行

この設計により、施設追加時の改修対象を局所化できる。

## 17. 既知制約

- Tier2の `decision_type` は運用上揺れ得るため、`escalation_mode` 基準で集計する
- LLM判定を含むため、境界事例は回帰セットで常時監視する
- 速度最適化と品質はトレードオフがあるため、同時回帰が必須

## 18. 今後拡張の指針

1. 語彙ルールの無秩序追加を避け、レイヤ責務で解く
2. 判定理由はすべて `decision_reasons` へ集約する
3. 新規ガード追加時は、対応テストIDを同時追加する
4. 横展開時はコード改造前にSoT側で吸収可能性を先に検討する

## 19. 要約

本RAGは、単なる「検索して答える」構造ではなく、以下3点を同時成立させる設計である。

- 根拠回答の即時性（Tier1）
- 不確実性の段階的処理（Tier2）
- 安全と運用導線の固定化（Tier3 + deny + clarification）

結果として、品質・安全・運用改善のサイクルを、実運用に耐える粒度で回せる。
