# FAQ Conditional Gate Probe #1 Spec

## 目的

- FAQ selector #1 の前に、conditional 疑いを安全側で判定する
- 通常質問だけを cheap path に流し、conditional 疑いは selector #2 へ送る

## 出力スキーマ

```json
{
  "reason_or_condition_is_personal_context": false,
  "answer_changes_if_reasons_or_conditions_removed": false,
  "conditional_confidence": "medium",
  "condition_scope": "none",
  "condition_topic": "",
  "should_block_base_faq_direct": false,
  "reasoning_brief": "..."
}
```

## フィールド

- `reason_or_condition_is_personal_context`
  - 理由や条件が個人的事情か
- `answer_changes_if_reasons_or_conditions_removed`
  - 条件や理由を外すと答えが変わるか
- `conditional_confidence`
  - `low | medium | high`
- `condition_scope`
  - `none`
  - `explicit_condition`
  - `context_dependent_followup`
- `condition_topic`
  - 条件の canonical key
  - 現在は `rain | free | generic_condition | ""`
- `should_block_base_faq_direct`
  - `true` なら通常 FAQ の direct-hit を止める
  - derived FAQ への接続可否とは分けて考える
- `reasoning_brief`
  - 短い判定理由

## 実装

- [runConditionalGateProbe.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/faq_tier1/probe/runConditionalGateProbe.js)

## 方針

- #1 の意味判定本体は LLM とする
- heuristic は API 未設定時・テスト時・例外時の fallback とする
- ここでは detailed intent まで解かない
- 役割は FAQ selector #1 を安全にすることだけ
- 個人的事情は施設ルールそのものを変える条件とは見なさない
