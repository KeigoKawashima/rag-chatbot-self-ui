# FAQ Tier1 Cross Audit (2026-04-03)

目的:
- catalog 全体に対して、結論先行の文面になっているかを横断点検する
- 通常FAQのままでよいものと、derived FAQ に切るべきものを整理する
- 未対応論点の残り方を明示する

参照:
- [faq_gnsn_topic_key_draft.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/faq_tier1/faq_gnsn_topic_key_draft.json)
- [faq_tier1_wording_and_derived_analysis_2026-04-03.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/faq_tier1_wording_and_derived_analysis_2026-04-03.md)

## 1. 事実

- [F1] direct FAQ のうち、結論先行が弱かったものは主に `coupon`, `whiteboard`, `conference_equipment`, `access_bus`, `room_layout`, `guest_capacity`, `bath_private`, `payment`, `multipurpose_room`, `pet_amenities` だった。
  - 根拠: catalog 全件走査
  - 関連責務: `FAQ wording`

- [F2] そのうち query の主眼を 1 文目で言い切れるものは、事実を増やさず文面整理だけで改善できる。
  - 例:
    - `ホワイトボードはございます`
    - `バス停からは徒歩約25分です`
    - `最大20名までご宿泊いただけます`
  - 根拠: catalog 既存文面と SoT
  - 関連責務: `FAQ wording`

- [F3] `bbq_food`, `bbq_fee`, `pet_fee`, `pet_food`, `kitchen_capacity` は、通常FAQで返すと焦点外情報を混ぜやすいため、derived FAQ で分離した方が自然である。
  - 根拠: 旧ログと現行 catalog の比較
  - 関連責務: `derived FAQ policy`

- [F4] `conference_equipment`, `training_use`, `emergency_contact`, `sleepwear`, `whole_building_private`, `room_layout`, `guest_capacity`, `payment` は、通常FAQのままで主眼が単一であり、derived 化の必要は薄い。
  - 根拠: catalog 文面と query scope
  - 関連責務: `FAQ scope`

- [F5] 未対応論点は、引き続き主に `SoT不足 / 運営確認待ち / FAQ化価値保留` に寄っている。
  - 代表:
    - `whiteboard_capacity`
    - `workspace`
    - `water_cooldown`
    - `bbq_capacity`
    - `bath_capacity`
    - `pet_large_dog`
  - 根拠: execution backlog と operator confirmation candidates
  - 関連責務: `backlog triage`

## 2. 仮説

- [H1] direct FAQ の品質問題は、現段階では key より wording の比重が大きい。
  - 検証方法: 結論先行へ修正した direct FAQ を live で spot check する
  - 反証条件: wording を直しても query 満足度に改善が見られない
  - 関連責務: `FAQ wording`

- [H2] 通常FAQか derived FAQかの線引きは、「modifier が立つか」だけでなく「通常FAQに焦点外情報が流入するか」で判断するのが妥当である。
  - 検証方法: `pet_fee`, `bbq_food`, `kitchen_capacity` と同型 query を追加で比較する
  - 反証条件: base FAQ の方が一貫して自然
  - 関連責務: `derived FAQ policy`

## 3. 施策候補

- [`FAQ wording`] direct FAQ の 1 文目を結論先行へ寄せる
  - 対象: `coupon`, `whiteboard`, `conference_equipment`, `access_bus`, `room_layout`, `guest_capacity`, `bath_private`, `payment`, `multipurpose_room`, `pet_amenities`
  - 期待改善指標: 1 文目だけで query の主眼に答えていること
  - 副作用監視: 事実の増殖

- [`derived FAQ policy`] 焦点外情報が流入する通常FAQは derived FAQ に切る
  - 対象: `bbq_food`, `bbq_fee`, `pet_fee`, `pet_food`, `kitchen_capacity`
  - 期待改善指標: irrelevant detail の抑制
  - 副作用監視: 派生FAQの過剰増殖

## 4. 現時点の整理

### 4-1. 通常FAQのままでよい

- `conference_equipment`
- `training_use`
- `emergency_contact`
- `sleepwear`
- `whole_building_private`
- `room_layout`
- `guest_capacity`
- `payment`
- `whiteboard`
- `coupon`

### 4-2. 派生FAQにすべき

- `bbq_food`
- `bbq_fee`
- `pet_fee`
- `pet_food`
- `kitchen_capacity`

### 4-3. 未対応

- `whiteboard_capacity`
- `workspace`
- `water_cooldown`
- `bbq_capacity`
- `bath_capacity`
- `pet_large_dog`

理由:
- key は概ね見えている
- ただし SoT 不足か運営確認待ちのため、今は FAQ 化しない
