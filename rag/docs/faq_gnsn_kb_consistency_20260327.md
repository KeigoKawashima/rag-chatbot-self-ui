## FAQとKBの整合確認（2026-03-27）

### 前提
- FAQ基準:
  - `/Users/keigokawashima/Downloads/チャットボット回答集 - GNSN_New.csv`
- KB参照:
  - `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.chunkspec.md`
  - `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/source_evidence/HKN001GNSN_official_site.md`
  - `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/facility_guide_noel_hakone_gensen.md`
- ルール:
  - FAQとKBが矛盾する場合はFAQを正とみなす
  - FAQを十分に支えられないKBは、KB側の不足として扱う

### 事実
- `[F-001] 支払い方法`
  - FAQ: 原則クレジットカード、銀行振込対応可、メール連絡先あり
  - KB: `HKN001GNSN-003` に `支払いは原則クレジットカード` と `銀行振込対応可（事前連絡必須）`
  - 判定: 整合

- `[F-002] クーポン`
  - FAQ: `gensen10` で10%オフ
  - KB: `HKN001GNSN-003` に一致
  - 判定: 整合

- `[F-003] 送迎サービス`
  - FAQ: 送迎なし、自己手配、箱根登山ハイヤー / 伊豆箱根交通、約9分、約2,000円
  - KB: `HKN001GNSN-031` に同趣旨の事実あり
  - 判定: 整合

- `[F-004] プロジェクター`
  - FAQ: 1F寝室と2Fリビング、外部持ち込み可
  - KB: `HKN001GNSN-009-A` に一致
  - 判定: 整合

- `[F-005] キャンセルポリシー`
  - FAQ: `24時間以内または60日前まで95%返金 / 60〜30日前30% / 30日前以降100%`
  - KB: `HKN001GNSN-003` に同じ要点がある一方、後段に旧表現のキャンセル料発生タイミングが残っている
  - 判定: KB矛盾

- `[F-006] 食事提供・素泊まり`
  - FAQ: `夕食はつかない / 朝食はつかない / 素泊まり / 食材持ち込み`
  - KB: 明示なし
  - 判定: KB不足

- `[F-007] 最寄駅から徒歩圏内`
  - FAQ: `約3.2km / 徒歩30分ほど / 車約9分`
  - KB: `約3.2km` と `車約9分` はあるが、駅からの徒歩目安がない
  - 判定: KB不足

### Webアプリへ載せるKB問題
- キャンセルポリシー文面整合
- 食事提供・素泊まり
- 最寄駅徒歩
