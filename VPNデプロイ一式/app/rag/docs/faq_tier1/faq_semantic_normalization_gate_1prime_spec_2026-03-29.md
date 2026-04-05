# FAQ Semantic Normalization Gate (#1') Spec

## 目的
- cheap signal だけでは direct-hit に使うには危険だが、canonical keyword に読み替えても意味が変わらない query を早めに吸収する
- FAQ に着地しなくても、RAG 側へ canonical topic candidate を渡せるようにする

## 役割
- `candidate_subjects` や `canonical_topic_candidates` を見ながら、
  - canonical topic へ置換しても施設運用上の事実レイヤーと適用ルールが変わらないか
を判定する
- 安全に読み替えられる場合のみ `normalized_topic_candidate` を返す

## 判定基準
- semantic 類似ではなく、`operational equivalence` を見る
- 読み替え後も以下が変わらないなら `safe`
  - 施設側が参照するルール束
  - 判断基準
  - 必要条件
  - 回答の骨子
- 以下のどれかが起きるなら `unsafe`
  - 適用ルールが変わる
  - 条件分岐が落ちる
  - 許可/免責の意味が変わる
  - 対象トピックが未確定なまま canonical topic に押し込まれる

## 最小スキーマ

```json
{
  "semantic_normalization_safe": true,
  "normalized_topic_candidate": "checkin_early",
  "reasoning_brief": "先行入室希望は施設運用上アーリーチェックイン条件と同じルール束で処理される。"
}
```

## 最初の題材
- `サプライズで事前入室して飾り付けしたいのですが可能でしょうか？`
  - `candidate_subjects = ["checkin"]`
  - `normalized_topic_candidate = "checkin_early"`

## 非対象例
- `雨の日に気をつけることはありますか？`
  - 対象トピックが確定していない
  - `semantic_normalization_safe = false`

## 方針
- #1' は direct-hit 判定器ではない
- `semantic_normalization_safe=true` でも FAQ に必ず落とす必要はない
- FAQ に着地しなければ、その canonical topic candidate を持ったまま Tier2 に流してよい
