# bath / sauna triage 2026-04-02

## 事実

- [B1] 500問ログでは `bath / sauna` 系 query が `44件` ある。
  - 根拠ログ: [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv)
  - 関連責務: `faq coverage`

- [B2] 既存の通常FAQで安定して拾えているのは、`bath` の基本情報と `sauna` の有無までである。
  - 例:
    - `温泉は天然温泉ですか？泉質を教えてください。` -> FAQ
    - `源泉かけ流しですか？循環ですか？` -> FAQ
    - `サウナはありますか？` -> FAQ
  - 根拠ログ: 同上
  - 関連責務: `faq coverage`

- [B3] `ジェットバス`, `サウナ定員`, `サウナ料金` は現行では FAQ ではなく Tier2/LLM で答えている。
  - 例:
    - `ジェットバスはサウナの隣にありますか？屋外ですか？`
    - `サウナは何名くらい同時に入れますか？`
    - `サウナ利用に別途料金はかかりますか？`
  - 根拠ログ: [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_batch_2026-04-01T11-45-23-868Z.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_batch_2026-04-01T11-45-23-868Z.json)
  - 関連責務: `faq coverage`

- [B4] `ジェットバスはありますか？` の文面ソースは既存 CSV に存在する。
  - 根拠ソース:
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集 - GNSN.csv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集%20-%20GNSN.csv)
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集 - GNSN_merged.csv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集%20-%20GNSN_merged.csv)
  - 関連責務: `faq wording source`

- [B5] `サウナ定員`, `サウナ料金` は既存 CSV にそのままの固定文面はないが、SoT となる事実は KB に存在する。
  - `1Fバレルサウナは6名まで利用可能`
  - `1F設備は宿泊料金に含まれる`
  - `宿泊料金には施設設備利用が含まれる`
  - 根拠ソース:
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl)
  - 関連責務: `faq wording source`

- [B6] `24時間利用可否` と `ロウリュ` は現時点で通常FAQに上げるには危険である。
  - `温泉は24時間いつでも入れますか？` は 500問ログ上で LLM が言い切っているが、FAQ 文面では閉じていない
  - `ロウリュ（蒸気発生）は自分で行えますか？` は FAQ miss 後に未確認へ落ちている
  - 根拠ログ: [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv)
  - 関連責務: `faq scope control`

- [B7] `bath_effects` と `bath_private` は SoT があり、通常 FAQ として追加可能である。
  - `温泉の効能`:
    - `二ノ平温泉`
    - `100%源泉`
    - `美肌効果で知られる`
    - `湯の花が見られる場合あり`
  - `温泉は完全プライベート`:
    - `一棟貸し宿泊施設`
    - `1Fと2Fに浴室が各1つ`
    - `宿泊者のみで利用`
  - 根拠ソース:
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl)
  - 関連責務: `faq coverage`

- [B8] `タトゥー`, `屋内/露天`, `飲泉`, `メタケイ酸数値`, `清掃時間`, `加水ルール`, `お湯停止時の対処`, `アロマオイル持込`, `高温サウナが苦手` は、現時点で固定FAQにする SoT が不足している。
  - 根拠:
    - 500問ログでは LLM 回答のまま
    - FAQソース CSV / KB に固定文で言い切れる根拠が見当たらない
  - 根拠ログ:
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv)
  - 関連責務: `faq scope control`

## 仮説

- [H1] `ジェットバス`, `サウナ定員`, `サウナ料金` は通常FAQとして追加しても、射程過剰より FAQ 安定化の効果が大きい。
  - 検証方法:
    - `jet_bath`, `sauna_capacity`, `sauna_fee` を catalog / anchor / topic key に追加し、selector precheck 回帰で hit を確認する
    - 次回 500問回帰で FAQ hit の増加と LLM からの置換件数を見る
  - 反証条件:
    - specific key 追加で `sauna` / `sauna_usage` との曖昧一致が増え、FAQ hit が安定しない
  - 関連責務: `faq selector`

- [H2] `24時間利用可否` と `ロウリュ` は、今は通常FAQではなく Tier2/派生候補として残すべきである。
  - 検証方法:
    - `hot_spring_usage` と `sauna_usage` の partial handoff を次回 live で観測する
  - 反証条件:
    - 運営確認や新 SoT により、通常FAQとして閉じられる固定文面が成立する
  - 関連責務: `faq scope control`

- [H3] `温泉効能` と `完全プライベート利用` は、通常 FAQ として追加しても射程過剰になりにくい。
  - 検証方法:
    - `bath_effects`, `bath_private` を selector precheck 回帰で hit させる
    - 次回 500問回帰で FAQ hit の増加を見る
  - 反証条件:
    - `bath` 基本FAQと競合し、specific key へ落ちなくなる
  - 関連責務: `faq selector`

## 施策候補

- [faq selector] `jet_bath`, `sauna_capacity`, `sauna_fee` を通常FAQとして追加する / FAQ hit 増加 / `sauna_usage` との曖昧一致監視

- [faq scope control] `sauna_usage` から `ジェットバス` と `定員` を外し、`利用時間・水着・ロウリュ` に責務を絞る / `direct_faq_fit=false` の減少 / `sauna_usage` の射程不足・過剰の両監視

- [faq selector] `bath_effects`, `bath_private` を通常FAQとして追加する / FAQ hit 増加 / `bath` 基本FAQとの競合監視

- [faq scope control] `タトゥー`, `屋内/露天`, `飲泉`, `清掃時間`, `加水ルール`, `アロマオイル持込` などは現時点では FAQ 化せず Tier2/Tier3 に残す / SoT 不足の固定文誤答防止 / 500問での残存件数監視
