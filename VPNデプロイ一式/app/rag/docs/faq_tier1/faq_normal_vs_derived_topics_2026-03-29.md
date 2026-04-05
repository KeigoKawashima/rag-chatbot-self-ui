# FAQ 通常トピック / 派生トピック整理（2026-03-29）

## 目的
- FAQ selector #2 に入る前に、通常トピックと派生トピックの定義を固定する
- 「例外顧客」ではなく、「通常トピックに conditional topic が付いた結果、答えが変わる分岐」を派生トピックとして扱う

## 定義

### 通常トピック
- 単独の質問文として閉じる
- 条件を外しても答えの骨子が変わらない
- selector #1 の direct-hit 対象になりうる

### 派生トピック
- 通常トピックに条件・状況・意図が加わり、答えの内容自体が変わる
- `_` 連結の canonical key で表す
- selector #1 で direct-hit する場合もある
- ただし semantic absorption が必要な phrasing は selector #2 で同じ key に吸収する

## 現時点の通常トピック
- `checkin`
- `checkout`
- `bbq`
- `driving`
- `pet`
- `transport`

補足:
- ここでの `driving` は運転・到達可能性一般
- ここでの `transport` は移動手段一般

## 現時点の派生トピック
- `checkin_early`
- `checkout_late`
- `bbq_rain`
- `driving_winter`
- `driving_confidence`
- `pet_heat`

## すでに #1 側で direct-hit に乗せたもの
- `checkin`
- `checkin_early`
- `checkout`
- `checkout_late`

## #2 で吸収したい派生トピックの例

### `checkin_early`
- `チェックインの予定時刻より早い入室希望の場合、ご対応は可能ですか？`
- `予定より早く入りたいです`
- `先に荷物を置くために入れますか？`
- `サプライズ準備のため先に入室したいです`

### `checkout_late`
- `少し遅く出たいのですが可能ですか？`
- `10時を過ぎても滞在できますか？`
- `チェックアウト時間を延ばせますか？`

### `bbq_rain`
- `雨の日でもBBQできますか？`
- `雨天時のBBQはどうなりますか？`
- `BBQで、もし雨だったらどうなりますか？`

### `driving_winter`
- `冬でも車で行けますか？`
- `雪の日に車で行く場合の注意はありますか？`
- `スタッドレスは必要ですか？`

### `driving_confidence`
- `運転に自信がなくても辿り着けますか？`
- `道はかなり険しいですか？`
- `細い山道ですか？`

### `pet_heat`
- `夏場にペットを連れて行って大丈夫ですか？`
- `暑い時期のペット同伴で注意点はありますか？`

## Facts
- `[F1]` `checkin / checkin_early / checkout / checkout_late` は、現時点で main topic signal を分離済み。
- `[F2]` `BBQはできますか？ -> 雨の日は？` は production で `bbq` を維持して follow-up rewrite できる。
- `[F3]` `driving_winter / driving_confidence / pet_heat` は、現時点では FAQ key として未実装。

## 解釈
- `checkin_early` や `checkout_late` は #2 専用の例外キーではない。
- 通常質問としても成立するので、#1 direct-hit と #2 semantic absorption の両方の着地点になる。
- `bbq_rain` 以降の派生トピックも、同じ構造で扱うのが自然。

## 次
1. #2 で吸収する際の最小 I/O を切る
2. `primary_goal` だけでなく、conditional により派生トピックへ落とす条件を決める
3. `checkin_early` を最初の #2 接続対象にする
