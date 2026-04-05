# FAQ Selector Minimal Spec

## 目的

- 通常質問向け Tier1 FAQ について、`derived_main_topic_keys[]` と `query_topic_keys[]` の一致で固定回答を引く
- conditional topic はこの仕様では扱わない
- no-hit は Tier2 RAG に渡す

## 入力

- `debug_retrieval`
- そこから導出した `derived_main_topic_keys[]`
- `governing_source_type`
- `domain_relevance`

## FAQ レコード

- `faq_id`
- `query_topic_keys[]`
- `governing_source_type`
- `domain_relevance`
- `answer`

## 判定

1. `derived_main_topic_keys[]` を正規化する
2. FAQ レコードの `query_topic_keys[]` と intersection を取る
3. `governing_source_type` と `domain_relevance` が明示されている場合はそれでも絞る
4. 一致 FAQ が 1 件なら hit
5. 0 件なら no-hit
6. 2 件以上なら ambiguous

## 制約

- 1 FAQ が複数 key を持つのは可
- 同じ key を複数 FAQ が持つのは禁止
- canonical 化は selector 入口で行う
- no-hit は Tier2 RAG に送る

## 実装

- [canonicalizeFaqTopicKeys.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/faq_tier1/selector/canonicalizeFaqTopicKeys.js)
- [deriveMainTopicKeys.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/faq_tier1/selector/deriveMainTopicKeys.js)
- [loadFaqCatalog.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/faq_tier1/catalog/loadFaqCatalog.js)
- [selectFaqByTopicKeys.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/faq_tier1/selector/selectFaqByTopicKeys.js)
