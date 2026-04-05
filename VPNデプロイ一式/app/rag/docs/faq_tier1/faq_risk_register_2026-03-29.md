# FAQ Tier1 / RAG 本線 危険箇所レジスタ（2026-03-29）

## 目的
- 現時点で危険が残る箇所を、500問回帰前に固定する
- 危険が顕在化した際に、どの責務層が壊れたかをログから追跡できる状態を保証する
- この文書は「今すぐ全面改修する」ためではなく、「回帰で壊れ方を観測し、対策を後決めする」ための台帳である

## 前提
- 現フェーズでは、この危険を残したまま前進する
- ただし、現象と責務の対応関係がログから追えることは必須とする

## 危険箇所

### 1. coarse topic key 依存
- 事実:
  - [topic_keys.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/domain/topic_keys.json) は regex ベースの coarse key 群である
  - `checkin` に通常チェックインとアーリーチェックインが同居している
  - `checkout` に通常チェックアウトとレイトチェックアウトが同居している
  - `coupon` は cheap path で key が立たない
- 関連責務:
  - query normalization
  - main topic derivation
- 想定される壊れ方:
  - 通常FAQと例外FAQが同一 key に潰れる
  - direct-hit すべき通常質問が no-hit になる
- 観測に必要なログ:
  - `heuristic_topic_keys`
  - `debug_retrieval.faq_tier1.precheck.canonical_main_topic_keys`
  - `debug_retrieval.faq_tier1.route`

### 2. subject anchor による主語継承
- 事実:
  - [subject_anchors.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/domain/subject_anchors.json) と [rewritePolicy.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/answerer/rewritePolicy.js) により、follow-up の主語継承を cheap に行っている
  - `BBQはできますか？ -> 雨の日は？` は正しい `session_id` で `bbq` に継承される
- 関連責務:
  - query normalization
  - follow-up rewrite
- 想定される壊れ方:
  - 主語継承が空になり single-turn 扱いされる
  - 関係ない subject anchor に吸われる
- 観測に必要なログ:
  - `pre_rewrite_machine`
  - `rewrite_scope`
  - `followup_rewrite`
  - `normalized_query`

### 3. rewrite scope の cheap 判定
- 事実:
  - [rewritePolicy.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/answerer/rewritePolicy.js) は `single_turn / followup` を heuristic で強く決めている
- 関連責務:
  - query normalization
- 想定される壊れ方:
  - 本来 follow-up の query が single-turn になる
  - 条件付き短文が復元されず raw query のまま流れる
- 観測に必要なログ:
  - `query_completeness`
  - `rewrite_scope`
  - `followup_rewrite`
  - `normalized_query`

### 4. FAQ selector #1 の cheap direct-hit
- 事実:
  - selector #1 は cheap signal から main topic を作り、Tier1 fixed answer を即返す
  - conditional / personal context は [runConditionalGateProbe.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/faq_tier1/probe/runConditionalGateProbe.js) でブロックする
- 関連責務:
  - faq routing
- 想定される壊れ方:
  - direct-hit してはいけない query が Tier1 に吸われる
  - 逆に direct-hit すべき通常質問が Tier2 に落ちる
- 観測に必要なログ:
  - `debug_retrieval.faq_tier1.conditional_gate`
  - `debug_retrieval.faq_tier1.precheck`
  - `debug_retrieval.faq_tier1.route`
  - `kpi_summary.fallback_path`

### 5. conditional / personal context の安全判定
- 事実:
  - #1 gate は LLM-first に修正済み
  - 重要判定は
    - `reason_or_condition_is_personal_context`
    - `answer_changes_if_reasons_or_conditions_removed`
- 関連責務:
  - faq safety gate
- 想定される壊れ方:
  - personal context を通常FAQに落とす
  - conditional query を通常FAQに落とす
- 観測に必要なログ:
  - `debug_retrieval.faq_tier1.conditional_gate.reason_or_condition_is_personal_context`
  - `debug_retrieval.faq_tier1.conditional_gate.answer_changes_if_reasons_or_conditions_removed`
  - `debug_retrieval.faq_tier1.conditional_gate.should_block_base_faq_direct`

## 500問回帰で最低限見るべき観点
- `selector #1 direct-hit`
  - 本来 Tier1 で閉じる通常質問が正しく fixed answer に着地するか
- `blocked to Tier2`
  - conditional / personal context が Tier1 に吸われず Tier2 に流れるか
- `cheap no-hit`
  - no-hit が正しく Tier2 に流れ、FAQ拡張候補として観測できるか
- `follow-up rescue`
  - `pre_rewrite_machine -> rewrite_scope -> followup_rewrite -> normalized_query` の連鎖が成立するか

## 今の保証範囲
- 現時点で、以下は production ログで観測可能
  - `heuristic_topic_keys`
  - `pre_rewrite_machine`
  - `query_completeness`
  - `rewrite_scope`
  - `followup_rewrite`
  - `debug_retrieval.faq_tier1.conditional_gate`
  - `debug_retrieval.faq_tier1.precheck`
  - `debug_retrieval.faq_tier1.route`
  - `kpi_summary.fallback_path`
- よって、500問回帰で危険が顕在化した場合でも、少なくとも
  - query normalization
  - faq routing
  - tier2 fallback
のどこで崩れたかは追跡できる
