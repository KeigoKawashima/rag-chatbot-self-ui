# Airbnb対応履歴からのKB補完候補整理（2026-04-03）

対象:
- `/Users/keigokawashima/Downloads/生データ-20260403T000408Z-3-001.zip`
- `messages.json`
- `Airbnb問い合わせ.xlsx`

前提:
- 施設混在があるため、`Noёl HAKONE GENSEN` / `No-l-HAKONE-GENSEN` / `二之平1297-415` に明示的に寄る履歴を優先した
- 個別特別対応は KB 正規化対象から除外した
  - 例: レイトチェックアウトの個別許可
  - 例: 故障時の暫定運用
- 動的情報は KB 正規化対象から除外した
  - 例: 当日キー番号
  - 例: Wi-Fi SSID/PASS

## 事実

### [F1] ホワイトボード本体とボード用ペンは、Noёl HAKONE GENSEN の履歴で明示されている
- 観測:
  - `ホワイトボードとプロジェクターご用意しております`
  - `ホワイトボードやボード用のペンはご用意しております`
- 根拠ログ:
  - `Airbnb問い合わせ.xlsx` 内 `xl/sharedStrings.xml`
  - 2025-07-08 の回答文
  - 2025-08-22 の回答文
- 関連責務:
  - `KB supplementation`
  - `operator_confirmation_candidates`

### [F2] プロジェクターで地上波視聴可能、という回答履歴がある
- 観測:
  - `プロジェクターにて地上波をご覧いただくことが可能です`
- 根拠ログ:
  - `Airbnb問い合わせ.xlsx` 内 `Airbnb_QA_List`
  - 2025-02-24 付近の回答文
- 関連責務:
  - `KB supplementation`
  - `projector FAQ refinement`

### [F3] プロジェクターは高所設置のため、持参 Switch 接続は不可という回答履歴がある
- 観測:
  - `ご持参いただいたswitchをプロジェクター投影はできません`
  - `プロジェクターが高所にございまして、接続の際に思わぬ怪我や建具の破損につながってしまうため禁止`
- 根拠ログ:
  - `Airbnb問い合わせ.xlsx` 内 `Airbnb_Q&A_Summary`
  - `Check-in / Access` カテゴリの英語スレッド要約
- 関連責務:
  - `KB supplementation`
  - `projector FAQ refinement`

### [F4] オンラインチェックインは全宿泊者分が必要、ペット同伴時は別フォームがある、という案内が複数ある
- 観測:
  - `Online Check-in (Required by law for all guests)`
  - `Each guest must complete their own registration`
  - `For guests with pets, please complete this form`
- 根拠ログ:
  - `Airbnb問い合わせ.xlsx` 内 `Airbnb_QA_List`
  - `Airbnb_Q&A_Summary`
  - `Noël HAKONE GENSEN` 自動案内文
- 関連責務:
  - `KB supplementation`
  - `checkin/operations FAQ`

### [F5] GENSEN系の履歴で、タクシーは事前予約推奨・徒歩アクセス不可という案内がある
- 観測:
  - `タクシー：ご利用の際は、事前予約がおすすめです`
  - `It is not possible to access this property on foot. We recommend booking a taxi in advance.`
- 根拠ログ:
  - `Airbnb問い合わせ.xlsx` 内 `Airbnb_QA_List`
  - `No-l-HAKONE-GENSEN` 自動案内文
  - `Hello Hatsu, is the property accessible on foot?` への回答
- 関連責務:
  - `KB supplementation`
  - `access/taxi FAQ`

### [F6] コーヒーメーカーなし、という回答履歴がある
- 観測:
  - `はい、申し訳有りませんが、コーヒーメーカーはございません`
- 根拠ログ:
  - `Airbnb問い合わせ.xlsx` 内 `xl/sharedStrings.xml`
  - 2023-06-29 回答文
- 関連責務:
  - `candidate KB supplementation`
  - `operator confirmation`

### [F7] 水風呂に関する履歴はあるが、故障時の特別案内が混ざっている
- 観測:
  - `ジャグジーの隣にございますシャワーや室内の温泉は引き続きご利用可能ですので、水浴びや水風呂などはご利用いただけます`
  - `Airbnbにサウナ室内および水風呂のお写真も掲載しております`
- 根拠ログ:
  - `Airbnb問い合わせ.xlsx` 内 `Airbnb_Q&A_Summary`
  - 2025-02-24 付近の回答文
  - 故障告知スレッド
- 関連責務:
  - `operator confirmation`
  - `water_cooldown FAQ decision`

### [F8] 事前配送/荷物送付については、既存認識と衝突する履歴がある
- 観測:
  - `luggage delivery to the property is possible as long as you arrange for it to arrive after your check-in time and you are able to receive it yourself`
- 根拠ログ:
  - `Airbnb問い合わせ.xlsx` 内 `Airbnb_Inquiry_Summary`
  - `Is it possible to do luggage delivery service to the property?` への回答
- 関連責務:
  - `operator confirmation`
  - `luggage_and_delivery FAQ`

