# Conditional Follow-up Latency Baseline

- target: `https://rag.dreseo.com/chat`
- facility: `noel-hakone-gensen`
- passes per scenario: **1**

## Summary

| id | category | avg elapsed ms | p90 elapsed ms | avg probe ms | avg normalization ms | avg rewrite plan ms | normalized query examples | followup topic |
|---|---|---:|---:|---:|---:|---:|---|---|
| single_bbq_explicit | single_explicit | 7630.0 | 7630.0 | 4144.0 | 46.0 | 0.0 | BBQはできますか？ | (none) |
| single_wifi_explicit | single_explicit | 7099.0 | 7099.0 | 4250.0 | 2.0 | 0.0 | Wi-Fiは使えますか？ | (none) |
| followup_bbq_free | followup_conditionless | 5215.0 | 5215.0 | 2967.0 | 2.0 | 1.0 | BBQの利用は無料ですか？ | bbq |
| followup_bbq_rain_short | followup_conditional_short | 7328.0 | 7328.0 | 4895.0 | 3254.0 | 0.0 | BBQは雨の日でもできますか？ | bbq |
| followup_bbq_rain_long | followup_conditional_long | 6648.0 | 6648.0 | 3645.0 | 2479.0 | 2477.0 | バーベキューを雨の日に行う際の注意点は何ですか？ | BBQ |
| followup_wifi_free | followup_conditionless | 5017.0 | 5017.0 | 3332.0 | 1.0 | 0.0 | Wi-Fiは無料ですか？ | wifi |

## Raw Observations

### single_bbq_explicit
- pass 1: elapsed=7630ms, probe=4144ms, normalization=46ms, rewrite_plan=0ms, normalized=`BBQはできますか？`, followup_topic=``, subject_anchor=`bbq`, scope=`none`

### single_wifi_explicit
- pass 1: elapsed=7099ms, probe=4250ms, normalization=2ms, rewrite_plan=0ms, normalized=`Wi-Fiは使えますか？`, followup_topic=``, subject_anchor=`wifi`, scope=`none`

### followup_bbq_free
- pass 1: elapsed=5215ms, probe=2967ms, normalization=2ms, rewrite_plan=1ms, normalized=`BBQの利用は無料ですか？`, followup_topic=`bbq`, subject_anchor=`bbq`, scope=`followup`

### followup_bbq_rain_short
- pass 1: elapsed=7328ms, probe=4895ms, normalization=3254ms, rewrite_plan=0ms, normalized=`BBQは雨の日でもできますか？`, followup_topic=`bbq`, subject_anchor=`bbq`, scope=`followup`

### followup_bbq_rain_long
- pass 1: elapsed=6648ms, probe=3645ms, normalization=2479ms, rewrite_plan=2477ms, normalized=`バーベキューを雨の日に行う際の注意点は何ですか？`, followup_topic=`BBQ`, subject_anchor=``, scope=`followup`

### followup_wifi_free
- pass 1: elapsed=5017ms, probe=3332ms, normalization=1ms, rewrite_plan=0ms, normalized=`Wi-Fiは無料ですか？`, followup_topic=`wifi`, subject_anchor=`wifi`, scope=`followup`

