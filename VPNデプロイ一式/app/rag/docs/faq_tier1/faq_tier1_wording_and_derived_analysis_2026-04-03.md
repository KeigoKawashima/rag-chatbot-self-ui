# FAQ Tier1 Wording / Derived Analysis (2026-04-03)

目的:
- 現行 FAQ 文面が「結論から答える」構造になっているかを確認する
- 通常 FAQ のままでよいものと、derived FAQ に切るべきものを分ける
- 未対応論点が残っている場合、その理由を `文面 / key / 運営確認 / Tier2-Tier3維持` に落とす

参照:
- [faq_gnsn_topic_key_draft.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/faq_tier1/faq_gnsn_topic_key_draft.json)
- [faq_population_batch_2026-04-02T18-40-53-014Z.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/2026-04-02/faq_population_batch_2026-04-02T18-40-53-014Z.json)
- [faq_population_batch_2026-04-02T19-46-16-299Z.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/2026-04-02/faq_population_batch_2026-04-02T19-46-16-299Z.json)

## 1. 事実

- [F1] `bbq` 通常FAQは `BBQ用の食材は宿で用意してもらえますか？` に対して、場所・燃料・食器・食材をまとめて返していた。
  - 根拠ログ: [faq_population_batch_2026-04-02T18-40-53-014Z.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/2026-04-02/faq_population_batch_2026-04-02T18-40-53-014Z.json)
  - 関連責務: `FAQ wording`, `derived FAQ split`

- [F2] `pet` 通常FAQは `ペットの宿泊料金はいくらですか？` に対して、料金に加えて匹数上限や立入範囲まで返していた。
  - 根拠ログ: [faq_population_batch_2026-04-02T18-40-53-014Z.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/2026-04-02/faq_population_batch_2026-04-02T18-40-53-014Z.json)
  - 関連責務: `FAQ wording`, `derived FAQ split`

- [F3] `kitchen` 通常FAQは `食器やカトラリーは最大何名分用意されていますか？` に対して、冷蔵庫や調理器具まで返していた。
  - 根拠ログ: [faq_population_batch_2026-04-02T19-46-16-299Z.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/2026-04-02/faq_population_batch_2026-04-02T19-46-16-299Z.json)
  - 関連責務: `FAQ wording`, `derived FAQ split`

- [F4] 上記 3 件は、現在の catalog では `bbq_food`, `pet_fee`, `kitchen_capacity` の derived FAQ として分離済みであり、文面も modifier 論点に絞っている。
  - 根拠ソース: [faq_gnsn_topic_key_draft.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/faq_tier1/faq_gnsn_topic_key_draft.json)
  - 関連責務: `FAQ catalog`

- [F5] `bbq_food`, `bbq_fee`, `pet_fee`, `pet_food`, `kitchen_capacity`, `checkin_checkout`, `checkin_early_checkout_late` は、現行文面が結論先行かつ query 焦点に近い。
  - 根拠ソース: [faq_gnsn_topic_key_draft.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/faq_tier1/faq_gnsn_topic_key_draft.json)
  - 関連責務: `FAQ wording`

- [F6] `pet_amenities` は事実自体は揃っていたが、従前文面は列挙から始まっており、`あります` の結論が先頭に明示されていなかった。
  - 根拠ソース: 現行 FAQ catalog の更新前文面
  - 関連責務: `FAQ wording`

- [F7] `whole_building_private` は従前文面でも意味は通るが、`完全にプライベートで利用できますか` に対する結論文が先頭に出ていなかった。
  - 根拠ソース: 現行 FAQ catalog の更新前文面
  - 関連責務: `FAQ wording`

- [F8] `conference_equipment`, `training_use`, `emergency_contact`, `sleepwear` は通常FAQとして成立する SoT があり、modifier 依存ではない。
  - 根拠ソース:
    - [faq_gnsn_topic_key_draft.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/faq_tier1/faq_gnsn_topic_key_draft.json)
    - KB chunk `HKN001GNSN-009-D`, `HKN001GNSN-016`, `HKN001GNSN-020-D`
  - 関連責務: `FAQ wording`, `FAQ scope`

