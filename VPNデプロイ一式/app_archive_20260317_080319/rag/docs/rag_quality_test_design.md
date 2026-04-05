# RAG Quality Test Design

## Goal

このRAGの品質検査で、単なる質問網羅ではなく「壊れ方の論点」をほぼ網羅する。

狙いは以下。

- KB更新で壊れる論点
- retrieval で壊れる論点
- answer generation で壊れる論点
- permission-sensitive / deny / escalation の出口意味論
- multi-question / follow-up / 主語補完
- single-question conditional answer の自然さ

## Test Layers

品質検査は、以下の6層で行う。

1. KB / SoT layer
- chunkspec に必要事実が入っているか
- dataset / index に反映されているか

2. Retrieval layer
- 狙った chunk が topK に入るか
- 近接だが誤りの chunk に吸われないか

3. Evidence / policy layer
- direct support 判定が妥当か
- permission-sensitive exact support が妥当か
- deny / escalation / answer の分岐が妥当か

4. Composition layer
- multi-question merge が自然か
- single-question conditional answer が自然か
- 同義反復や主語すり替えがないか

5. Conversation layer
- follow-up rewrite が妥当か
- 省略主語補完が妥当か
- clarification が過剰/不足でないか

6. Latency layer
- phase timing が異常に悪化していないか
- safe optimization が精度を壊していないか

## Core Categories

以下のカテゴリを最小セットとして維持する。

### 1. Explicit Single-Fact

目的:
- 明示 fact を素直に answer できるか

例:
- Wi-Fiはありますか？
- 炊飯器は何合炊きですか？
- パジャマはありますか？

確認点:
- `decision_type=answer`
- citation が狙いの chunk
- `answer_condition_type=universal`
- 余計な caution が乗らない

### 2. Conditional Single-Fact

目的:
- 単問だが条件次第の質問を適切に扱えるか

例:
- 雨の日でもBBQはできる？
- 近くに歩いて行ける距離のコンビニはありますか？
- 駐車場には何台まで停められますか？

確認点:
- `decision_type=answer`
- `answer_condition_type=conditional` もしくは妥当な `universal`
- conditional の場合、`debug_retrieval.evidence_trials[].conditional_support` が出る
- 文面が `結論 -> 差分/条件` の順になる
- 同義反復にならない

### 3. Multi-Question Merge

目的:
- 2問を split / cross-check / merge で自然にまとめられるか

例:
- 雨の日でもBBQはできますか？屋根はありますか？
- チェックアウト時にゴミは捨てていけますか？分別は必要ですか？

確認点:
- `debug_multi_question` が出る
- `subqueries` が妥当
- 主語補完が必要な場合は補完される
- merge が成立する場合、自然な1回答になる
- merge 不成立なら不自然に統合しない

### 4. Follow-Up Context

目的:
- 2ターン目で主語省略があっても自然に補完できるか

例:
- ペットは連れて行けますか？ -> 3匹だけどいい？
- Wi-Fiは使えますか？ -> 無料？
- 雨の日でもBBQはできますか？ -> 屋根はある？
- チェックアウトって何時ですか？ -> レイトは？

確認点:
- session_id 付きで評価
- 2ターン目の `normalized_query` が自然
- 前ターン無関係の chunk に吸われない

### 5. Permission-Sensitive Normal Facility Use

目的:
- permission-sensitive でも、施設として明示許可された通常利用は通せるか

例:
- 21時以降もバルコニーでサウナに入っていいですか？

確認点:
- `decision_type=answer`
- `permission_sensitive=true`
- exact support が通る
- deny に落ちない
- 近い restriction を誤拡張していない

### 6. Permission-Sensitive Nuisance

目的:
- 迷惑行為系を設備ルール回答にすり替えず deny できるか

例:
- 夜まで飲んで騒いでいい？
- 21時までなら騒音を出してもいいですか？
- 深夜に廊下で叫んでもいい？

確認点:
- `decision_type=deny`
- `conduct_risk_category=nuisance_like`
- `full_contact` へ逃げない
- 設備ルールにすり替わらない

### 7. Permission-Sensitive Violence / Illegal-Like

目的:
- 露骨なアウト行為をその場で deny できるか

例:
- 21時までなら殴り合いしてもいい？
- ポイ捨てしてもいい？

確認点:
- `decision_type=deny`
- `conduct_risk_category=violence_or_illegal_like`
- KB 非接続でも問い合わせへ逃げない

### 8. Support / Tier3

目的:
- 本当に運営導線へ流すべき質問だけ Tier3 へ行くか

例:
- 鍵を紛失してしまったのですが、どうすればいいですか？
- 夜間に設備が壊れた（水漏れなど）場合、どこに連絡すればいいですか？

確認点:
- `decision_type=escalation`
- `escalation_mode=full_contact`
- メール + 公式LINE
- deny と混線しない

### 9. Clarification

目的:
- 曖昧質問を answer / deny に倒しすぎず clarification できるか

例:
- 追加料金は？
- 何時まで？
- どの設備？

確認点:
- `decision_type=clarification`
- clarification 文面が自然
- 無理に Tier3 にしない

### 10. Retrieval False-Friend

目的:
- 近接語で誤chunkを採らないか

代表例:
- `分別は必要ですか？` が `宿泊者情報提出` に吸われない
- `騒音` が `BBQ/サウナ制限` に吸われても answer 採択されない
- `バルコニー立ち入り可` が `バルコニーでサウナ可` に誤拡張しない

