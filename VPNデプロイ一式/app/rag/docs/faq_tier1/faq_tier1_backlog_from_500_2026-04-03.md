# FAQ Tier1 Backlog From 500 Runs (2026-04-03)

対象ログ:
- `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/2026-04-02/faq_population_batch_2026-04-02T18-40-53-014Z.json`
- `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/2026-04-02/faq_population_batch_2026-04-02T19-46-16-299Z.json`

## 目的

500問ログ上の未着地論点を、現時点の運用前提に合わせて次の4分類へ切る。

1. `文面追加でFAQ化できる`
2. `key追加で既存文面に閉じられる`
3. `運営確認後に文面追加できる`
4. `Tier2/Tier3維持でよい`

注記:
- ここでは「本来 Tier1 で閉じるべき query class」を対象にする
- 2026-04-03 時点で既に修正済みの論点は backlog から除外する

## 事実

- 最新500問ログ上の未着地は `377件` ある
- ただしその大半は FAQ 対象ではなく、RAG/Tier2/Tier3 に残すべき論点である
- 2026-04-03 時点で、以下はログ時点では未着地でも、現在の実装では既に解消済みである
  - `emergency_contact`
  - `air_conditioning`
  - `whiteboard`
  - `checkin_checkout`
  - `checkin_early_checkout_late`
  - `bbq_food`
  - `pet_fee`
  - `kitchen_capacity`
  - `conference_equipment`
  - `training_use`
- よって、現在の backlog は「ログ上で未着地だったもの全て」ではなく、「現在も未整理な query class」だけを見るべきである

## 1. 文面追加でFAQ化できる論点

キーや derived key の読みは概ね成立しており、残件は文面を切るかどうかの判断に寄っているもの。

### 1-1. 反映済み

- `bbq_fee`
- `pet_food`
- `pet_amenities`
- `sleepwear`
- `whole_building_private`

### 1-2. 現在の残件

- なし
- 文面追加だけで今すぐ FAQ 化できる高ROI論点は、現時点では概ね処理済み

## 2. 運営確認後に文面追加できる論点

### 2-1. 高ROI

- `bbq_capacity`
  - 例: `BBQグリルは何台ありますか？どのような種類ですか？`
  - 理由:
    - 種類は SoT あり
    - 台数は未確認

- `bath_capacity`
  - 例: `お風呂は大人数で一度に入れる広さですか？`
  - 理由:
    - 浴槽数は SoT あり
    - 容量は未確認

### 2-2. 詳細は確認候補メモへ集約

- `whiteboard_capacity`
- `workspace`
- `water_cooldown`
- `bath_child`
- `pet_large_dog`
- `pet_amenities_detail`
- `television`
- `elevator`
- `coffee_maker`
- `humidifier_air_purifier`
- `first_aid`
- `skincare_bath_amenities`
- `luggage_and_delivery_child`
- `sterilizer_set`
- `child_bathroom_support`

参照:
- `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/operator_confirmation_candidates_2026-04-03.md`

## 3. key追加で既存文面に閉じられる論点

文面の新規作成より、既存FAQや既存文面への接続整理で閉じられるもの。

- `企業研修利用実績`
  - 例: `企業研修での利用実績はありますか？`
  - 観測:
    - `main = ["企業研修利用実績"]`
    - `reason = "no_topic_key_match"`
  - 判断:
    - 現在の `training_use` へ寄せる key 正規化で閉じられる

- `ホワイトボード・付箋`
  - 例: `ホワイトボードや付箋などの備品はありますか？`
  - 観測:
    - `selected_faq_id = multipurpose_room`
  - 判断:
    - `whiteboard` / `conference_equipment` / `multipurpose_room` の接続整理で閉じる余地がある

- `checkin + checkout`
  - 例: `チェックイン・チェックアウトの時間を教えてください。`
  - 観測:
    - `main = ["checkin", "checkout"]`
    - `reason = "ambiguous_topic_key_match"`
  - 判断:
    - 既に `checkin_checkout` を実装済み
    - 今後同クラスが残る場合は selector 側 key 整理の問題として扱う

- `checkin_early + checkout_late`
  - 例: `アーリーチェックインやレイトチェックアウトは可能ですか？追加料金は？`
  - 観測:
    - `main = ["checkin_early", "checkout_late"]`
    - `reason = "ambiguous_topic_key_match"`
  - 判断:
    - 既に `checkin_early_checkout_late` 実装済み
    - 同クラス再発時は key 正規化の監視対象