## 2. 仮説

- [H1] `modifier` が立つ query は、base FAQ をそのまま返すより derived FAQ に切った方が「結論から答える」構造を保ちやすい。
  - 検証方法: `bbq_food`, `pet_fee`, `kitchen_capacity` の live 回答と、旧 `bbq`, `pet`, `kitchen` の broad 回答を比較する
  - 反証条件: base FAQ の方が情報量・自然さ・意思決定充足性で一貫して上回る
  - 関連責務: `FAQ wording`, `derived FAQ policy`

- [H2] `pet_amenities` や `whole_building_private` のような direct FAQ でも、先頭で結論を言い切るだけで体感品質が上がる。
  - 検証方法: 現行文面と更新前文面を比較し、問い合わせ意図に対する first sentence の適合性を見る
  - 反証条件: 結論先行にしても、冗長化や情報欠落が起きる
  - 関連責務: `FAQ wording`

- [H3] 現時点で未対応として残る論点の多くは、key 認識ではなく SoT 不足か FAQ 化価値の未確定に起因している。
  - 検証方法: backlog 上の残件に対し、canonical key が既に立つか・SoT が十分かを照合する
  - 反証条件: key 自体が立っていない未対応論点が多数残る
  - 関連責務: `FAQ backlog triage`

## 3. 施策候補

- [`FAQ wording`] 結論先行が弱い direct FAQ を先頭文から答える形に寄せる
  - 対象: `pet_amenities`, `whole_building_private`, `emergency_contact`, `training_use`
  - 期待改善指標: first sentence だけで query の主眼に答えていること
  - 副作用監視: 既存 SoT を超えた新作文にならないこと

- [`derived FAQ policy`] `modifier` が立つ query は、base FAQ ではなく derived FAQ 文面を優先する
  - 対象: `bbq_food`, `bbq_fee`, `pet_fee`, `pet_food`, `kitchen_capacity`
  - 期待改善指標: irrelevant detail の混入減少
  - 副作用監視: 派生細分化の過剰増殖

## 4. 現時点の判断

### 4-1. 通常FAQのままでよい

- `conference_equipment`
- `training_use`
- `emergency_contact`
- `sleepwear`
- `whole_building_private`

理由:
- query の主眼が単一で、modifier を切らなくても冗長性が大きくない
- SoT が明確

### 4-2. 派生FAQにすべき

- `bbq_food`
- `bbq_fee`
- `pet_fee`
- `pet_food`
- `kitchen_capacity`

理由:
- base FAQ のままだと query 焦点外の情報が混ざる
- 「結論から答える」構造が崩れやすい

### 4-3. まだ未対応

- `whiteboard_capacity`
  - 理由: key は見えているが SoT が「大型」までで、サイズやマーカー有無を固定FAQで言い切れない
- `workspace`
  - 理由: work 用の机・椅子・作業向け設備の SoT が弱い
- `water_cooldown`
  - 理由: ジェットバスは確認済みだが、水風呂やクールダウン設備の固定回答根拠が不足
- `bbq_capacity`
  - 理由: BBQ 可能人数を固定FAQで言い切る SoT が不足
- `bath_capacity`
  - 理由: 温泉/浴室の同時利用人数を固定FAQで言い切る SoT が不足
- `pet_large_dog`
  - 理由: key は見えるが、大型犬可否の根拠が不足
- `pet_amenities_detail`
  - 理由: `pet_amenities` はFAQ化済みだが、個別備品の数量や細目は SoT 不足

## 5. 結論

- 現行FAQ文面は、derived FAQ に切った論点ではかなりベストマッチ寄りになっている
- 一方で direct FAQ には、まだ「意味は通るが結論先行が弱い」文面が一部残る
- 今の未対応論点は、主に
  - `SoT 不足`
  - `運営確認待ち`
  - `FAQ化価値の保留`
であり、key 認識不足が主因ではない
