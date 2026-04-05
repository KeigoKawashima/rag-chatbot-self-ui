# 通常質問に対する `condition_topic` 監査

日付: 2026-03-29

## 目的

- 本来は通常質問で閉じるべき query に対して、`#1 conditional gate` が不必要に `condition_topic` を付与していないか確認する
- 特に
  - `should_block_base_faq_direct=true`
  - `condition_topic != ""`
  が通常質問で立っていないことを確認する

## 事実

- 対象環境: production `/chat`
- 実行方法: `options.debug=true` を付けて `debug_retrieval.faq_tier1.conditional_gate` を確認
- 対象 query:
  - `チェックインは何時ですか？`
  - `アーリーチェックインはできますか？`
  - `チェックアウトは何時ですか？`
  - `レイトチェックアウトはできますか？`
  - `領収書は発行できますか？`
  - `Wi-Fiはありますか？`
  - `キッチンは使えますか？`
  - `本人確認書類の提出は必要ですか？`
  - `喫煙できますか？`
  - `洗濯機はありますか？`
  - `キャンセルポリシーを教えてください`
  - `プロジェクターはありますか？`
  - `タクシーは呼べますか？`
  - `BBQはできますか？`
  - `送迎サービスはありますか？`
  - `食事は出ますか？`

## 結果

- 上記 16 件すべてで、`conditional_gate` は以下だった
  - `should_block_base_faq_direct = false`
  - `answer_changes_if_reasons_or_conditions_removed = false`
  - `reason_or_condition_is_personal_context = false`
  - `condition_scope = "none"`
  - `condition_topic = ""`

## 解釈

- 現時点の `#1` は、少なくとも今回監査した通常質問群に対しては
  - 不必要な `condition_topic`
  - 不必要な block
  を発生させていない

## 注意

- production にはローカル最新の FAQ カタログ未反映分がある
- そのため一部 query では `fallback_path = isolated_mainline` だったが、これは
  - `#1` が block した
  ことを意味しない
  - 多くは `selected_faq_id=""` のまま Tier2 に流れているだけ
- この監査で見ている本体は `conditional_gate` の出力であり、Tier1 catalog 搭載状況そのものではない
