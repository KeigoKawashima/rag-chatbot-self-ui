# FAQ Main Topic Key Ownership

## 目的

- 通常質問向けの FAQ について、`query_topic_keys[]` の所有先を固定する
- 1 FAQ が複数 key を持つことは許容する
- 同じ key を複数 FAQ が持つことは禁止する

## Key Ownership

| key | owner faq_id | note |
|---|---|---|
| `checkin` | `checkin` | 通常チェックイン時刻案内 |
| `checkin_time` | `checkin` | FAQ 主体の補助 key |
| `checkin_early` | `checkin_early` | アーリーチェックイン可否 |
| `early_checkin` | `checkin_early` | FAQ 主体の補助 key |
| `checkout` | `checkout` | 通常チェックアウト時刻案内 |
| `checkout_time` | `checkout` | FAQ 主体の補助 key |
| `checkout_late` | `checkout_late` | レイトチェックアウト可否 |
| `late_checkout` | `checkout_late` | FAQ 主体の補助 key |
| `receipt` | `receipt` | 既存 heuristic と直接整合 |
| `invoice` | `receipt` | FAQ 主体の補助 key |
| `receipt_issue` | `receipt` | FAQ 主体の補助 key |
| `coupon` | `coupon` | FAQ 主体の canonical key |
| `discount_coupon` | `coupon` | FAQ 主体の補助 key |
| `promo_code` | `coupon` | FAQ 主体の補助 key |
| `wifi` | `wifi` | 既存 heuristic と直接整合 |
| `kitchen` | `kitchen` | 既存 heuristic と直接整合 |
| `kitchen_access` | `kitchen` | FAQ 主体の補助 key |
| `id_card` | `id_card_requirement` | 既存 heuristic と直接整合 |
| `identity_verification` | `id_card_requirement` | FAQ 主体の補助 key |
| `guest_info_submission` | `id_card_requirement` | FAQ 主体の補助 key |
| `smoke` | `smoking_rule` | 既存 heuristic と直接整合 |
| `smoking` | `smoking_rule` | FAQ 主体の補助 key |
| `laundry` | `laundry` | 既存 heuristic と直接整合 |
| `laundry_machine` | `laundry` | FAQ 主体の補助 key |
| `cancel` | `cancel_policy` | 既存 heuristic と直接整合 |
| `cancel_policy` | `cancel_policy` | FAQ 主体の canonical key |
| `cancel_fee` | `cancel_policy` | 通常質問の表現吸収用 |
| `cancellation_timing` | `cancel_policy` | 「いつから発生」系の吸収用 |
| `meal_service` | `meal_service` | FAQ 主体の canonical key |
| `meal` | `meal_service` | 上位トピック |
| `food` | `meal_service` | 上位トピック |
| `breakfast` | `meal_service` | 朝食系を同一回答へ統合 |
| `dinner` | `meal_service` | 夕食系を同一回答へ統合 |
| `food_carry_in` | `meal_service` | 食材持ち込み系を同一回答へ統合 |
| `projector` | `projector` | 既存 heuristic と直接整合 |
| `projection` | `projector` | FAQ 側の補助 key |
| `taxi` | `transport_taxi` | 既存 heuristic と直接整合 |
| `transport_pickup` | `transport_taxi` | 送迎系を統合して扱う |
| `pickup_service` | `transport_taxi` | 送迎 phrasing の補助 key |
| `station_transport` | `transport_taxi` | 駅からの移動手段を含む補助 key |

## Facts

- `[F1]` 現時点の通常質問向け FAQ 15件では、`query_topic_keys[]` の重複はない。
- `[F2]` `checkin / checkin_early / checkout / checkout_late / receipt / wifi / kitchen / id_card / smoke / laundry / cancel / projector / taxi` は現行 heuristic topic と直接整合する。
- `[F3]` `coupon / meal_service` 系と `transport_pickup` 系は、現時点では heuristic topic ではなく selector 側で扱う前提である。

## 解釈

- `query_topic_keys[]` は FAQ answer を閉じる単位から逆算して定義する。
- `meal_service` のように heuristic にない key を持つこと自体は問題ない。
- 重要なのは、FAQ selector が最終的に **一意の owner faq_id** を返せること。

## 次

1. selector の入力を `derived_main_topic_keys[]` として定義する
2. `derived_main_topic_keys[] ∩ query_topic_keys[]` で一意に FAQ が決まる最小仕様を切る
3. no-hit は Tier2 RAG に回し、FAQ 拡張候補として Web アプリに送る
