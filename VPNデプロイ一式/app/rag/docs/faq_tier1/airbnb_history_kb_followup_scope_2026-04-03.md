# Airbnb履歴KB補完 フォローアップスコープ（2026-04-03）

目的:
- Airbnb 対応履歴から KB 補完に使える事実を抽出しきる
- 運営確認候補を「本当に確認が必要なもの」だけに圧縮する

## スコープA. Airbnb履歴だけで弱められる運営確認候補の追加探索

対象:
- `television`
- `coffee_maker`
- `elevator`
- `first_aid`
- `humidifier_air_purifier`
- `skincare_bath_amenities`
- `pet_large_dog`
- `child item` 系

完了結果:
- `skincare_bath_amenities` は Airbnb 履歴で `洗顔クリーム / 化粧水 / 乳液 / フェイスパック` まで確認できた
- `television` は履歴から `プロジェクターで地上波視聴可` は取れたが、`テレビ有無` は確定できなかった
- `coffee_maker` は古い履歴に `ございません` があるが、現況固定には弱い
- `elevator / first_aid / humidifier_air_purifier / pet_large_dog / child item` は有効な履歴ヒットなし

## スコープB. Airbnb履歴から KB 先行補完できる事実の抽出

完了結果:
- 先行補完候補:
  - `whiteboard` 本体あり
  - `whiteboard` ボード用ペンあり
  - `projector` で地上波視聴可
  - `online check-in` は全宿泊者分必要
  - `pet` 同伴時は別フォーム
  - `access/taxi` は徒歩不可 / 事前予約推奨
  - `skincare_bath_amenities` の一部

参照:
- [airbnb_history_kb_candidates_2026-04-03.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/airbnb_history_kb_candidates_2026-04-03.md)

## スコープC. 特例対応・施設混在・動的情報の除外判定

完了結果:
- 除外対象として固定:
  - レイトチェックアウト等の個別特別対応
  - 故障時の暫定運用
  - 当日キー番号
  - Wi-Fi SSID / PASS
- `water_cooldown` は故障時案内が混ざるため、通常時設備としては不採用
- `luggage_and_delivery` は履歴と現行 FAQ 方針が衝突するため、履歴だけでは採用しない

## スコープD. 運営確認票の再圧縮

完了結果:
- `whiteboard_capacity` は `マーカー有無` を外し、`サイズ / イレーサー / 付箋等` に縮小
- `skincare_bath_amenities` は運営確認候補から除外
- `television` は `projector` と分離して確認維持

結果:
- 運営確認候補は `17 -> 16` 件

残る運営確認候補:
1. `whiteboard_capacity`
2. `workspace`
3. `bbq_capacity`
4. `bath_capacity`
5. `water_cooldown`
6. `bath_child`
7. `pet_large_dog`
8. `pet_amenities_detail`
9. `luggage_and_delivery_child`
10. `sterilizer_set`
11. `child_bathroom_support`
12. `television`
13. `elevator`
14. `coffee_maker`
15. `humidifier_air_purifier`
16. `first_aid`

次段:
- ここから先は Airbnb 履歴ではなく、運営確認を回して KB 補完する段階
