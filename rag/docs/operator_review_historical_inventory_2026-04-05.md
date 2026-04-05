# GNSN Operator Review 履歴棚卸し

最終更新: 2026-04-05  
対象施設: `HKN001GNSN`

## 1. 結論

### 事実
- [F1] 現在ローカルに残っている live state から復旧できる `operator/kb/review` 実キューは 1 件のみである。  
  根拠:
  - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/scripts/_logs/operator_review/HKN001GNSN.execution.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/scripts/_logs/operator_review/HKN001GNSN.execution.json)
  - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/operatorReviewStore.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/operatorReviewStore.js)  
  関連責務: live operator queue

- [F2] 一方で、過去の operator-review answered corpus を remap した資料には 33 回答 / 30 topic が残っている。  
  根拠:
  - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/operator_review_answer_remap/HKN001GNSN.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/operator_review_answer_remap/HKN001GNSN.json)
  - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_operator_answer_audit.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_operator_answer_audit.md)  
  関連責務: historical operator corpus

- [F3] したがって、現在の live JSON state は historical operator corpus を表していない。  
  関連責務: recovery scope

### 仮説
- [H1] `operator/kb/review` の live queue state は、ある時点で縮退または差し替えられた。  
  検証方法:
  - `scripts/_logs/operator_review` を触る deploy / shell / 手動運用経路を確認する
  - 別 clone / backup / 旧作業端末を探索する
  反証条件:
  - 現行 workspace 内で、33 回答相当の live operator queue JSON が見つかる  
  関連責務: state durability / ops

## 2. live backlog と historical corpus の違い

### live backlog
- `admin/review` backlog: 16 件
- `operator/review` live queue: 1 件
- `considering_issue`: 4 件

### historical corpus
- operator-review remap answers: 33 回答
- unique topic: 30

この historical corpus は **live queue ではなく、過去に operator-review 経由で回答本文が存在していた topic 群の名残**である。

## 3. current live admin/review backlog

| id | topic | current status | current KB | verification needed |
|---|---|---|---|---|
| 5c514202808a | ホワイトボード周辺備品 | awaiting_operator_review | 大型ホワイトボードあり, ボード用ペンあり | ホワイトボードのサイズ感、イレーサー有無、付箋など会議用周辺備品の有無を確認する |
| 53fa931d0a4f | ワークスペース | pending_review | 大型ホワイトボードあり, 50台以上同時接続可能ルーターあり, 企業研修等利用可 | ノートPC作業に使える机と椅子、集中しやすい個室利用可否、電源や延長コードなど案内すべき設備を確認する |
| d11dae212cbf | BBQ設備の台数 | pending_review | 1Fウッドデッキと2FバルコニーでBBQ可, ガス式グリルあり | BBQグリル・コンロの台数、2F側グリルの有無など複数台利用時の案内事項を確認する |
| 7e4dff4401b1 | 浴槽の広さ感 | pending_review | 温泉浴室が1F/2Fに各1つ, 各浴室に浴槽1つ | 浴槽の体感サイズや同時利用人数の目安を確認する |
| 522331dd9f71 | サウナ後のクールダウン設備 | pending_review | 1Fバレルサウナあり, ジェットバスあり | 水風呂有無、ジェットバスの位置、外気浴導線を確認する |
| a3201b78330d | 幼児向け浴室備品 | considering_issue | 化粧水・乳液・フェイスパック等あり | ベビーチェア、ベビーバス、乳幼児向け注意点を確認する |
| 9a5b078ca291 | 大型犬可否 | pending_review | ペット5匹まで, 1匹2000円, 2F不可 | 大型犬の受け入れ可否と追加条件の有無を確認する |
| 58202c2ceca4 | ペット備品の細目 | pending_review | トイレシート、ボウル、タオル、ホットカーペット等あり | ペットサークル、トイレトレイ、専用ゴミ箱など細目備品を確認する |
| 180b3366630f | 子ども向け貸出品 | considering_issue | 子供用食器・カトラリー4セット | おもちゃ、おむつゴミ箱、ベビーチェアなどの有無を確認する |
| 7a15c7025c63 | 哺乳瓶消毒セット | pending_review | current KB なし | 哺乳瓶消毒セットや類似備品の有無を確認する |
| 8099f3d84c20 | 補助便座・踏み台 | pending_review | current KB なし | 補助便座、踏み台の有無を確認する |
| b8c185c828c6 | テレビ | pending_review | プロジェクター2台あり | テレビの有無やプロジェクターとの役割差を確認する |
| 32310699e895 | エレベーター | considering_issue | current KB なし | 施設内にエレベーターがあるか確認する |
| d2d6515d19d8 | コーヒーメーカー | considering_issue | 古い履歴に「コーヒーメーカーはございません」あり | 現在もコーヒーメーカーが無いか、代替設備の案内が必要か確認する |
| 0159ea4e1417 | 加湿器・空気清浄機 | pending_review | current KB なし | 加湿器、空気清浄機の有無を確認する |
| 5379b9d798b7 | 救急箱 | pending_review | current KB なし | 救急箱・常備薬の有無を確認する |

