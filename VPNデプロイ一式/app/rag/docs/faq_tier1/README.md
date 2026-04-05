# FAQ Tier1 Design Notes

このディレクトリは、Tier1 固定回答レイヤーの設計メモ用です。

現行フロー仕様:
- [V3 FAQ Tier1 Multi-Chance Flow (2026-03-29)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v3_faq_tier1_multichance_flow_20260329.md)

進め方:
1. FAQ 文面ソースを統合する
2. FAQ レコードに `query_topic_keys[]` を持たせる
3. `query_topic_keys[]` と現在の query-derived signal の整合を確認する
4. FAQ レコードの最小スキーマを決める
5. 自然言語プローブから候補集合へ接続する selector を設計する
6. Tier1 で閉じる条件と Tier2 に送る条件を切る
7. cheap signal では曖昧だが canonical topic に意味不変で正規化できる query を扱う #1' を設計する

直近タスク:
1. semantic topic continuity は取れているが canonical key が揺れているケースを収集する
2. canonical key 正規化候補を自動提案する補助エージェントを作る
3. 補助エージェントの出力は Web アプリ上で候補一覧として提示し、自動適用しない
4. Web アプリ上で承認 / 差し戻し / 保留を行える前提で設計する
5. 提案入力は production ログとベンチ結果の `heuristic_topic_keys / subject_anchor / rewrite_scope / followup_rewrite.topic / normalized_query` を使う
6. FAQ Tier1 selector 設計時に、その正規化候補を取り込む
7. FAQ no-hit は Tier2 RAG に投入し、`FAQ no-hit -> RAG発火` をログに残す
8. 上記 no-hit ログを Web アプリで確認し、FAQ 範囲拡張候補として処理できるようにする
9. #1' semantic normalization gate を設計し、FAQ に着地しない場合でも Tier2 へ canonical topic candidate を渡せるようにする
10. 管理画面は `/admin/faq/` と `/admin/kb/` に責務分離する
11. FAQ 管理の中も `/admin/faq/key/` と `/admin/faq/document/` に分ける
12. `/admin/faq/document/considering_issue/` では、同じチャットbot UI で Codex CLI と会話しながら問題を検討できるようにする
13. その会話面では、ワークスペース全体へアクセスしてログ調査や回帰テストを行える前提にする
14. operator 側は `/operator/kb/` と `/operator/faq/` に分ける
15. KB 側は既存 operator-review 画面を `/operator/kb/review/` へスライドして再利用する
16. `/operator/faq/` では運営が FAQ 文面提案のみを行う
17. backoffice 側の認証は `Basic Auth` を使い、`/admin/*` と `/operator/*` は認証ファイルを分離する
18. `admin -> operator` のみ許可し、`operator -> admin` は許可しない。実装上は `admin` ユーザーを operator 側 htpasswd にも同居させる
19. operator 側の運用上のログイン ID は `operator` とし、実認証情報は server 側 `.htpasswd_operator_review` / `.htpasswd_admin_triage` で管理し、repo に平文保存しない
19. `considering_issue` の保存単位はセッション単位とし、作業をやめたら次回は 0 からでよい
20. `considering_issue` のチャットから更新できる項目は `problem_statement` のみとする
21. operator に渡す入力は `実際のクエリ / plain text の文面欄 / 同一テーマFAQ一覧 / condition_topic / key追加欄` を最小とする
22. FAQ no-hit は heuristic で粗く集めた後、AI が `key追加で閉じる / document不足 / query_interpretation_issue` を切り分ける
23. FAQ no-hit からの key 追加提案は `/admin/faq/key/` で扱う
24. FAQ no-hit のうち文面追加・新規 FAQ 作成で閉じるものは `/admin/faq/document/` で扱う
25. operator 側は文面提案のみを担い、key / derived key の設定は admin/document 側で行う
26. admin/document 側では `#1` が出した `condition_topic` を見ながら key / derived key を設定する
27. admin/document 側の key / derived key 設定 UI は `+ keyを追加` で入力欄を増やし、保存時に配列へ正規化する
28. operator に渡す文面依頼は `実際のクエリ / 現時点での回答 / 同テーマFAQ一覧 / 現在の問題点` を最小入力とする
29. KB 不足と FAQ key 不足を同じ review 一覧に混ぜない
30. FAQ no-hit 監査から、既存 FAQ への `query_topic_keys[]` 追加提案を生成できるようにする
31. 提案は自動反映せず、Web アプリ上で受諾 / 保留 / 差し戻し / 却下する
32. KB 不足は FAQ no-hit の一次分類には含めず、RAG/KB 側の別論点として扱う
33. `query_interpretation_issue` は FAQ review ではなく開発監査へ送る
34. `/admin/faq/` の最小ページ仕様を切る
35. Web アプリの完成版フローは `機械粗分類 -> AI責務判定 -> 人間承認` を前提とする
36. 機械粗分類では `answered_by / selected_faq_id / direct_faq_fit / used_chunk_ids / normalized_query / manual_note` などの事実だけで入口カテゴリを切る
37. AI は粗分類後の案件に対して `FAQ誤吸着 / FAQ key不足 / FAQ文面不足 / LLM retrieval / LLM interpretation / LLM answering / query_interpretation_issue` の責務を確定する
38. 人間は `/admin/faq/key/` `/admin/faq/document/` `/admin/kb/` で承認・差し戻し・保留・却下を行う
39. FAQ review の自動化は「責務候補の提示」までとし、FAQ key 追加や文面反映は自動適用しない
40. FAQ review の分析は必ず `事実 -> 仮説 -> 必要追加事実 -> 次アクション` の順で保持する
41. `retrieval問題` を見つけた場合でも、最初の打ち手は `chunk改善` ではなく `FAQで閉じられるか` の確認とする
42. 固定回答で閉じられる論点は FAQ を優先し、FAQ に向かない論点だけを KB/RAG 側で厚くする
43. next action の優先順は `faq_new_document -> faq_existing_document_expand -> faq_key_extend -> kb_chunk_rewrite_or_split -> llm_unknown_guard -> low_priority_nonessential` とする
44. source evidence に明示がない事項について、LLM が `存在しない / 不可` と飛躍しないよう、negative assertion は保守的に扱う
45. 低優先の非本質質問は `low_priority_nonessential` として分離し、KB追加候補の優先キューに入れない
46. アメニティ・設備・ペット備品のように配下アイテムが多い broad FAQ では、単品 FAQ を無制限に増やさない
47. 単品 FAQ を追加してよいのは `意思決定に関与する` `頻度が高い` `忘れ物回避に直結する` のいずれかを満たすものに限る
48. 上記を満たさない細粒度アイテムは、まず broad FAQ で吸収するか Tier2/LLM に残し、FAQ の細分化は保留する
49. 理想 tier は `FAQあり -> Tier1` / `KBありFAQなし -> Tier2` / `KBなし -> Tier3` とする
50. `近接 chunk からの補完` は重要監査項目とし、`retrieval` と `interpretation` の両責務で分けて監査する
51. `近接 chunk からの補完` は次の2層に分けて記録する
    - `retrieval`: 主質問の根拠 chunk が TopK に存在せず、近いが主眼の違う chunk を取っている
    - `interpretation`: 取れた近接 chunk を、主質問に答える根拠として過大解釈・流用している
