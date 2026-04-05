# pricing / guest_capacity derived triage 2026-04-02

## 事実

- [P1] `pricing_basic` と `guest_capacity` の通常FAQはすでに Tier1 に載っている。
  - 根拠:
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/faq_tier1/faq_gnsn_topic_key_draft.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/faq_tier1/faq_gnsn_topic_key_draft.json)
  - 関連責務: `faq coverage`

- [P2] 500問ログでは、`1泊あたりの料金ですか？それとも1名あたりですか？` は LLM 回答になっているが、KB / 元CSV にそのまま固定文面の SoT はない。
  - 根拠:
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv)
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl)
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集 - GNSN.csv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集%20-%20GNSN.csv)
  - 関連責務: `faq wording source`

- [P3] `子供料金はありますか？` と `子供の宿泊料金は大人と同じですか？何歳から料金がかかりますか？` は、現在 LLM 回答だが、SoT は `3歳未満無料 / 定員に含む` として存在する。
  - 根拠:
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv)
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集 - GNSN.csv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集%20-%20GNSN.csv)
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl)
  - 関連責務: `faq coverage`

- [P4] `11名以上で1名追加ごとに1万円` は SoT がある。
  - 根拠:
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集 - GNSN.csv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集%20-%20GNSN.csv)
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集 - GNSN_merged.csv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集%20-%20GNSN_merged.csv)
    - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl)
  - 関連責務: `derived key generation`

## 仮説

- [H1] `child_pricing` は `{main}_{modifier}_{null}` の完成キーで安全に閉じられる。
  - 検証方法:
    - `pricing_basic + child`
    - `guest_capacity + child`
    で `child_pricing` が選ばれるか precheck 回帰を見る
  - 反証条件:
    - child 系 query が無料条件を伴わないのに `child_free` へ誤吸着する
  - 関連責務: `faq selector`

- [H2] `pricing_unit` は SoT が弱いので、今は FAQ 化せずに保留した方が安全である。
  - 検証方法:
    - 運営確認または確定ソースが見つかるまで FAQ に追加しない
  - 反証条件:
    - 公式ソースか運営確認で `1泊単位` が確定する
  - 関連責務: `faq wording source`

- [H3] `11名以上` は broad な通常FAQに混ぜず、subject modifier として限定的に FAQ 化する方が安全である。
  - 検証方法:
    - `guest_count_change + 11名以上`
    で `guest_count_change_eleven_plus` が選ばれるか precheck 回帰を見る
  - 反証条件:
    - 通常の `guest_count_change` query まで `11_plus` に誤吸着する
  - 関連責務: `faq selector`

## 施策候補

- [faq selector] `child_pricing` を derived FAQ として追加する / child 系料金 query の Tier1 hit 増加 / `child_free` との誤吸着監視

- [faq selector] `guest_count_change_eleven_plus` を derived FAQ として追加する / `11名以上` 系追加料金 query の Tier1 hit 増加 / `guest_count_change` 通常FAQへの誤吸着監視