## 4. historical operator-review answered corpus

| topic | answer count | answer ids | chunks | notes |
|---|---:|---|---|---|
| 眺望・景観 | 4 | 793a2498eb2d, d54117690f26, 72c8f347f54b, 0749cf55fe83 | HKN001GNSN-001-A, HKN001GNSN-007 | 2階リビング景観 / 温泉景観 / 遮蔽物 / 眺望補足 |
| BBQ雨天・夜間 | 1 | 44b3e335df61 | HKN001GNSN-008, HKN001GNSN-020-C |  |
| Wi-Fi品質 | 1 | 84e6c884fc89 | HKN001GNSN-010 |  |
| アーリーチェックイン条件 | 1 | c729c7453cc0 | HKN001GNSN-023, HKN001GNSN-024 |  |
| キッチン詳細 | 1 | 30f84ba0555a | HKN001GNSN-011 |  |
| ゴミ分別 | 1 | 49bc4f41a51f | HKN001GNSN-034 |  |
| ジェットバス | 1 | 23f52d255117 | HKN001GNSN-018 |  |
| タクシー詳細 | 1 | 3a63b1aa00ba | HKN001GNSN-031 |  |
| フードデリバリー | 1 | 134966ca8c25 | HKN001GNSN-029 |  |
| ペット同伴条件 | 1 | c7bd9a8a4df3 | HKN001GNSN-014, HKN001GNSN-027 |  |
| 温泉特徴と運用 | 1 | 0687ae6b47fd | HKN001GNSN-017 |  |
| 家電備品の個数・場所 | 1 | 21fe6fd12186 | HKN001GNSN-013 |  |
| 外部温浴施設 | 1 | 580c1242f4a7 | HKN001GNSN-019-B |  |
| 間取り・部屋配置 | 1 | a82c237ef704 | HKN001GNSN-005 |  |
| 研修設備 | 1 | 2b53e9256aa3 | HKN001GNSN-009-D |  |
| 娯楽設備の具体内容 | 1 | 561bb4103a2e | HKN001GNSN-009-C |  |
| 周辺スーパー・コンビニ | 1 | 8cf3a5a8a382 | HKN001GNSN-019-A |  |
| 宿泊者情報提出 | 1 | 020364a4dfc2 | HKN001GNSN-026 |  |
| 宿泊人数変更 | 1 | 66312a4e65d6 | HKN001GNSN-032 |  |
| 商用利用・撮影用途 | 1 | efef1496b8b8 | HKN001GNSN-038 |  |
| 寝室・寝具構成 | 1 | 9e0e98de9fe6 | HKN001GNSN-006 |  |
| 多目的室 | 1 | 26899c4efb4f | HKN001GNSN-018, HKN001GNSN-009-C |  |
| 滞在中清掃・タオル交換 | 1 | 799600de13bf | HKN001GNSN-020-D |  |
| 大型車駐車 | 1 | 4a22cf9e59e8 | HKN001GNSN-004-C |  |
| 追加費用の概則 | 1 | 5f6dcf19d41d | HKN001GNSN-037 |  |
| 冬季道路凍結 | 1 | 85a22c6cdd1a | HKN001GNSN-028 |  |
| 動画サービス | 1 | a8e8f27b6c0c | HKN001GNSN-009-B |  |
| 夜間利用制限 | 1 | 4f67e79e9abb | HKN001GNSN-020-C |  |
| 予約変更 | 1 | dceb8cbd6c28 | HKN001GNSN-003 |  |
| 浴室詳細 | 1 | 2e565cb19765 | HKN001GNSN-012-A, HKN001GNSN-012-B |  |

## 5. 使い分け

- live backlog を復旧したい場合:
  - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/backoffice_admin_review_recovery_2026-04-05.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/backoffice_admin_review_recovery_2026-04-05.json)
  - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/scripts/rehydrate_admin_review_state.mjs](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/scripts/rehydrate_admin_review_state.mjs)

- historical operator corpus を監査したい場合:
  - [/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/operator_review_answer_remap/HKN001GNSN.json](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/operator_review_answer_remap/HKN001GNSN.json)
  - この文書

## 6. 次アクション

1. live backlog の業務再開は、`recovery-20260405` namespace を使って進める
2. historical corpus の本文が必要な場合は、VPS 側または別 backup から answer body を回収する
3. `operator/kb/review` の本来件数復元は、この historical corpus を live queue と混同せず別タスクとして扱う
