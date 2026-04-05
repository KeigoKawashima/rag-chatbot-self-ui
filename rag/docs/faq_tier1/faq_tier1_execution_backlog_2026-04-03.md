# FAQ Tier1 Execution Backlog (2026-04-03)

目的:
- 「次はこれ」ではなく、当面の対応スコープを先に一覧化する
- 各項目を `key の問題 / 文面の問題 / 運営確認待ち / 評価` に分けて処理する
- 実装順と判断保留を明示し、作業の往復を減らす

## 0. 運用原則

- Tier1 に閉じるべき query class だけを backlog に入れる
- Tier1 未着地理由は `key の問題` か `文面の問題` に畳む
- canonical modifier が立った query は、対応 derived FAQ が無ければ原則 Tier2
- 運営確認が必要なものは、FAQ に先行反映せず確認候補メモへ送る

## 1. 文面拡張スコープ

既に key が読めており、SoT があるため文面を与えれば Tier1 に乗せられるもの。

### 1-1. 実装済み

- `bbq_food`
- `bbq_fee`
- `pet_fee`
- `pet_food`
- `pet_amenities`
- `kitchen_capacity`
- `sleepwear`
- `whole_building_private`
- `conference_equipment`
- `training_use`
- `emergency_contact`

文面品質メモ:
- 派生FAQとして切った `bbq_food`, `bbq_fee`, `pet_fee`, `pet_food`, `kitchen_capacity` は、通常FAQより結論先行で焦点に近い
- direct FAQ では `pet_amenities`, `whole_building_private`, `emergency_contact`, `training_use` に結論先行の磨き込み余地がある
- 詳細分析:
  - [faq_tier1_wording_and_derived_analysis_2026-04-03.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/faq_tier1_wording_and_derived_analysis_2026-04-03.md)

### 1-2. 次の候補

- `bbq_capacity`
- `bath_capacity`

保留:
- `whiteboard_capacity`
- `workspace`
- `water_cooldown`

## 2. Key 整理スコープ

selector が key を読めていない、または generic topic へ誤置換しやすいもの。

### 2-1. 実装済み

- `#1'-b` generic replace 抑止
  - `pet + fee`
  - `bbq + food`
  - `kitchen + capacity`
- canonical modifier による `modifier_requires_derived_match`
- combined FAQ
  - `checkin_checkout`
  - `checkin_early_checkout_late`

### 2-2. 監視継続

- `whiteboard`
  - 通常 key は接続済み
  - `whiteboard_capacity` の derived key は未FAQ
- `conference_equipment`
  - 新設済み
  - 他設備 broad query への誤吸着がないか監視
- `training_use`
  - 新設済み
  - `workspace` との境界が崩れないか監視

## 3. 運営確認待ちスコープ

固定FAQへ入れる前に、事実確認が必要なもの。

参照:
- [operator_confirmation_candidates_2026-04-03.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/operator_confirmation_candidates_2026-04-03.md)

対象:
- `whiteboard_capacity`
- `workspace`
- `water_cooldown`
- `bath_child`
- `pet_large_dog`
- `pet_amenities`

## 4. 500問評価スコープ

FAQ追加・selector変更の評価は、次の単位で行う。

### 4-1. 事実として見るもの

- FAQ / LLM / blank 件数
- `selected_faq_id`
- `match_layer`
- `reason`
- `heuristic_topic_gate_b.action`
- `resolved_topic_keys`
- `modifier_keys`

### 4-2. 優先確認クラス

- 直近に直した誤置換クラス
  - `pet + fee`
  - `bbq + food`
  - `kitchen + capacity`
- 新規通常FAQ
  - `conference_equipment`
  - `training_use`
  - `emergency_contact`
- 未着地保留
  - `whiteboard_capacity`
  - `workspace`
  - `water_cooldown`

## 5. 実行順

### フェーズ A

- 実装済み差分のコミット整理
- 500問再実行
- 差分分析

### フェーズ B

- 500問ログを見て、`文面の問題` と `key の問題` を再仕分け
- SoT が足りるものだけ文面拡張

### フェーズ C

- 運営確認候補をまとめて確認
- FAQ 化価値を再判定

## 6. 今この瞬間の作業対象

1. 運営確認候補の束ね
2. `bbq_capacity / bath_capacity` を確認候補へ寄せる
3. その後に最新版500問で増分確認