50. `この場では確認できませんでした` は、部分未確認の対外表現または全面未確認の escalation 文面に限定し、通常 answer の末尾に機械的に後付けしない
51. `この場では確認できませんでした` の監査では、`decision_type` / `escalation_mode` / finalizer 後処理の3点を必ず確認する
52. 全面未確認で answer を成立させない。主質問に答えられない場合は `decision_type=escalation` / `escalation_mode=full_contact` を優先する
53. retrieval 監査では、`TopK=n` のみを盲信せず、類似度しきい値や上位差分を使った watchdog を将来導入候補として扱う
54. watchdog は即 Tier3 には流さず、まず追加 LLM adjudication を挟んで `answer / clarification / escalation` を再判定する
55. watchdog が発火した場合の第一出口は `clarification` を基本とし、意味判断が取れないケースだけ escalation に倒す
56. 上記 watchdog は本線即採用ではなく、まず shadow/debug で `triggered / reason / score_band` を観測してから採用判断する
57. `direct_faq_fit` は `true / false` だけで終わらせず、`false` のときは `fit_gap_type` と `missing_focus_noun_phrases[]` を返して、FAQ後段・Tier2後段で未充足論点を明示的に扱えるようにする
58. `fit_gap_type` は少なくとも `missing_subpart / missing_condition / scope_mismatch / unknown` を持ち、FAQ拡張のバックログ分類と後段の部分未確認文生成に使う
59. `selected_faq_id` があり `direct_faq_fit=false` の場合、その FAQ 文面は `generation_handoff.partial_faq_answer` として Tier2 に引き継ぎ、`missing_focus_noun_phrases[]` は `generation_handoff.unsupported_items` にも写して部分未確認論点を保持する
60. `#1'-c` として modifier normalization gate を分離し、main topic とは別に `audience_modifiers / subject_modifiers` を観測可能にする
61. child/baby 系は broad な `baby_items` main topic として直ちに吸収せず、まず `child` modifier として正規化し、`kitchen + child` や `pricing + child` のような形で後段設計する
62. 派生FAQキーは原則として内部では `main_topic / modifier / condition_topic` を分離保持し、完成キーは `{main}_{modifier}_{condition}` 形式で導出する
63. ただし全ての完成キーをFAQ化しない。通常FAQで十分なものは main のみで扱い、頻出で答えが構造的に変わるものだけ派生FAQに昇格させる
64. 完成キーの導出規約は次を採用する: `{null}_{modifier}_{condition} -> {modifier}_{condition}`、`{main}_{null}_{condition} -> {main}_{condition}`、`{main}_{modifier}_{null} -> {main}_{modifier}`
65. `{null}_{modifier}_{null} -> {modifier}` は現時点では無効とし、誤吸着リスクを見ながら個別に導入判断する
66. child/baby 系の語彙差は、当面 `ベビー / 赤ちゃん / 子ども用 / 子供用 / 幼児 / 乳児 / キッズ` など接頭・修飾部分だけを正規化し、suffix や合成名詞全体の alias 追加は回帰で問題が観測された時だけ行う
67. `未確認の baby/safety item` は将来 Web アプリ上で積極検出し、文面検討フローへ流す
68. `11名以上` のような人数閾値は、通常FAQを崩さない範囲で subject modifier として限定追加してよい
68. ただし上記フローでは、いきなり FAQ 追加へ流さず、まず「文面追加する意義があるか」を振り分ける
69. 将来対応として、`direct_faq_fit=false` で落ちた未充足トピックを別 FAQ が保持している可能性を評価し、単一 FAQ で閉じずに FAQ レイヤー内で擬似 `TopK=2` の複数 FAQ handoff を作る
70. 上記複数 FAQ handoff は、FAQ selector が複数候補を返し、その候補 FAQ 文面を LLM に同時入力して部分統合回答を作る形を想定する
71. ただし複数 FAQ handoff は本線即採用せず、まず `selected_faq_id / secondary_faq_ids / merged_faq_handoff_used` を debug で観測してから採用判断する
72. Tier1 の backlog として扱うのは「本来 Tier1 で閉じるべき query class」だけとし、個別事情・KB不足・retrieval/interpretation 問題をそのまま FAQ 改善 backlog に混ぜない
73. 「Tier1 で閉じるべきなのに閉じていない」場合、その原因帰結は `key の問題` か `文面の問題` の2種類に限定して扱う
74. 上記の `key の問題` とは、`main / modifier / condition` から導出される完成キーが未整備、または selector がその完成キーへ着地できていない状態を指す
75. 上記の `文面の問題` とは、key は正しいが FAQ 文面単体では query の主眼を閉じられず、`direct_faq_fit=false` になる状態を指す
76. modifier が立った query は、Tier1 selector 上では condition に近い重みで扱い、`derived key` が FAQ catalog に存在するときだけ Tier1 で閉じる候補とする
77. canonical modifier が立っているのに `derived key` が未整備な場合、base FAQ への自動フォールバックは行わず Tier2 を基本とする
78. raw noun phrase が見えているだけでは Tier1 を block しない。`modifier_requires_derived_match` を発火させるのは canonical modifier が確定した場合だけとする
79. `#1'-b` の役割は heuristic main topic を generic topic に潰すことではなく、specific main を保持したまま generic aspect を modifier に落とすことを優先する
80. `#1'-b` で `replace` を許可するのは「主語そのものが誤り」の場合だけとし、`料金 / 食材 / 人数分` のような generic aspect は `modifier` に寄せる
81. `keep_main_and_add_modifier` は、specific main を保持したまま aspect を modifier 化するための action とし、`pet + fee` `bbq + food` `kitchen + capacity` のような query class で優先する
82. combined FAQ は、複数 main key がいずれも既知であり、1本の固定回答に自然に統合できる場合に限って許可する
83. `checkin + checkout -> checkin_checkout` は combined FAQ の許容例である
84. `ベビーチェア + ベビー食器` のように、一部だけ既知で一部が未確認の複合 query は combined FAQ にせず、既知部分は FAQ / 未確認部分は Tier2 handoff で扱う
85. KB review フローの正式系は `admin/kb/triage -> admin/kb/review -> operator/kb/review -> admin/kb/apply` とし、`差し戻し / 追記` は単発 action ではなく `considering_issue` 型の継続検討セッションへ将来的に統合する
86. KB review/apply の Web action では、押下後に案件が一覧から消えるだけの `queued_review / queued_apply` 状態を通常経路として残さない

