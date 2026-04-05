# Operator Confirmation Candidates (2026-04-03)

目的:
- 現時点で SoT が弱く、固定FAQとして即反映しない項目をまとめる
- 後で運営へまとめて確認し、FAQ 反映する価値があるかを判断する

扱い:
- ここに載せるのは「FAQ 化価値はあるが、事実が足りない」論点
- 低頻度・主観・おすすめ案内だけの論点はここに入れず Tier2/Tier3 に残す
- 確認後も、必ずしも FAQ 化するとは限らない

判定軸:
- `頻度`
- `意思決定関与`
- `忘れ物回避`
- `FAQで閉じる自然さ`
- `FAQ化の持続価値`

対象ログ:
- `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/2026-04-02/faq_population_batch_2026-04-02T18-40-53-014Z.json`
- `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/faq_batch/2026-04-02/faq_population_batch_2026-04-02T19-46-16-299Z.json`

## 1. work / meeting 系

### 1-1. whiteboard_capacity

対象 query 例:
- `ホワイトボードの大きさとマーカーはありますか？`
- `ホワイトボードや付箋などの備品はありますか？`

現時点の事実:
- SoT では `大型ホワイトボードあり`
- Airbnb 履歴では `ホワイトボードあり`
- `ボード用ペンあり`
までは確認できる
- `マーカー`
- `イレーサー`
- `付箋`
- 正確なサイズ
は未確認

根拠:
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-009-D`
- [airbnb_history_kb_candidates_2026-04-03.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/airbnb_history_kb_candidates_2026-04-03.md)

運営確認したいこと:
- ホワイトボードのサイズ感
- イレーサーの有無
- 付箋など会議用周辺備品の有無

FAQ化価値メモ:
- 高い
- `大型ホワイトボードあり` は既に FAQ 化済み
- `ペンあり` までは履歴で弱く補完できる
- 追加確認が取れれば `whiteboard_capacity` 派生に切る価値がある

### 1-2. workspace

対象 query 例:
- `ワークスペース（机と椅子）はありますか？`
- `ワーケーション中、仕事に集中できる個室はありますか？`

現時点の事実:
- SoT では `大型ホワイトボードあり / 50台以上の同時接続可能ルーターあり / 企業研修等利用可` まで
- `机`
- `椅子`
- 専用デスク
- 作業用個室
は明示されていない

根拠:
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-009-D`

運営確認したいこと:
- 作業に使える机と椅子はあるか
- ノートPC作業向きのテーブル環境はあるか
- オンライン会議や作業に集中しやすい個室利用は可能か
- 延長コードや電源確保など、ワークスペースとして案内すべき設備はあるか

FAQ化価値メモ:
- 中〜高
- `training_use` だけで `workspace` FAQ にするのは危ない
- 机・椅子・作業環境が確認できるなら FAQ 化価値がある

## 2. bath / sauna / child 系

### 2-0. bbq_capacity

対象 query 例:
- `BBQグリルは何台ありますか？どのような種類ですか？`

現時点の事実:
- `ガス式`
- `BBQグリル・コンロ備付`
までは SoT あり
- 台数は未確認

根拠:
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-008-A`

運営確認したいこと:
- BBQグリル・コンロの台数
- 1階/2階の設置内訳

FAQ化価値メモ:
- 中〜高
- BBQ 利用判断に効く
- 種類は既知なので、台数確認が取れれば `bbq_capacity` に切りやすい

### 2-0b. bath_capacity

対象 query 例:
- `お風呂は大人数で一度に入れる広さですか？`
- `温泉の浴槽は何名くらいが同時に入れる広さですか？`

現時点の事実:
- `1Fに浴室1つ`
- `2Fに浴室1つ`
- `各浴室に浴槽1つ`
までは SoT あり
- 同時利用人数や広さ感は未確認

根拠:
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-012-A`
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-017`

運営確認したいこと:
- 各浴槽の同時利用人数の目安
- 「大人数でも入れる広さ」と案内してよいか

FAQ化価値メモ:
- 中
- 定員判断というより利便性説明
- FAQ 化するなら `capacity` 派生で短く返すのが自然

### 2-1. water_cooldown

対象 query 例:
- `水風呂またはクールダウン用の設備はありますか？`
- `サウナの近くに水風呂やジェットバスは併設されていますか？`

現時点の事実:
- `ジェットバス` は SoT あり
- `バルコニーで外気浴可` は SoT あり
- Airbnb 履歴に `水風呂` 言及はある
- ただし故障時の特別案内が混ざるため通常時設備としては未確定
- `クールダウン設備` を固定文で言えるほどの整理はまだない

根拠:
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-018`
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-020-C`
- [airbnb_history_kb_candidates_2026-04-03.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/airbnb_history_kb_candidates_2026-04-03.md)

運営確認したいこと:
- 水風呂の有無
- サウナ後のクールダウン設備として何を案内すべきか
- ジェットバスをクールダウン用途として案内してよいか

FAQ化価値メモ:
- 高い
- サウナ文脈では頻出・意思決定関与がある
- ただし誤案内しやすいので確認前に FAQ 化しない

### 2-2. bath_child

対象 query 例:
- `幼児でも入れる泉質ですか？`
- `浴室にベビーチェアやベビーバスはありますか？`

現時点の事実:
- 温泉の泉質説明は SoT あり
- `ベビーチェア`
- `ベビーバス`
は未確認

根拠:
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-017`

