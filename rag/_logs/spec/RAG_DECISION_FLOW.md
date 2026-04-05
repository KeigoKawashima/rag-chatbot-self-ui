# 変更履歴
- 2026-02-XX: 初版作成。RAG最終判断ロジック（answer/clarification/escalation）を一本道で固定。
- 2026-02-XX: retrieval前判定（escalation/clarification）と retrieval failure のフェイルセーフを追記。
- 2026-02-XX: decision_flow_smoke の embedder runtime を index meta に自動整合する方針を追記（mismatch回避）。

# RAG Decision Flow（最終判断ロジック）

## TL;DR
- 優先順位は `事故ゼロ > 業務削減 > CVR`。
- 出力は必ず `answer | clarification | escalation` のいずれか1つ。
- 断定禁止条件（数値/規約/条件など）を満たせない場合は `escalation`。
- 曖昧質問は `clarification` に逃がし、推測断定を回避する。

## 1. 目的
本仕様は、回答品質ではなく「判断の再現性」を固定するためのもの。  
LLM確信度ではなく、構造条件（if文）で判定する。

## 2. 出力契約（判断のみ）
- `decision_type`: `answer | clarification | escalation`
- `decision_reasons`: string配列
- `safe_mode`: boolean（現時点は true 固定可）
- `citations`: `chunk_id` 配列（既存キー）

## 3. 一本道フロー（文章）
1. まず `escalation` 強制条件を評価する。該当すれば即 `escalation`。
2. 次に `clarification` 条件を評価する。該当すれば `clarification`。
3. 上記どちらにも該当しなければ `answer`。

## 4. 擬似コード
```text
if explicit_escalation_word:
  return escalation

if no_retrieval_hit:
  return escalation

if retrieval_error_or_timeout:
  return escalation
  # reason: retrieval_unavailable + retrieval_error:<short_message>

if no_citation and critical_fact_query:
  return escalation

if numeric_or_policy_claim and citation_not_verified:
  return escalation

if ambiguity_detected:
  return clarification

if outside_kb_inference_request:
  return clarification or escalation
  # clarificationで絞り込み可能なら clarification
  # 根拠欠落が明白なら escalation

return answer
```

## 5. 判定テーブル（固定）
| 条件 | decision_type | decision_reasons 例 |
|---|---|---|
| 人対応要求、緊急、クレーム | escalation | `explicit_escalation_word` |
| 検索ヒットなし | escalation | `no_retrieval_hit` |
| retrieval例外/タイムアウト | escalation | `retrieval_unavailable`, `retrieval_error:<...>` |
| citationなしで確定情報を答える必要がある | escalation | `critical_fact_without_citation` |
| 数値/規約/料金/条件の引用保証ができない | escalation | `numeric_claim_without_quote` |
| 「追加料金」「延長」など対象が複数に割れる | clarification | `ambiguous_scope_needs_clarification` |
| 施設外推測（相場/時価/周辺おすすめ等） | clarification or escalation | `external_inference_request` |
| 上記に該当せず、引用付きで事実回答可能 | answer | `grounded_answer` |

## 6. citation必須カテゴリ（断定禁止対象）
以下は `citation` を必須とし、欠ける場合は断定しない。
- 数値（料金、割合、日数、台数、匹数、締切）
- 規約/禁止事項
- 条件分岐を伴うルール（キャンセル、年齢条件、ペット条件）
- 住所/連絡先など確定情報

## 7. clarification と escalation の境界
- clarification: 質問を1回確認すれば安全に絞れるケース
- escalation: 絞っても根拠が出ない、または事故カテゴリで引用保証不能のケース

## 8. 強いネガ感情（将来導入）
- 強いネガ感情は将来 `escalation` 条件として導入する前提。
- 現時点では仕様定義のみ。閾値・辞書は要検討。

## 9. 施設外推測の扱い
- 施設KB外の一般論（時価、周辺相場、交通費変動など）は原則断定しない。
- まず clarification で対象を絞る。根拠が得られない場合は escalation。

## 10. 実装時の注意
- 判定は「最終出力ラッパー」で実施し、検索/生成ロジック本体には極力触れない。
- `decision_reasons` は監査ログと一致する enum 候補に寄せる。
- retrieval不要な強制条件（明示escalationワード、PII、外部推測要求、曖昧語）は retrieval 前に評価する。
- retrievalで失敗しても `error` で落とさず、`decision_type=escalation` で返す（safe_mode=true）。

## 11. Embedder整合（smoke実行時）
- runtime embedder 設定は `RAG_EMBED_PROVIDER / RAG_EMBED_MODEL / RAG_EMBED_DIM` で決まる。
- 未設定時は local-hash 側に寄るため、openai index と mismatch する。
- smoke では index の `embedder` メタを読み、runtime env を自動整合させる。
- これにより mismatch 由来の全件 runtime_error を防ぎ、判定フローのテストを継続できる。
