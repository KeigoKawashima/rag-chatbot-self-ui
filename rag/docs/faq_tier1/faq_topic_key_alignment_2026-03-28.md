# FAQ Topic Key Alignment

## 目的

- FAQ レコード側にも `query_topic_keys` を持たせる
- その key 群が、現在の query-derived signal とどこまで整合するかを先に確認する
- 現時点で揃うものと、自然言語プローブ selector が必要なものを分ける
- ただし **同じ key を複数 FAQ に持たせない**。key の所有先は必ず 1 FAQ に閉じる。

## 最小スキーマ

- `faq_id`
- `query_topic_keys[]`
- `governing_source_type`
- `domain_relevance`
- `conditional_mode`
- `alignment_status`
- `source_priority`
- `merged_question_scope`
- `answer`

レコード本体:
- [faq_gnsn_topic_key_draft.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/faq_tier1/faq_gnsn_topic_key_draft.json)

key 所有表:
- [faq_main_topic_key_ownership_2026-03-28.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/faq_main_topic_key_ownership_2026-03-28.md)

## Facts

- `[F1]` `キャンセルポリシーを教えてください` は現行 `detectTopicKeys()` で `["cancel"]` が返る。
- `[F2]` `チェックインは何時ですか？` は現行 `detectTopicKeys()` で `["checkin"]` が返る。
- `[F3]` `アーリーチェックインはできますか？` は現行 `detectTopicKeys()` で `["checkin_early"]` が返る。
- `[F4]` `チェックアウトは何時ですか？` は現行 `detectTopicKeys()` で `["checkout"]` が返る。
- `[F5]` `レイトチェックアウトはできますか？` は現行 `detectTopicKeys()` で `["checkout_late"]` が返る。
- `[F6]` `プロジェクターはありますか？` は現行 `detectTopicKeys()` で `["projector"]` が返る。
- `[F7]` `タクシーは呼べますか？` は現行 `detectTopicKeys()` で `["taxi"]` が返る。
- `[F8]` `Wi-Fiはありますか？` は現行 `detectTopicKeys()` で `["wifi"]` が返る。
- `[F9]` `キッチンは使えますか？` は現行 `detectTopicKeys()` で `["kitchen"]` が返る。
- `[F10]` `本人確認書類の提出は必要ですか？` は現行 `detectTopicKeys()` で `["id_card"]` が返る。
- `[F11]` `喫煙できますか？` は現行 `detectTopicKeys()` で `["smoke"]` が返る。
- `[F12]` `洗濯機はありますか？` は現行 `detectTopicKeys()` で `["laundry"]` が返る。
- `[F13]` `領収書は発行できますか？` は現行 `detectTopicKeys()` で `["receipt"]` が返る。
- `[F14]` `クーポンはありますか？` は現行 `detectTopicKeys()` で `[]` になる。
- `[F15]` `送迎サービスはありますか？` は現行 `detectTopicKeys()` で `[]` になる。
- `[F16]` `食事は出ますか？` は現行 `detectTopicKeys()` で `[]` になる。

## 現時点の判定

| faq_id | query_topic_keys | status | 判定 |
|---|---|---|---|
| `checkin` | `checkin`, `checkin_time` | `direct_heuristic_ok` | 通常チェックイン時刻案内は現行 heuristic と直接整合する。 |
| `checkin_early` | `checkin_early`, `early_checkin` | `direct_heuristic_ok` | アーリーチェックイン可否は `checkin` から分離した key で直接整合する。 |
| `checkout` | `checkout`, `checkout_time` | `direct_heuristic_ok` | 通常チェックアウト時刻案内は現行 heuristic と直接整合する。 |
| `checkout_late` | `checkout_late`, `late_checkout` | `direct_heuristic_ok` | レイトチェックアウト可否は `checkout` から分離した key で直接整合する。 |
| `receipt` | `receipt`, `invoice`, `receipt_issue` | `direct_heuristic_ok` | `領収書` phrasing は現行 heuristic と直接整合する。 |
| `coupon` | `coupon`, `discount_coupon`, `promo_code` | `probe_needed` | 現行 heuristic に相当 key がない。自然言語プローブ側または後段正規化で拾う前提にする。 |
| `wifi` | `wifi` | `direct_heuristic_ok` | 現行 heuristic と直接整合する。 |
| `kitchen` | `kitchen`, `kitchen_access` | `direct_heuristic_ok` | `キッチン` phrasing は現行 heuristic と直接整合する。 |
| `id_card_requirement` | `id_card`, `identity_verification`, `guest_info_submission` | `direct_heuristic_ok` | `本人確認 / 宿泊者情報` phrasing は現行 heuristic と直接整合する。 |
| `smoking_rule` | `smoke`, `smoking` | `direct_heuristic_ok` | `喫煙 / タバコ` phrasing は現行 heuristic と直接整合する。 |
| `laundry` | `laundry`, `laundry_machine` | `direct_heuristic_ok` | `洗濯` phrasing は現行 heuristic と直接整合する。 |
| `cancel_policy` | `cancel` | `direct_heuristic_ok` | 現行 heuristic と直接整合する。 |
| `projector` | `projector` | `direct_heuristic_ok` | 現行 heuristic と直接整合する。 |
| `transport_taxi` | `taxi`, `transport_pickup` | `partial_heuristic_ok` | `タクシー` phrasing は直接整合。`送迎サービス` phrasing は現時点では heuristic 非対応なので probe selector が必要。 |
| `meal_service` | `meal_service`, `meal`, `food` | `probe_needed` | 現行 heuristic に相当 key がない。自然言語プローブ側で拾う前提にする。 |

## 未反映の固定回答

- `クーポンはありますか？`

理由:
- `coupon` は現行 cheap path で key が立たない
- fixed answer 自体はあるが、接続は現時点では `probe_needed`

## 解釈

- 現時点で FAQ 側 `query_topic_keys` を持たせること自体は問題ない。
- 1 FAQ が複数 key を吸収するのは許容する。
- ただし、同じ key を複数 FAQ が持つと selector が破綻するため禁止する。
- したがって、FAQ 実装前に `key ownership` を固定しておく必要がある。
- 現行 key と直接揃うものはそのまま使い、揃わないものは `probe_needed` として保留するのがよい。

## 次

1. `meal_service` のような `probe_needed` をどう selector で拾うか決める
2. `transport_taxi` のような `partial_heuristic_ok` を、`query_topic_keys + primary_goal` の組み合わせで吸収する
3. その上で、Web アプリ上に FAQ topic key 候補の検証ビューを作る