RAGの主戦場:
- RAG の本来の価値は、既知の事実を query 文脈に合わせて具体化することにある
- 例:
  - `ペット3匹で2泊する場合の追加料金はいくらですか？`
  - `歯ブラシってありましたっけ？`
- つまり、単なる一覧出力ではなく、既存事実から
  - 計算
  - 条件適用
  - yes/no の絞り込み
を行う応答が優先対象である
- 一方で、空間印象・演出・主観的おすすめのような非本質質問は、現段階では KB 拡張の優先対象にしない

後回しタスク:
1. `coupon` は最終的に selector #1 スコープに入れる前提で扱う
2. ただし現時点では FAQ 仕組み自体の確立を優先し、`coupon` の #1 接続は後回しにする
3. `coupon` は cheap path で key が立つようにするか、#1 に載せるための signal 追加方針を別途決める
4. 回答生成中は新しいクエリ送信を禁止し、中断だけを許可する
5. 上記の UI スコープは「中断はできるが、新規送信はできない」までとする

注意:
- 「今の自然言語プローブを骨格にする」が前提
- ただし Tier1 の実装は RAG 本線と疎結合に保つ
- Desktop App 上で進めた「小さいモジュールを積む」やり方を再現する
- RAG 本線に regex-only の分類器を増やさず、FAQ Tier1 側の補助提案として扱う
- 1 FAQ が複数の `query_topic_keys[]` を持つことは許容する
- ただし、同じ key を複数 FAQ に持たせることは禁止する
- 管理画面の情報設計は KB と FAQ を分離する
- 参照:
  - `rag/docs/faq_tier1/faq_admin_console_split_2026-03-29.md`
  - `rag/docs/faq_tier1/faq_admin_page_spec_2026-03-29.md`
  - `rag/docs/faq_tier1/faq_nohit_proposal_schema_2026-03-29.md`
  - `rag/docs/faq_tier1/faq_webapp_decisions_2026-03-29.md`