### [F9] スキンケア系アメニティとして、化粧水・乳液を含む案内履歴がある
- 観測:
  - `洗顔クリーム/化粧水/乳液`
  - `フェイスパック`
- 根拠ログ:
  - `Airbnb問い合わせ.xlsx` 内 `Airbnb_QA_List`
  - 2024-04-15 付近の回答文
  - 2025-06-01 付近の回答文
- 関連責務:
  - `KB supplementation`
  - `amenity FAQ refinement`

## 仮説

### [H1] ホワイトボード周辺は、運営確認候補から「サイズ」だけを残し、本体とペンは KB へ先行反映できる
- 検証方法:
  - 現行 SoT と矛盾しないか確認
  - `whiteboard` FAQ 文面と `whiteboard_capacity` 保留理由を照合
- 反証条件:
  - 現運用ではペンが撤去済み、または施設混在で GENSEN 固有と確認できない
- 関連責務:
  - `KB supplementation`
  - `operator_confirmation_candidates`

### [H2] `projector` と `television` は分けるべきで、履歴から先行採用できるのは `プロジェクターで地上波視聴可` まで
- 検証方法:
  - 現行 FAQ/KB の projector 記述と衝突がないか確認
  - `television` の有無は運営確認候補として別管理する
- 反証条件:
  - 現在は地上波視聴方法が変わっている、または一時的な案内だった
- 関連責務:
  - `KB supplementation`
  - `projector FAQ refinement`
  - `operator confirmation`

### [H3] コーヒーメーカー不在は古い履歴のみなので、KB 先行反映ではなく運営確認に残す方が安全
- 検証方法:
  - 2025-2026 履歴に同内容があるか追加確認
  - 現行備品一覧との整合確認
- 反証条件:
  - 近年の履歴・SoT でも一貫して不在
- 関連責務:
  - `operator confirmation`

### [H4] 水風呂/クールダウン設備は、履歴から「存在しそう」までは言えるが FAQ 化には弱い
- 検証方法:
  - 故障時案内を除外しても通常時の安定記述が残るか確認
  - Airbnb掲載写真の現況と一致するか運営確認
- 反証条件:
  - 故障時案内を除いても、通常時設備として一貫して説明されている
- 関連責務:
  - `operator confirmation`
  - `water_cooldown FAQ decision`

### [H5] 事前配送/荷物送付は、履歴と現在FAQ方針が衝突しているため、履歴だけで KB 補完すべきではない
- 検証方法:
  - 現行 FAQ/KB と照合
  - 運営に「現在も自己受取前提で送付可か」を確認
- 反証条件:
  - 現運用でも同条件で受取可と確認できる
- 関連責務:
  - `operator confirmation`
  - `luggage_and_delivery FAQ`

### [H6] `skincare_bath_amenities` は運営確認候補から外し、KB 先行補完候補に寄せてよい
- 検証方法:
  - 現行アメニティ SoT と矛盾しないか確認
  - 既存 broad amenity FAQ の文面と整合確認
- 反証条件:
  - 現行運用では既に撤去済み、または施設混在で GENSEN 固有と見なせない
- 関連責務:
  - `KB supplementation`
  - `amenity FAQ refinement`

## 施策候補

### [KB supplementation] 先行反映候補
- `whiteboard`:
  - `ホワイトボードあり`
  - `ボード用ペンあり`
  - 期待改善指標: `whiteboard` / `whiteboard_capacity` 系 query の事実不足解消
  - 副作用監視: 現地備品撤去との不整合

- `projector / television`:
  - `プロジェクターで地上波視聴可`
  - 期待改善指標: `television` / `projector` query の KB 整合性改善
  - 副作用監視: 視聴方式変更との不整合

- `operations/checkin`:
  - `全宿泊者のオンラインチェックインが必要`
  - `ペット同伴時は同意フォームが別途必要`
  - 期待改善指標: check-in 運用 query の Tier2 安定化
  - 副作用監視: フォーム URL の動的変更

- `access/taxi`:
  - `徒歩アクセス不可`
  - `タクシー事前予約推奨`
  - 期待改善指標: access/taxi query の一次回答安定化
  - 副作用監視: 将来のアクセス動線変更

- `skincare_bath_amenities`:
  - `洗顔クリーム`
  - `化粧水`
  - `乳液`
  - `フェイスパック`
  - 期待改善指標: amenity query の事実不足解消
  - 副作用監視: 現地備品変更との不整合

### [operator confirmation] 確認後に反映すべき候補
- `coffee_maker`:
  - 古い履歴のみのため、現況確認後に FAQ/KB 反映
- `television`:
  - 履歴だけでは `テレビなし` を確定しない
  - `テレビ有無` は運営確認後に FAQ/KB 反映
- `water_cooldown`:
  - 故障時案内が混ざるため、通常時設備の有無を確認
- `luggage_and_delivery`:
  - 履歴と現行FAQ方針が衝突しているため、現運用を確認

### [do not normalize] KB 化しないもの
- レイトチェックアウト等の個別特別対応
- 故障時の暫定運用
- 当日キー番号
- Wi-Fi SSID / PASS のような可変情報
