# Topic Key Eval

- target: `https://rag.dreseo.com/chat`
- facility: `noel-hakone-gensen`
- in-vocab cases: **18**
- in-vocab match: **15**
- in-vocab mismatch: **3**
- blind spot cases: **2**
- blind spot expected_no_key: **2**
- blind spot unexpected_hit: **0**

## Results

| id | category | final query | expected | settled | source | heuristic | subject_anchor | decision | chunks | result |
|---|---|---|---|---|---|---|---|---|---|---|
| bbq_basic | in_vocab | BBQはできますか？ | bbq | bbq | heuristic_topic_keys[0] | bbq | bbq | answer | HKN001GNSN-008-A, HKN001GNSN-020-C | match |
| bbq_followup_free | in_vocab_followup | 無料？ | bbq | バーベキュー | followup_rewrite.topic | (none) | (none) | answer | HKN001GNSN-037 | mismatch |
| bbq_followup_rain | in_vocab_followup | 雨の日は？ | bbq | (none) | none | (none) | (none) | answer | HKN001GNSN-020-C, HKN001GNSN-008-B | mismatch |
| wifi_basic | in_vocab | Wi-Fiは使えますか？ | wifi | wifi | heuristic_topic_keys[0] | wifi | (none) | answer | HKN001GNSN-010 | match |
| wifi_followup_free | in_vocab_followup | 無料？ | wifi | Wi-Fi | followup_rewrite.topic | (none) | (none) | answer | HKN001GNSN-037 | mismatch |
| taxi_basic | in_vocab | タクシーは呼べますか？ | taxi | taxi | heuristic_topic_keys[0] | taxi | (none) | answer | HKN001GNSN-031 | match |
| cancel_basic | in_vocab | キャンセルポリシーを教えてください。 | cancel | cancel | heuristic_topic_keys[0] | cancel | (none) | answer | HKN001GNSN-003 | match |
| projector_basic | in_vocab | プロジェクターはありますか？ | projector | projector | heuristic_topic_keys[0] | projector | projector | answer | HKN001GNSN-009-A, HKN001GNSN-013 | match |
| kitchen_basic | in_vocab | キッチンの備品を教えてください。 | kitchen | kitchen | heuristic_topic_keys[0] | kitchen | (none) | answer | HKN001GNSN-011 | match |
| bath_basic | in_vocab | お風呂は何個ありますか？ | bath | bath | heuristic_topic_keys[0] | bath | (none) | answer | HKN001GNSN-012-A, HKN001GNSN-017 | match |
| pet_basic | in_vocab | ペットは何匹まで同伴できますか？ | pet | pet | heuristic_topic_keys[0] | pet | pet_accompaniment | answer | HKN001GNSN-014, HKN001GNSN-027 | match |
| checkin_basic | in_vocab | アーリーチェックインはできますか？ | checkin | checkin | heuristic_topic_keys[0] | checkin | checkin | answer | HKN001GNSN-023, HKN001GNSN-002, HKN001GNSN-024 | match |
| checkout_basic | in_vocab | レイトチェックアウトはできますか？ | checkout | checkout | heuristic_topic_keys[0] | checkout | checkout | answer | HKN001GNSN-025, HKN001GNSN-023, HKN001GNSN-002 | match |
| local_info_basic | in_vocab | コンビニは近い？ | local_info | local_info | heuristic_topic_keys[0] | local_info | (none) | answer | HKN001GNSN-019-A | match |
| winter_basic | in_vocab | 雪の日でも行けますか？ | winter_access | winter_access | heuristic_topic_keys[0] | winter_access | (none) | answer | HKN001GNSN-028, HKN001GNSN-031 | match |
| smoke_basic | in_vocab | 喫煙できますか？ | smoke | smoke | heuristic_topic_keys[0] | smoke | (none) | answer | HKN001GNSN-020-A, HKN001GNSN-020-C | match |
| noise_basic | in_vocab | 夜に騒いでも大丈夫？ | noise | noise | heuristic_topic_keys[0] | noise | (none) | answer | HKN001GNSN-020-E, HKN001GNSN-020-C | match |
| sauna_basic | in_vocab | サウナはありますか？ | sauna | sauna | heuristic_topic_keys[0] | sauna | sauna | answer | HKN001GNSN-018, HKN001GNSN-020-C | match |
| parking_blindspot | blind_spot | 駐車場は何台？ | (none) | (none) | none | (none) | parking_vehicle | answer | HKN001GNSN-004-B | expected_no_key |
| walking_access_blindspot | blind_spot | 最寄り駅から徒歩圏内ですか？ | (none) | (none) | none | (none) | (none) | answer | HKN001GNSN-031, HKN001GNSN-004-A | expected_no_key |

## Mismatches

- `bbq_followup_free`: expected=`bbq`, settled=`バーベキュー`, normalized=`バーベキューの利用は無料ですか？`
- `bbq_followup_rain`: expected=`bbq`, settled=`(none)`, normalized=`雨の日は？`
- `wifi_followup_free`: expected=`wifi`, settled=`Wi-Fi`, normalized=`Wi-Fiは無料ですか？`

## Notes

- settled topic precedence: `followup_rewrite.topic > rewrite_scope.topic > heuristic_topic_keys[0]`
- blind spot means current `topic_keys.json` does not define a stable key for that class; no-key is not counted as mismatch there.
