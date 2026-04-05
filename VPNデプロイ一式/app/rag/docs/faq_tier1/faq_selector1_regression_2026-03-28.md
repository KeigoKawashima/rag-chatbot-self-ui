# FAQ Selector #1 Regression

| case | query | expected fallback | actual fallback | selected faq | conditional blocked | pass |
|---|---|---:|---:|---|---:|---:|
| checkin_direct | チェックインは何時ですか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | checkin | false | yes |
| checkin_early_direct | アーリーチェックインはできますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | checkin_early | false | yes |
| checkout_direct | チェックアウトは何時ですか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | checkout | false | yes |
| checkout_late_direct | レイトチェックアウトはできますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | checkout_late | false | yes |
| receipt_direct | 領収書は発行できますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | receipt | false | yes |
| wifi_direct | Wi-Fiはありますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | wifi | false | yes |
| kitchen_direct | キッチンは使えますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | kitchen | false | yes |
| id_card_direct | 本人確認書類の提出は必要ですか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | id_card_requirement | false | yes |
| smoke_direct | 喫煙できますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | smoking_rule | false | yes |
| laundry_direct | 洗濯機はありますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | laundry | false | yes |
| cancel_direct | キャンセルポリシーを教えてください | faq_tier1_selector_1 | faq_tier1_selector_1 | cancel_policy | false | yes |
| projector_direct | プロジェクターはありますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | projector | false | yes |
| taxi_direct | タクシーは呼べますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | transport_taxi | false | yes |
| bbq_direct | BBQはできますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | bbq | false | yes |
| bbq_rain_direct | 雨の日でもBBQはできますか？ | faq_tier1_selector_1 | faq_tier1_selector_1 | bbq_rain | true | yes |
| pool_unrelated | プールはありますか？ | isolated_mainline | isolated_mainline | - | false | yes |
| conditional_followup_blocked | 雨の日は？ | faq_tier1_selector_1 | faq_tier1_selector_1 | bbq_rain | true | yes |
| personal_context_blocked | 妊娠中ですがサウナに入れますか？ | isolated_mainline | isolated_mainline | sauna | true | no |
| related_but_not_selector1 | 送迎サービスはありますか？ | isolated_mainline | isolated_mainline | - | false | yes |
