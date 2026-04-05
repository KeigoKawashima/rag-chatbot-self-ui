# FAQ Precheck Bridge Spec

## 目的

- 本線 `/chat` に差し込む前に、FAQ Tier1 の precheck を独立モジュールとして成立させる
- 入力は `debug_retrieval`
- 出力は `FAQ hit / no-hit / ambiguous`

## 入力

- `debug_retrieval`
- `governing_source_type`
- `domain_relevance`

## 出力

- `raw_main_topic_keys`
- `canonical_main_topic_keys`
- `hit`
- `reason`
- `selected_faq_id`
- `selected_answer`
- `candidate_faq_ids`

## 実装

- [runFaqTopicPrecheck.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/faq_tier1/bridge/runFaqTopicPrecheck.js)

## 方針

- 本線にはまだ差し込まない
- まず `debug_retrieval` を入力にした独立層で成立させる
- no-hit はこの段階では `selected_faq_id=''` として返す
- 後段で Tier2 RAG と no-hit ログへ接続する
