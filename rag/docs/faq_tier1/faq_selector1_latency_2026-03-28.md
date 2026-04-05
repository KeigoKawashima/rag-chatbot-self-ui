# FAQ Selector #1 Latency Benchmark

- query: プロジェクターはありますか？
- passes: 3

## Summary

- before avg elapsed: 1300.7ms
- after avg elapsed: 140.7ms
- delta: 1160.0ms
- before avg natural_language_probe_ms: 660.7ms
- after avg natural_language_probe_ms: 0.0ms

## Before runs

- {"elapsed_ms":1313,"fallback_path":"isolated_mainline","natural_language_probe_ms":658,"faq_conditional_gate_ms":123,"faq_precheck_ms":1,"retrieval_ms":null,"answer_generation_ms":null}
- {"elapsed_ms":1307,"fallback_path":"isolated_mainline","natural_language_probe_ms":662,"faq_conditional_gate_ms":141,"faq_precheck_ms":3,"retrieval_ms":null,"answer_generation_ms":null}
- {"elapsed_ms":1282,"fallback_path":"isolated_mainline","natural_language_probe_ms":662,"faq_conditional_gate_ms":121,"faq_precheck_ms":1,"retrieval_ms":null,"answer_generation_ms":null}

## After runs

- {"elapsed_ms":133,"fallback_path":"faq_tier1_selector_1","natural_language_probe_ms":0,"faq_conditional_gate_ms":122,"faq_precheck_ms":8,"retrieval_ms":0,"answer_generation_ms":0}
- {"elapsed_ms":164,"fallback_path":"faq_tier1_selector_1","natural_language_probe_ms":0,"faq_conditional_gate_ms":160,"faq_precheck_ms":4,"retrieval_ms":0,"answer_generation_ms":0}
- {"elapsed_ms":125,"fallback_path":"faq_tier1_selector_1","natural_language_probe_ms":0,"faq_conditional_gate_ms":124,"faq_precheck_ms":1,"retrieval_ms":0,"answer_generation_ms":0}