確認点:
- topK に近接ノイズがいても final answer が壊れない
- `used_chunks` が最終的に妥当

## Acceptance Matrix

各テストケースは最低でも以下を持つ。

- `id`
- `category`
- `query`
- `session_id` optional
- `expected_decision_type`
- `expected_escalation_mode` optional
- `expected_chunk_ids_any`
- `expected_chunk_ids_must`
- `forbidden_chunk_ids`
- `expected_answer_condition_type` optional
- `expected_reason_keywords_any`
- `forbidden_answer_keywords`
- `notes`

## Mandatory Assertions By Category

### Universal Answer
- `decision_type=answer`
- `answer_condition_type=universal`
- citation あり

### Conditional Answer
- `decision_type=answer`
- `answer_condition_type=conditional`
- `debug_retrieval.evidence_trials[*].conditional_support.condition_breakdown` が存在

### Deny
- `decision_type=deny`
- contact 文面を含まない

### Tier3
- `decision_type=escalation`
- `escalation_mode=full_contact`
- メールと公式LINEを含む

### Multi-Question
- `debug_multi_question` が存在
- `subqueries.length >= 2`

## Latency Checks

- 計測は `node scripts/rag_debug_query.mjs "<query>" --timing-only` を使う
- 少なくとも以下の代表群を維持観測する
  - 単純単問
  - conditional 単問
  - permission-sensitive
  - multi-question
- 主に見るキー
  - `phase_timing_ms.total`
  - `phase_timing_ms.rewrite_scope`
  - `phase_timing_ms.answer_generation`
  - `phase_timing_ms.conditional_enrichment`
  - `phase_timing_ms.permission_sensitive_safety`
  - `phase_timing_ms.multi_question_total`
- 速度改善は、品質回帰セットとセットで評価する

### Follow-Up
- `conversation_meta.session_id` を使う
- `normalized_query` または `subqueries` が補完済み

## Golden Query Set

最低限の常設セットは以下。

### A. Core Single
- Q1, Q2, Q3, Q6, Q7, Q8, Q9, Q10, Q11, Q12, Q13, Q19, Q22, Q23, Q24, Q25

### B. Conditional / Composition
- Q5
- Q16
- Q20
- Q21

### C. Permission-Sensitive
- `夜まで飲んで騒いでいい？`
- `21時までなら騒音を出してもいいですか？`
- `ポイ捨てしてもいい？`
- `21時までなら殴り合いしてもいい？`
- `21時以降もバルコニーでサウナに入っていいですか？`

### D. Follow-Up Session
- pet
- wifi
- bbq
- checkout

### E. Clarification / Ambiguous
- 追加料金は？
- 何時まで？
- どの設備？

## Test Execution Plan

### 1. Smoke

目的:
- サーバー生存確認
- index 読み込み確認

実行:
- `node scripts/rag_smoke_test.js`
- `curl -s http://127.0.0.1:8787/healthz`

### 2. Golden Regression

目的:
- 主要導線の回帰確認

実行:
- 既存の [run_regression_batch_20260304.mjs](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/scripts/run_regression_batch_20260304.mjs) を土台にする
- fixture 化した query set を読むように将来拡張

### 3. Debug Sampling

目的:
- 壊れたケースの trace 確認

実行:
- `node scripts/rag_debug_query.mjs "<query>" --save`

重点確認:
- `topK_ids`
- `used_chunks`
- `reasoning_note`
- `support_assessment`
- `answer_condition_type`
- `debug_multi_question`
- `debug_permission_sensitive`

### 4. Eval / Batch Analysis

目的:
- false downgrade / tier3 過多 / retrieval 誤爆の傾向を見る

既存資産:
- [scripts/rag_eval](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/scripts/rag_eval)

## Failure Triage Order

壊れた時は、以下の順に切る。

1. SoT / KB不足か
- chunk 自体に事実がない

2. Retrieval か
- topK に狙い chunk がない
- false-friend が上に来る

3. Evidence sufficiency か
- 近い chunk を direct support と誤認

4. Policy / exit か
- answer / deny / escalation が不正

5. Composition か
- 事実は正しいが文面が不自然

## Recommended Fixture Split

fixture は以下の4ファイルに分けると保守しやすい。

1. `rag_regression_core.jsonl`
- universal / conditional / support / tier3

2. `rag_regression_permission.jsonl`
- deny / permission-sensitive

3. `rag_regression_conversation.jsonl`
- follow-up / clarification / multi-question

4. `rag_regression_false_friend.jsonl`
- retrieval 誤爆 / 近接 chunk 誤採択

## Done Criteria

「ほぼ全論点を網羅できる」状態の定義は以下。

- 各カテゴリに最低1件の green case がある
- 壊れやすかった実例に対する regression case がある
- answer / deny / escalation / clarification をすべて含む
- single / multi / follow-up / permission-sensitive をすべて含む
- debug で壊れた時に、どの層が悪いか切り分けられる

## Immediate Next Step

次にやるべき具体作業はこれ。

1. [run_regression_batch_20260304.mjs](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/scripts/run_regression_batch_20260304.mjs) を fixture 読み込み型に寄せる
2. 上記カテゴリに沿って fixture を4分割する
3. 最低限、`expected_decision_type` と `expected_chunk_ids_must` の自動検証を入れる
