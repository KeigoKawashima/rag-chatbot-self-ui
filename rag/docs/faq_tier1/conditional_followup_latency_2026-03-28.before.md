# Conditional Follow-up Latency Baseline

- target: `https://rag.dreseo.com/chat`
- facility: `noel-hakone-gensen`
- passes per scenario: **1**

## Summary

| id | category | avg elapsed ms | p90 elapsed ms | avg probe ms | avg normalization ms | avg rewrite plan ms | normalized query examples | followup topic |
|---|---|---:|---:|---:|---:|---:|---|---|
| single_bbq_explicit | single_explicit | 7856.0 | 7856.0 | 4374.0 | 2.0 | 0.0 | BBQはできますか？ | (none) |
| single_wifi_explicit | single_explicit | 6674.0 | 6674.0 | 4064.0 | 2.0 | 0.0 | Wi-Fiは使えますか？ | (none) |
| followup_bbq_free | followup_conditionless | 7551.0 | 7551.0 | 3406.0 | 3614.0 | 972.0 | バーベキューの利用は無料ですか？ | BBQ |
| followup_bbq_rain_short | followup_conditional_short | 7187.0 | 7187.0 | 3273.0 | 4282.0 | 0.0 | 雨の日は？ | (none) |
| followup_bbq_rain_long | followup_conditional_long | 6318.0 | 6318.0 | 3443.0 | 1126.0 | 1125.0 | BBQを雨の日に行う際の注意点は何ですか？ | BBQ |
| followup_wifi_free | followup_conditionless | 6253.0 | 6253.0 | 4147.0 | 3411.0 | 890.0 | Wi-Fiは無料ですか？ | Wi-Fi |

## Raw Observations

### single_bbq_explicit
- pass 1: elapsed=7856ms, probe=4374ms, normalization=2ms, rewrite_plan=0ms, normalized=`BBQはできますか？`, followup_topic=``, subject_anchor=`bbq`, scope=`none`

### single_wifi_explicit
- pass 1: elapsed=6674ms, probe=4064ms, normalization=2ms, rewrite_plan=0ms, normalized=`Wi-Fiは使えますか？`, followup_topic=``, subject_anchor=``, scope=`none`

### followup_bbq_free
- pass 1: elapsed=7551ms, probe=3406ms, normalization=3614ms, rewrite_plan=972ms, normalized=`バーベキューの利用は無料ですか？`, followup_topic=`BBQ`, subject_anchor=``, scope=`followup`

### followup_bbq_rain_short
- pass 1: elapsed=7187ms, probe=3273ms, normalization=4282ms, rewrite_plan=0ms, normalized=`雨の日は？`, followup_topic=``, subject_anchor=``, scope=`followup`

### followup_bbq_rain_long
- pass 1: elapsed=6318ms, probe=3443ms, normalization=1126ms, rewrite_plan=1125ms, normalized=`BBQを雨の日に行う際の注意点は何ですか？`, followup_topic=`BBQ`, subject_anchor=``, scope=`followup`

### followup_wifi_free
- pass 1: elapsed=6253ms, probe=4147ms, normalization=3411ms, rewrite_plan=890ms, normalized=`Wi-Fiは無料ですか？`, followup_topic=`Wi-Fi`, subject_anchor=``, scope=`followup`

