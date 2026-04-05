# baby_items 軸と blocked FAQ 再仕分け (2026-04-02)

## 目的
- `baby_items` のような新しい通常軸をどう吸収させるかを明文化する
- 500問回帰で `selected_faq_id` までは見えているが Tier2 に落ちた案件を、次アクション別に整理する

## 事実

### 1. baby 系 query は現在 kitchen に吸われている
- 根拠ログ:
  - [faq_population_batch_2026-04-01T12-16-31-529Z.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_batch_2026-04-01T12-16-31-529Z.json)
- 観測:
  - query: `赤ちゃんのベビーチェアやベビー食器はありますか？`
  - `heuristic_topic_keys = ["kitchen"]`
  - `heuristic_topic_gate_b.resolved_topic_keys = ["kitchen_access"]`
  - `selected_faq_id = "kitchen"`
  - `route = "selector_1"`
- 回答:
  - `子ども用食器・カトラリー4セット`
  - `子ども用のプラスチックコップ4つ`
  - `冷蔵庫...`
- つまり `ベビーチェア` は未充足のまま Tier1 直返しされている

### 2. baby 系の既存ソースは一部だけある
- FAQ ソース:
  - [チャットボット回答集 - GNSN.csv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_source/チャットボット回答集%20-%20GNSN.csv)
  - `子ども用食器はありますか？`
- KB SoT:
  - [HKN001GNSN.chunkspec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.chunkspec.md)
  - [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl)
  - `子供用食器・カトラリー4セット`
  - `子供用プラスチックコップ4つ`
- 一方で以下は未確認:
  - `ベビーチェア`
  - `ベビーゲート`
  - `哺乳瓶消毒セット`
  - `補助便座`
  - `踏み台`

### 3. blocked FAQ candidate は 148件
- 集計根拠ログ:
  - [faq_population_batch_2026-04-01T11-45-23-868Z.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_batch_2026-04-01T11-45-23-868Z.json)
  - [faq_population_batch_2026-04-01T12-16-31-529Z.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/faq_population_batch_2026-04-01T12-16-31-529Z.json)
- 粗仕分け:
  - `派生またはTier2維持`: 61
  - `通常拡張 or 派生の混在`: 59
  - `要個別判断`: 24
  - `境界案内FAQ + Tier3`: 4

## 判断

### A. baby_items は新しい通常軸として持つ
- `kitchen` の下に無理にぶら下げない
- 理由:
  - `食器` は吸えるが `ベビーチェア` は吸えない
  - 複合 query で broad FAQ が過剰吸着しやすい

### B. ただし #1 が最初から `baby_items` を安定出力する前提にはしない
- 現実には `kitchen` や `設備` に寄る
- したがって、初期運用は
  - `faq_id = baby_items`
  - `query_topic_keys[]` に吸収キーを複数持たせる
形で行う

### C. 現時点で `baby_items` に入れてよいのは確認済み論点だけ
- 入れてよい:
  - `子ども用食器・カトラリー`
  - `子ども用プラスチックコップ`
- 未確認なので入れない:
  - `ベビーチェア`
  - `ベビーゲート`
  - `哺乳瓶消毒セット`
  - `補助便座`
  - `踏み台`

## 推奨スキーマ

### 通常 FAQ
- `faq_id = "baby_items"`
- 想定 `query_topic_keys[]`
  - `baby_items`
  - `child_items`
  - `baby_dining_items`
  - `baby_tableware`
  - `子ども用食器`
  - `ベビー用品`

### 回答粒度
- 現時点では `食事・卓上まわりの子ども用備品` に限定
- 例:
  - `子ども用食器・カトラリーは4セットございます。子ども用のプラスチックコップも4つございます。`

### direct_faq_fit で止めるべき query
- `ベビーチェア`
- `ベビーゲート`
- `哺乳瓶消毒セット`
- `補助便座`
- `踏み台`
- これらを含む query は `missing_focus_noun_phrases[]` に不足項目を返す

## blocked 148件の次アクション

### 1. 派生または Tier2 維持
- 主に:
  - `bath`
  - `hot_spring_usage`
  - `sauna`
  - `room_layout`
  - `pet`
- 例:
  - `温泉は24時間いつでも入れますか？`
  - `タトゥーがあっても温泉に入れますか？`
  - `大型犬でも宿泊可能ですか？`
  - `3世代旅行でも使いやすい間取りですか？`

### 2. 通常拡張 or 派生の混在
- 主に:
  - `pricing_basic`
  - `guest_capacity`
  - `nearby`
  - `cancel_policy`
  - `access_general / access_car`
  - `kitchen`
  - `projector`
- 例:
  - `1泊あたりの料金ですか？それとも1名あたりですか？`
  - `子供の宿泊料金は大人と同じですか？何歳から料金がかかりますか？`
  - `添い寝の子供は何名まで無料ですか？`
  - `台風や大雪など悪天候の場合のキャンセル対応はどうなりますか？`
  - `カーナビの目的地設定は住所で正しく表示されますか？`
- ここは通常FAQで太くするものと、派生へ分けるものが混在している

### 3. 要個別判断
- 主に:
  - `bbq`
  - `living_dining_capacity`
  - `wifi`
- 例:
  - `BBQグリルは何台ありますか？どのような種類ですか？`
  - `リビングに全員で座れるスペースはありますか？`
  - `Wi-Fiの速度や安定性はどの程度ですか？`

### 4. 境界案内FAQ + Tier3
- `noise_policy`
- 例:
  - `騒音に関するルール（音楽・カラオケなど）はありますか？何時間以降は可能ですか？`
  - `パーティーやイベントの開催は可能ですか？制限はありますか？`

## 直近アクション
1. `baby_items` を通常FAQとして追加する
2. `direct_faq_fit` が `false` のときの `missing_focus_noun_phrases[]` を後段で利用できるようにする
3. `通常拡張 or 派生の混在` 59件を、通常FAQ強化と派生FAQへ分解する

## 将来対応
1. `未確認の baby/safety item` を積極検出し、Web アプリ上の文面検討動線へ流す
2. ただし上記動線では、いきなり FAQ 追加へ流さず、まず「文面追加する意義があるか」を振り分ける
3. child/baby 系の語彙差対応は、当面接頭・修飾部分の正規化に限定し、suffix や合成名詞全体の alias 拡張は回帰で問題が出た時だけ追加する
4. `direct_faq_fit=false` で落ちた未充足トピックを別 FAQ が保持している場合は、将来 FAQ レイヤー内で擬似 `TopK=2` の複数 FAQ handoff を検討する
5. この複数 FAQ handoff は、候補 FAQ を複数本 LLM に渡して部分統合回答を作る設計を想定する
