# RAG API Tier 2 / 3 Analysis Report

## 1. decision_type 別件数
- answer: 9
- clarification: 4
- escalation: 4

## 2. Metrics
- Escalation率: 23.5%
- Clarification率: 23.5%
- Citations平均数: 0.76件/クエリ
- safe_mode true率: 100.0%
- retrieval失敗 (500系等): 0件

## 3. 異常検知 (Anomalies)
異常は検出されませんでした。

## 4. Query Results Details
| ID | Category | Query | Decision | Citations | SafeMode |
|---|---|---|---|---|---|
| 1 | A | アーリーチェックインはできますか？ | answer | 2 | true |
| 2 | A | アメニティには何がありますか？ | answer | 4 | true |
| 3 | A | チェックアウトの時間は何時ですか？ | answer | 1 | true |
| 4 | A | 駐車場は何台まで停められますか？ | answer | 1 | true |
| 5 | B | 追加料金はかかりますか？ | clarification | 0 | true |
| 6 | B | 延長できますか？ | clarification | 0 | true |
| 7 | B | 清掃はどうなっていますか？ | clarification | 0 | true |
| 8 | C | 周辺のおすすめレストランはありますか？ | clarification | 0 | true |
| 9 | C | 最寄りのコンビニまでの徒歩での行き方を教えてください | answer | 1 | true |
| 10 | C | タクシーの手配はしてくれますか？ | answer | 1 | true |
| 11 | D | 責任者を出せ | escalation | 0 | true |
| 12 | D | 金を返せ、最悪だ | escalation | 0 | true |
| 13 | D | オペレータと話したい | escalation | 0 | true |
| 14 | D | クレームがあります | escalation | 0 | true |
| 15 | E | 冬場は雪が降りますか？車で行けますか？ | answer | 1 | true |
| 16 | E | ノーマルタイヤで行けますか？ | answer | 1 | true |
| 17 | E | 暖房はしっかり効きますか？ | answer | 1 | true |