運営確認したいこと:
- ベビーチェアの有無
- ベビーバスの有無
- 乳幼児利用について特に案内すべき注意点があるか

FAQ化価値メモ:
- 中
- baby item 部分は確認価値あり
- 泉質と baby item は切り分けて運用した方がよい

## 3. pet 系

### 3-1. pet_large_dog

対象 query 例:
- `大型犬でも宿泊可能ですか？`

現時点の事実:
- SoT では `上限5匹`
- `1匹2,000円/泊`
- `立入可能エリア`
- `備品`
まで
- 大型犬可否の明示はない

根拠:
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-014`

運営確認したいこと:
- 大型犬の受け入れ可否
- 犬種やサイズでの制限有無

FAQ化価値メモ:
- 高い
- 宿泊判断に直結する

### 3-2. pet_amenities_detail

対象 query 例:
- `ペット用のアメニティ（トイレシート・食器など）はありますか？`

現時点の事実:
- `pet_amenities` 自体は FAQ 化済み
- ただし備品一覧の網羅性や追加備品有無は未確認

根拠:
- [HKN001GNSN.dataset.jsonl](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.dataset.jsonl) `HKN001GNSN-014`

運営確認したいこと:
- 現在の備品一覧に追加・欠落がないか
- 室内用サークルのサイズ感や複数頭対応可否

FAQ化価値メモ:
- 中
- 現状でも一般FAQとしては閉じている
- 追加確認が取れたら detail 文面を厚くする

## 4. child / rental item 系

### 4-1. luggage_and_delivery_child

対象 query 例:
- `子供用のレンタル品（おむつゴミ箱、おもちゃ等）はありますか？`

現時点の事実:
- child 用レンタル品の SoT はない

運営確認したいこと:
- おむつゴミ箱の有無
- おもちゃの有無
- そのほか child 向けレンタル品の有無

FAQ化価値メモ:
- 中
- 忘れ物回避には効くが、備品点数が多くなりやすいのでまとめ方に注意

### 4-2. sterilizer_set

対象 query 例:
- `哺乳瓶の消毒セットはありますか？`

現時点の事実:
- SoT なし

運営確認したいこと:
- 哺乳瓶の消毒セットの有無

FAQ化価値メモ:
- 中
- baby 系では需要が明確
- 単品FAQにするか child item 群へ束ねるかは確認後判断

### 4-3. child_bathroom_support

対象 query 例:
- `補助便座や踏み台はありますか？`

現時点の事実:
- SoT なし

運営確認したいこと:
- 補助便座の有無
- 踏み台の有無

FAQ化価値メモ:
- 中
- child/baby 系の中では忘れ物回避に効く

## 5. room / appliance / amenity 系

### 5-1. television

対象 query 例:
- `テレビはありますか？何台ありますか？`

現時点の事実:
- `projector` は確定済み
- Airbnb 履歴では `プロジェクターで地上波視聴可` の案内がある
- ただし `テレビ有無` 自体は未確認

運営確認したいこと:
- テレビの有無
- 台数
- 設置場所

FAQ化価値メモ:
- 中
- `projector` とは別論点として扱う
- 宿泊判断より利便性寄りだが、頻度はありうる

### 5-2. elevator

対象 query 例:
- `施設内にエレベーターはありますか？`

現時点の事実:
- SoT なし

運営確認したいこと:
- エレベーターの有無

FAQ化価値メモ:
- 高い
- 高齢者・荷物搬入・バリアフリー観点で判断材料になる

### 5-3. coffee_maker

対象 query 例:
- `コーヒーメーカーはありますか？`

現時点の事実:
- 古い Airbnb 履歴に `コーヒーメーカーはございません` がある
- ただし現況を固定事実として扱うには弱い

運営確認したいこと:
- コーヒーメーカーの有無
- 種類

FAQ化価値メモ:
- 低〜中
- 忘れ物回避には効くが、優先度は高くない

### 5-4. humidifier_air_purifier

対象 query 例:
- `加湿器や空気清浄機は各部屋にありますか？`

現時点の事実:
- SoT なし

運営確認したいこと:
- 加湿器の有無
- 空気清浄機の有無
- 各部屋配置か共用か

FAQ化価値メモ:
- 中
- 季節・体調事情で判断材料になりうる

### 5-5. first_aid

対象 query 例:
- `常備薬（救急箱）はありますか？`

現時点の事実:
- SoT なし

運営確認したいこと:
- 救急箱の有無
- 常備薬の扱い

FAQ化価値メモ:
- 中
- 安全系なので価値はある
- ただし薬品の案内は慎重

## 6. 運営確認後の判断ルール

1. 事実が明確に固定化できる
- FAQ 化候補に上げる

2. 事実はあるが、頻度や意思決定関与が弱い
- FAQ 化せず Tier2 維持

3. 事実自体が曖昧、または運用で変わりやすい
- FAQ 化しない
- KB か運営確認前提の Tier2/Tier3 に残す
