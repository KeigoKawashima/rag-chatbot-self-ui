# 260318手動TSV 母集団カット（2026-03-29）

対象:
- TSV: `/Users/keigokawashima/Downloads/チャットボット回答集 - 260318_手動.tsv`
- 実行結果: `/opt/rag-app/scripts/_logs/2026-03-29/faq_population_batch_2026-03-29T10-23-51-508Z.json`

## 事実

- [F1] 母集団は 196 件。FAQ Tier1 直返しできたのは 36 件、no-hit は 160 件。
  - 根拠: 実行結果 JSON 集計
  - 関連責務: faq selector #1 / FAQ catalog

- [F2] FAQ Tier1 直返し 36 件の内訳は以下。
  - `bbq`: 10
  - `kitchen`: 8
  - `projector`: 3
  - `cancel_policy`: 2
  - `transport_taxi`: 2
  - `wifi`: 2
  - `laundry`: 2
  - `receipt`: 2
  - `checkout`: 2
  - `smoking_rule`: 2
  - `checkin`: 1
  - 根拠: `faq_tier1.precheck.selected_faq_id`
  - 関連責務: FAQ catalog / query_topic_keys

- [F3] no-hit 160 件の理由はほぼ `no_topic_key_match` で、`ambiguous_topic_key_match` は 4 件だけ。
  - `no_topic_key_match`: 155
  - `ambiguous_topic_key_match`: 4
  - 根拠: `faq_tier1.precheck.reason`
  - 関連責務: main topic key 設計 / selector

- [F4] no-hit のうち、現行 heuristic topic が立っている主要クラスタは以下。
  - `pet`: 7
  - `local_info`: 7
  - `sauna`: 6
  - `bath`: 5
  - `checkin`: 4
  - `checkout`: 4
  - `guest_count_change`: 3
  - `winter_access`: 3
  - `fireworks`: 2
  - `noise`: 2
  - 根拠: `heuristic_topic_keys`
  - 関連責務: FAQ未整備 / key未設定

- [F5] `checkin` / `checkout` 系 no-hit 4 件は、単独トピック不在ではなく複合質問である。
  - 例: `チェックイン・チェックアウトの時間を教えてください。`
  - 例: `アーリーチェックインやレイトチェックアウトは可能ですか？追加料金は？`
  - これらの回答は現行でも安定して返っているが、`heuristic_topic_keys` が `["checkin","checkout"]` の複数になり FAQ hit していない。
  - 根拠: `heuristic_topic_keys`, `normalized_query`, `current_answer`
  - 関連責務: selector / FAQ record 粒度

- [F6] `winter_access` 系 3 件は、現在 `driving_winter` のような派生 FAQ が未整備である。
  - 例: `冬場、車で行く際にチェーンやスタッドレスタイヤは必須ですか？`
  - 例: `冬場の積雪状況や、路面の凍結はありますか？`
  - 現行回答は概ね安定しているが FAQ には閉じていない。
  - 根拠: `heuristic_topic_keys=["winter_access"]`, `current_answer`
  - 関連責務: derived FAQ / fixed answer document

- [F7] `pet` / `sauna` / `bath` / `fireworks` / `noise` / `local_info` は、現在の FAQ catalog に該当 FAQ 自体が無い。
  - したがって今回の母集団では、key 不足というより FAQ document 未整備が主因。
  - 根拠: FAQ catalog と no-hit クラスタ照合
  - 関連責務: FAQ document 追加

- [F8] `checkin` / `checkout` の通常・派生回答はすでに current answer として安定しているが、FAQ catalog への切り出し方が不足している。
  - 通常時間案内
  - early/late の可否と料金
  - 根拠: no-hit 4 件の current answer
  - 関連責務: FAQ split / selector

## 仮説

- [H1] `pet` / `sauna` / `bath` / `fireworks` / `noise` / `local_info` は、FAQ を追加すれば no-hit の相当数を Tier1 化できる。
  - 検証方法: 各クラスタから 1 FAQ を作り replay する
  - 反証条件: 追加後も `no_topic_key_match` が継続する
  - 関連責務: FAQ document / query_topic_keys

- [H2] `checkin` / `checkout` 4 件は、selector の複合 topic 扱いを改善すれば新規 document 追加なしで Tier1 化できる。
  - 検証方法: `checkin+checkout` の複合 FAQ または multi-hit 許容で replay
  - 反証条件: 複合 hit にしても回答粒度が不自然で FAQ に閉じない
  - 関連責務: selector / FAQ record 粒度

- [H3] `winter_access` 3 件は、`driving_winter` あるいは同義 key 群を持つ派生 FAQ を作れば Tier1 化できる。
  - 検証方法: `driving_winter` fixed answer と key を追加して replay
  - 反証条件: 条件の揺れが大きく、#1/#1' では安定着地しない
  - 関連責務: derived FAQ / condition_topic / key 設計

## 施策候補

- [FAQ document] 第1優先で追加する通常 FAQ 候補
  - `pet`
  - `sauna`
  - `bath`
  - `fireworks`
  - `noise`
  - `local_info`
  - 期待改善指標: no-hit 160 件のうち 29 件前後を Tier1 へ移行
  - 副作用監視: broad FAQ による誤吸着

- [selector / FAQ split] `checkin` / `checkout` の複合質問の扱いを設計する
  - `checkin+checkout` の複合 FAQ を置くか、複数 selected_faq_id を許容するかを決める
  - 期待改善指標: 少なくとも 4 件の no-hit を直接解消
  - 副作用監視: FAQ 粒度の混線

- [derived FAQ] `driving_winter` を次の派生 FAQ 追加対象にする
  - `winter_access` を `driving_winter` family へ正規化
  - 必要なら alias key を複数持たせる
  - 期待改善指標: 冬季運転系 3 件を Tier1 へ移行
  - 副作用監視: `local_info` / `driving_confidence` との誤分類
