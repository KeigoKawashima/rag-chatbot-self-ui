# Conditional Follow-up Latency Baseline

- target: `https://rag.dreseo.com/chat`
- facility: `noel-hakone-gensen`
- passes per scenario: **1**

## Summary

| id | category | avg elapsed ms | p90 elapsed ms | avg probe ms | avg normalization ms | avg rewrite plan ms | normalized query examples | followup topic |
|---|---|---:|---:|---:|---:|---:|---|---|
| single_bbq_explicit | single_explicit | 6967.0 | 6967.0 | 4049.0 | 47.0 | 0.0 | BBQはできますか？ | (none) |
| single_wifi_explicit | single_explicit | 7062.0 | 7062.0 | 3384.0 | 3.0 | 0.0 | Wi-Fiは使えますか？ | (none) |
| followup_bbq_free | followup_conditionless | 6487.0 | 6487.0 | 3667.0 | 3847.0 | 1172.0 | BBQの利用は無料ですか？ | BBQ |
| followup_bbq_rain_short | followup_conditional_short | 5809.0 | 5809.0 | 3437.0 | 3041.0 | 0.0 | BBQは雨の日でもできますか？ | bbq |
| followup_bbq_rain_long | followup_conditional_long | 5564.0 | 5564.0 | 2909.0 | 1348.0 | 1347.0 | 雨の日のバーベキューで気をつけることはありますか？ | バーベキュー |
| followup_wifi_free | followup_conditionless | 7018.0 | 7018.0 | 3394.0 | 4598.0 | 1116.0 | Wi-Fiは無料ですか？ | Wi-Fi |

## Raw Observations

### single_bbq_explicit
- pass 1: elapsed=6967ms, probe=4049ms, normalization=47ms, rewrite_plan=0ms, normalized=`BBQはできますか？`, followup_topic=``, subject_anchor=`bbq`, scope=`none`

### single_wifi_explicit
- pass 1: elapsed=7062ms, probe=3384ms, normalization=3ms, rewrite_plan=0ms, normalized=`Wi-Fiは使えますか？`, followup_topic=``, subject_anchor=``, scope=`none`

### followup_bbq_free
- pass 1: elapsed=6487ms, probe=3667ms, normalization=3847ms, rewrite_plan=1172ms, normalized=`BBQの利用は無料ですか？`, followup_topic=`BBQ`, subject_anchor=``, scope=`followup`

### followup_bbq_rain_short
- pass 1: elapsed=5809ms, probe=3437ms, normalization=3041ms, rewrite_plan=0ms, normalized=`BBQは雨の日でもできますか？`, followup_topic=`bbq`, subject_anchor=`bbq`, scope=`followup`

### followup_bbq_rain_long
- pass 1: elapsed=5564ms, probe=2909ms, normalization=1348ms, rewrite_plan=1347ms, normalized=`雨の日のバーベキューで気をつけることはありますか？`, followup_topic=`バーベキュー`, subject_anchor=``, scope=`followup`

### followup_wifi_free
- pass 1: elapsed=7018ms, probe=3394ms, normalization=4598ms, rewrite_plan=1116ms, normalized=`Wi-Fiは無料ですか？`, followup_topic=`Wi-Fi`, subject_anchor=``, scope=`followup`

