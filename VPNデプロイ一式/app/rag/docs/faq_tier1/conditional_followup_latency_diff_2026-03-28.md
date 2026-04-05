# Conditional Follow-up Latency Diff

- target: `https://rag.dreseo.com/chat`
- facility: `noel-hakone-gensen`
- protocol: same benchmark scenarios before/after minimal implementation
- passes per scenario: `1`

## Summary

| id | before elapsed ms | after elapsed ms | delta ms | before normalized query | after normalized query |
|---|---:|---:|---:|---|---|
| `single_bbq_explicit` | 7856 | 6967 | -889 | `BBQはできますか？` | `BBQはできますか？` |
| `single_wifi_explicit` | 6674 | 7062 | +388 | `Wi-Fiは使えますか？` | `Wi-Fiは使えますか？` |
| `followup_bbq_free` | 7551 | 6487 | -1064 | `バーベキューの利用は無料ですか？` | `BBQの利用は無料ですか？` |
| `followup_bbq_rain_short` | 7187 | 5809 | -1378 | `雨の日は？` | `BBQは雨の日でもできますか？` |
| `followup_bbq_rain_long` | 6318 | 5564 | -754 | `BBQを雨の日に行う際の注意点は何ですか？` | `雨の日のバーベキューで気をつけることはありますか？` |
| `followup_wifi_free` | 6253 | 7018 | +765 | `Wi-Fiは無料ですか？` | `Wi-Fiは無料ですか？` |

## Facts

- `[F1]` `followup_bbq_rain_short` は before では `rewrite_scope=followup` なのに `normalized_query=雨の日は？` のままで、`followup_topic` も空だった。after では `normalized_query=BBQは雨の日でもできますか？`、`followup_topic=bbq` になった。
- `[F2]` `followup_bbq_rain_short` の total latency は `7187ms -> 5809ms` で `-1378ms`。
- `[F3]` `followup_bbq_rain_short` の normalization latency は `4282ms -> 3041ms` で `-1241ms`。
- `[F4]` `followup_bbq_free` は before/after ともに復元成功。after でも破壊されていない。
- `[F5]` `single_*` の単発質問では normalized query の意味は変わっていない。
- `[F6]` `followup_wifi_free` は query 自体は同じだが、今回の最小実装の直接対象ではないため total latency は改善していない。

## Interpretation

- 今回の最小実装は、`雨の日は？` のような `condition-only short follow-up` を、主語アンカーがある場合だけ deterministic に救済するものとして効いている。
- 効果が確認できたのは `BBQ -> 雨の日は？` で、復元品質も latency も改善した。
- 一方で `Wi-Fi -> 無料？` のような従来から LLM rewrite で拾えていたケースは、そのまま据え置きでよい。