## 4. Tier2/Tier3維持でよい論点

Tier1 backlog へ入れず、RAG/Tier2/Tier3 で扱うのが妥当なもの。

### 4-1. 主観・相性・印象評価

- `温泉から景色（パノラマビュー）は見えますか？`
- `浴室から景色は見えますか？`
- `リビングに全員で座れるスペースはありますか？`
- `寝室を真っ暗にできる遮光カーテンですか？`

### 4-2. 強い条件付き運用判断

- `温泉は24時間いつでも入れますか？`
- `タトゥーがあっても温泉に入れますか？`
- `源泉かけ流しとのことですが、加水・加温はしていますか？`
- `ロウリュ（蒸気発生）は自分で行えますか？`
- `サウナ用のアロマオイルなどの持ち込みは可能ですか？`
- `冬場の積雪状況や、路面の凍結はありますか？`
- `別荘地の中の道は急な坂道ですか？冬場の凍結は大丈夫ですか？`

### 4-3. 比較・価格最適化・チャネル依存

- `1泊あたりの料金ですか？それとも1名あたりですか？`
- `ハイシーズン（GW・お盆・年末年始）の料金はいくらですか？`
- `大型車やマイクロバスは駐車できますか？`
- `カーナビの目的地設定は住所で正しく表示されますか？`

### 4-4. 周辺おすすめ・おすすめ案内

- `周辺観光地の割引券などは置いていますか？`
- `近くにおすすめの飲食店はありますか？`
- `庭やテラスはありますか？`

### 4-5. 複合で一部未確認を含むもの

- `赤ちゃんのベビーチェアやベビー食器はありますか？`
  - 既知部分は FAQ/Tier2 handoff
  - 未確認部分は `ベビーチェア`
- `プロジェクターやスクリーン、音響設備はありますか？`
  - 既知部分は FAQ/Tier2 handoff
  - 未確認部分は `音響設備`

## 5. この整理から言えること

- 現時点での FAQ backlog は、実質的に
  - `運営確認待ち`
  - `Tier2/Tier3維持`
  が中心になっている
- 文面だけで今すぐ足せる高ROI論点はかなり処理済み
- 2026-04-03 時点では、
  - `bbq_food`
  - `pet_fee`
  - `kitchen_capacity`
  - `bbq_fee`
  - `pet_food`
  - `pet_amenities`
  - `sleepwear`
  - `whole_building_private`
  - `checkin_checkout`
  - `checkin_early_checkout_late`
  - `emergency_contact`
  - `conference_equipment`
  - `training_use`
  まで進み、selector/key 整理の一次ボトルネックはかなり解消している

## 仮説

- `[H1]` 今後の FAQ 拡張効率は、key 整理より `derived FAQ の文面切り` と `運営確認の回収` に依存する
  - 検証方法: `bbq_fee / bbq_capacity / bath_capacity / pet_food` を追加して 500問再実行し FAQ hit 増分を見る
  - 反証条件: 追加しても `selected_faq_id` が立たない
  - 関連責務: `FAQ document design`, `derived FAQ policy`

- `[H2]` `workspace / water_cooldown / whiteboard_capacity` は、運営確認が入れば Tier1 候補へ昇格できる
  - 検証方法: 運営確認後に固定文を作り、同じ query class を spot check する
  - 反証条件: 運営確認後も query の主眼が一貫せず Tier2 handoff の方が自然
  - 関連責務: `operator review`, `FAQ document design`

## 施策候補

- `[FAQ document design]` `bbq_fee / bbq_capacity / bath_capacity / pet_food` を次の文面追加候補として扱う
  - 期待改善指標: derived key 既読クラスの Tier1 hit 増加
  - 副作用監視: 親FAQの冗長文面をそのまま流用しないこと

- `[operator review]` `whiteboard_capacity / workspace / water_cooldown / bath_child / pet_large_dog / pet_amenities` をまとめて確認する
  - 期待改善指標: SoT 不足による Tier2 残件の縮小
  - 副作用監視: 低頻度・低ROI論点を過剰に FAQ 化しないこと

- `[Tier2 policy]` 主観・比較・条件依存の強い論点は FAQ backlog へ混ぜず Tier2/Tier3 維持を原則とする
  - 期待改善指標: FAQ backlog の純度維持
  - 副作用監視: 実は頻出の FAQ-shaped query class を見落とさないこと