## 2026-03-29 本番反映メモ

- selector #1 は本番 `rag.dreseo.com/chat` に反映済み
- 本番反映対象:
  - `rag/src/answerer/isolatedMainlineFlow.js`
  - `rag/src/faq_tier1/probe/runConditionalGateProbe.js`
  - `rag/src/faq_tier1/bridge/runFaqTopicPrecheck.js`
  - `rag/src/faq_tier1/selector/deriveMainTopicKeys.js`
  - `rag/src/faq_tier1/selector/canonicalizeFaqTopicKeys.js`
  - `rag/src/faq_tier1/selector/selectFaqByTopicKeys.js`
  - `rag/src/faq_tier1/catalog/loadFaqCatalog.js`
  - `rag/data/faq_tier1/faq_gnsn_topic_key_draft.json`
- 本番確認済み:
  - `プロジェクターはありますか？`
    - `faq_tier1_selector_1` で直返し
    - `natural_language_probe_ms = 0`
    - `support_strength_type = fixed_answer`
    - `support_assessment = faq_tier1`
  - `BBQはできますか？`
    - FAQには吸われず `isolated_mainline`
    - Tier2 RAG のまま
- `BBQはできますか？` -> `雨の日は？`（同一 session）
  - FAQには吸われず `isolated_mainline`
  - `pre_rewrite_machine.subject_anchor = "bbq"`
  - `rewrite_scope.mode = "followup"`
  - `followup_rewrite.rewritten_query = "BBQは雨の日でもできますか？"`
  - `followup_rewrite.topic = "bbq"`
  - `normalized_query = "BBQは雨の日でもできますか？"`
  - condition-only follow-up の主語継承は正常
