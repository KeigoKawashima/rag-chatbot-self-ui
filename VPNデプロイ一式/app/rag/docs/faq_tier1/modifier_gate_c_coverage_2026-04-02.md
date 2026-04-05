# Modifier Gate C Coverage

| group | query | raw main topic | audience modifiers | subject modifiers | condition topic | blocked |
|---|---|---|---|---|---|---|
| child | 赤ちゃんのベビーチェアやベビー食器はありますか？ | kitchen | child | ベビーチェア, ベビー食器 | - | true |
| child | 幼児は無料ですか？ | - | child | - | - | true |
| pet_modifier | 犬以外のペット（猫など）も宿泊できますか？ | pet_accompaniment, pet | - | 猫, 犬以外のペット | - | false |
| pet_modifier | 大型犬でも宿泊可能ですか？ | pet_accompaniment, pet | - | 大型犬 | - | false |
| weather_condition | 天候が悪い雨の日でも室内で体を動かして遊ぶことは可能ですか？ | - | - | - | generic_condition | true |
| weather_condition | 冬場、車で行く際にチェーンやスタッドレスタイヤは必須ですか？ | access_car, winter_access | - | - | generic_condition | true |
| weather_condition | 台風や大雪など悪天候の場合のキャンセル対応はどうなりますか？ | cancel, winter_access | - | - | generic_condition | true |
| transport_condition | 交通機関の欠航や運休時はキャンセル料免除になりますか？ | cancel | - | - | generic_condition | true |
| personal_context | タトゥーがあっても温泉に入れますか？ | bath | - | タトゥー | - | true |
| personal_context | 妊娠中ですがサウナに入れますか？ | sauna | - | - | - | true |
| usage_context | 敷地内でYouTubeなどの動画撮影（商用）をしてもいいですか？ | filming_rule, video_streaming | - | 商用 | - | false |
| pricing_modifier | 1泊あたりの料金ですか？それとも1名あたりですか？ | pricing_basic | - | 1名あたり, 1泊あたり | - | false |
