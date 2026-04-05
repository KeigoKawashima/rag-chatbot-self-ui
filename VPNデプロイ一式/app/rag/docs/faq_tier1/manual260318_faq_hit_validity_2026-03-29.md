# 260318手動TSV FAQヒット妥当性監査（2026-03-29）

対象:
- 実行結果: `/opt/rag-app/scripts/_logs/2026-03-29/faq_population_batch_2026-03-29T10-23-51-508Z.json`
- FAQ hit 件数: 36

## 事実

- [F1] 36 件の FAQ hit のうち、明らかに妥当と見なせるものは 16 件、文面不足または誤閉じがあるものは 20 件。
  - 根拠: query と fixed answer の 1:1 目視監査
  - 関連責務: FAQ key / FAQ document

- [F2] 妥当な hit は以下。
  - `cancel_policy`
    - `キャンセルポリシーを教えてください。`
    - `予約のキャンセル料はいつから発生しますか？`
  - `transport_taxi`
    - `電車で行く場合、駅からタクシーでいくらくらいかかりますか？`
  - `bbq`
    - `BBQ用の食材は宿で用意してもらえますか？`
    - `BBQは可能ですか？（可能な場合、食材の持ち込みは？）`
  - `kitchen`
    - `キッチンは利用できますか？どのような調理器具がありますか？`
    - `食器や調理器具は何名分ありますか？`
    - `食器やカトラリーは何名分ありますか？`
  - `laundry`
    - `洗濯機・乾燥機はありますか？`
    - `洗濯機や乾燥機は自由に使えますか？（洗剤の有無）`
  - `receipt`
    - `領収書の発行はできますか？宛名指定はできますか？`
    - `領収書を会社名で発行してもらえますか？`
  - `checkin`
    - `チェックインの方法を教えてください。鍵の受け渡しはどうなりますか？`
  - `smoking_rule`
    - `喫煙は可能ですか？喫煙スペースはありますか？`
    - `全館禁煙ですか？喫煙所はありますか？`
  - 根拠: fixed answer が質問の主要論点を直接満たしている
  - 関連責務: FAQ 現状維持

- [F3] `bbq` の hit 10 件のうち 7 件は誤閉じまたは文面不足。
  - 誤閉じ/不足例:
    - `BBQグリルは何台ありますか？どのような種類ですか？`
      - 種類は答えているが「何台」は答えていない
    - `食材や飲み物はどこで調達するのがおすすめですか？最寄りのスーパーは？`
      - `local_info` 論点であり、`bbq` answer は不適合
    - `BBQは雨天でも可能ですか？屋根付きのスペースはありますか？`
      - `bbq_rain` 論点なのに通常 `bbq` へ閉じている
    - `BBQの利用可能時間は何時までですか？`
      - 夜間利用制限論点であり、通常 `bbq` answer は不適合
    - `冷蔵庫の大きさはどのくらいですか？大人数分の食材は入りますか？`
      - `kitchen` / 冷蔵庫詳細論点
    - `BBQコンロのレンタル料と、含まれるセット内容を教えてください。`
      - 「宿泊料金に含まれる」を明示していない
    - `冬でもBBQができるスペースはありますか？`
      - 季節条件付き論点
    - `朝食の提供（または食材配達）サービスはありますか？`
      - `meal_service` 論点であり `bbq` answer は不適合
  - 根拠: query と fixed answer の主論点不一致
  - 関連責務: FAQ key / derived FAQ / document split

- [F4] `kitchen` の hit 8 件のうち 4 件は誤閉じまたは文面不足。
  - 問題例:
    - `ペット用のアメニティ（トイレシート・食器など）はありますか？`
      - `pet` 論点
    - `赤ちゃんのベビーチェアやベビー食器はありますか？`
      - `baby amenity` 論点で、ベビーチェアには答えていない
    - `キッチンで魚をさばくなど、本格的な調理は可能ですか？`
      - 調理可能範囲に答えていない
    - `ラップやキッチンペーパーなどの備品はありますか？`
      - 備品可否に答えていない
  - 根拠: fixed answer が質問の主論点を満たしていない
  - 関連責務: FAQ document split / 新規 FAQ

- [F5] `projector` の hit 3 件のうち 3 件とも文面不足。
  - `プロジェクターやスクリーンはありますか？`
  - `プロジェクター・ホワイトボード以外に会議用の設備はありますか？`
  - `プロジェクターやスクリーン、音響設備はありますか？`
  - いずれも current answer はプロジェクター台数のみで、スクリーン・音響・会議設備には答えていない
  - 関連責務: FAQ document split / 新規 FAQ

- [F6] `wifi` の hit 2 件は文面不足。
  - `Wi-Fiは利用できますか？回線速度や同時接続数を教えてください。`
  - `Wi-Fiの速度や安定性はどの程度ですか？`
  - current answer は同時接続数だけで、速度・安定性には答えていない
  - 関連責務: FAQ document 見直し

- [F7] `checkout` の hit 2 件は誤閉じ。
  - `チェックアウト時に清掃は必要ですか？`
  - `チェックアウト後の荷物預かりはできますか？`
  - current answer は時刻のみで、質問の論点に答えていない
  - 関連責務: FAQ split / key 制御

- [F8] `transport_taxi` にも 1 件文面不足がある。
  - `タクシーを呼ぶとすぐに来ますか？`
  - current answer は「不足しやすいので早めに予約推奨」までで、即時手配可否には直接答えていない
  - 関連責務: FAQ document 見直し

## 仮説

- [H1] 現在の FAQ hit 誤りの主因は「FAQ が少なすぎる」ことより、「broad key で代表文面に寄せすぎている」こと。
  - 検証方法: `bbq`, `kitchen`, `projector`, `checkout` を finer FAQ へ分割し replay
  - 反証条件: 分割後も同じ query が別 broad FAQ に吸われる
  - 関連責務: FAQ key / FAQ document split

- [H2] `bbq_rain` のような派生 FAQ は既に導入済みだが、今回の単発 query では `condition_topic` が空のままで通常 `bbq` へ落ちている。
  - 検証方法: `BBQは雨天でも可能ですか？` の production log で `condition_topic` と `selected_faq_id` を再確認
  - 反証条件: 実際には `condition_topic=rain` が立っており、別原因で base FAQ が選ばれている
  - 関連責務: #1 condition_topic / derived mapping

## 施策候補

- [FAQ document] 次に分割・追加すべき FAQ
  - `bbq_rain`
  - `bbq_hours`
  - `meal_service`
  - `kitchen_supplies`
  - `baby_amenity`
  - `projector_meeting`
  - `wifi_speed`
  - `checkout_baggage`
  - `checkout_cleaning`

- [FAQ key] broad key をそのまま持たせ続けるべきでない対象
  - `bbq`
  - `kitchen`
  - `projector`
  - `checkout`

- [責務] まず FAQ hit 36 件のうち誤閉じ 20 件を減らすことを優先する
  - 期待改善指標: Tier1 hit の適合率改善
  - 副作用監視: Tier1 hit 件数の一時減少