- 参照:
  - レイテンシ対照実験:
    - `rag/docs/faq_tier1/faq_selector1_latency_2026-03-28.md`
  - 回帰:
    - `rag/docs/faq_tier1/faq_selector1_regression_2026-03-28.md`
  - 危険箇所レジスタ:
    - `rag/docs/faq_tier1/faq_risk_register_2026-03-29.md`
  - 通常 / 派生トピック整理:
    - `rag/docs/faq_tier1/faq_normal_vs_derived_topics_2026-03-29.md`
  - 通常 FAQ 拡張トリアージ:
    - `rag/docs/faq_tier1/normal_faq_expansion_triage_2026-04-01.md`
  - 通常 FAQ 粒度設計:
    - `rag/docs/faq_tier1/normal_faq_granularity_design_2026-04-01.md`
  - bath / sauna トリアージ:
    - `rag/docs/faq_tier1/bath_sauna_triage_2026-04-02.md`
  - pricing / guest_capacity 派生トリアージ:
    - `rag/docs/faq_tier1/pricing_guest_capacity_derived_triage_2026-04-02.md`
  - cancel_policy 派生トリアージ:
    - `rag/docs/faq_tier1/cancel_policy_derived_triage_2026-04-02.md`
  - baby_items 軸と blocked 再仕分け:
    - `rag/docs/faq_tier1/baby_items_and_blocked_rebucket_2026-04-02.md`
  - partial handoff local live log:
    - `rag/docs/faq_tier1/faq_partial_handoff_live_local_after_fix_2026-04-02.json`
  - modifier_gate_c 回帰:
    - `rag/docs/faq_tier1/modifier_gate_c_regression_2026-04-02.md`
  - #1' semantic normalization gate:
    - `rag/docs/faq_tier1/faq_semantic_normalization_gate_1prime_spec_2026-03-29.md`

## 本番 `/chat` follow-up テスト時の注意

- session 継続確認では、`session_id` は top-level ではなく `options.conversation_meta.session_id` に入れる
- 誤った payload 例:
  - `{ "query": "...", "session_id": "..." }`
- 正しい payload 例:
  - `{ "query": "...", "options": { "conversation_meta": { "session_id": "..." } } }`

## 2026-04-03 backlog 整理

- 500 問ログから `Tier1 で閉じるべき query class` の未着地を再整理した
- 当初は `key の問題` 寄りだったが、その後の selector / derived FAQ 整備により、現在は
  - `文面追加でFAQ化できる`
  - `key追加で既存文面に閉じられる`
  - `運営確認後に文面追加できる`
  - `Tier2/Tier3維持でよい`
  の4分類で扱う段階に入っている
- 2026-04-03 時点では、文面だけで追加できる高ROI論点の大半は反映済みであり、FAQ 拡張の残件は主に `運営確認待ち` と `Tier2/Tier3維持` に寄っている
- 詳細:
  - `rag/docs/faq_tier1/faq_tier1_backlog_from_500_2026-04-03.md`
  - `rag/docs/faq_tier1/operator_confirmation_candidates_2026-04-03.md`
  - `rag/docs/faq_tier1/operator_confirmation_questionnaire_2026-04-03.md`
  - `rag/docs/faq_tier1/airbnb_history_kb_candidates_2026-04-03.md`
  - `rag/docs/faq_tier1/airbnb_history_kb_followup_scope_2026-04-03.md`
  - `rag/docs/faq_tier1/faq_tier1_execution_backlog_2026-04-03.md`
  - `rag/docs/faq_tier1/faq_tier1_wording_and_derived_analysis_2026-04-03.md`
  - `rag/docs/faq_tier1/faq_tier1_cross_audit_2026-04-03.md`

## 2026-04-03 selector 追記

- `modifier` は Tier1 selector 上では `condition` に近い扱いとし、canonical modifier が立った場合は `derived key` が存在しない限り base FAQ に自動フォールバックしない
- `modifier_requires_derived_match` は raw noun phrase ではなく canonical modifier を基準に発火させる
- `#1'-b` は generic topic への誤置換を抑止し、`keep_main_and_add_modifier` を使って specific main を保持する
- `BBQ用の食材` `ペットの宿泊料金` `食器やカトラリーは最大何名分` は、それぞれ `bbq_food` `pet_fee` `kitchen_capacity` の derived FAQ に着地する設計に更新済み
- combined FAQ は `checkin_checkout` のように「複数 main がいずれも既知で、文面を自然に統合できる場合」だけ許可する

## 2026-04-03 wording 追記

- Tier1 固定回答は、原則として 1 文目で query の主眼に答える
  - 例: `あります`, `ありません`, `可能です`, `不可です`, `料金は...です`, `持参は不要です`
- 2 文目以降で補足条件・例外・詳細を述べる
- derived FAQ は parent FAQ の一般説明を持ち込まず、modifier 論点だけを返す
  - 例:
    - `bbq_food` は食材持ち込み可否と関連補足だけ
    - `pet_fee` は料金だけ
    - `kitchen_capacity` は人数分だけ
- 通常FAQのままでよいのは、主眼が単一で modifier を切らなくても冗長化しにくい場合に限る
- 詳細分析:
  - `rag/docs/faq_tier1/faq_tier1_wording_and_derived_analysis_2026-04-03.md`
