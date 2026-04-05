# Incident Taxonomy

最終更新: 2026-03-05

## 目的

本番ログから改善対象を一貫した基準で分類し、`KB更新` と `コード修正` を切り分ける。

## L1分類（必須）

1. `kb_gap`
- chunkspec に事実がない/弱い
- 例: 新ルール、運営補足未反映

2. `retrieval_conflict`
- 近接チャンク誤回収・誤採択
- 例: 語彙競合で別用途チャンクに吸着

3. `policy_mismatch`
- deny/escalation/answer の出口意味論不一致
- 例: 困りごと質問が permission-sensitive 側に誤流入

4. `composition_quality`
- 事実は正しいが文面品質が低い
- 例: 同義反復、冗長、接続不自然

5. `latency_regression`
- 精度は維持だが時間が悪化
- 例: 특정経路の LLM 呼び出し増

## L2タグ（任意）

- `single`
- `multi_question`
- `permission_sensitive`
- `followup`
- `conditional`
- `support_trouble`

## 判定ルール

- まず `kb_gap` 判定:
  - citation 先チャンクに必要事実がない場合は `kb_gap`
- 次に `retrieval_conflict`:
  - 必要チャンクが topK 下位/不在、または誤チャンク採択
- 次に `policy_mismatch`:
  - decision_type が意図とズレる
- 次に `composition_quality`:
  - 意味は正しいが表現が低品質
- 速度悪化は並行で `latency_regression`

## 優先度

1. `policy_mismatch`（危険誤回答を防ぐ）
2. `kb_gap`
3. `retrieval_conflict`
4. `latency_regression`
5. `composition_quality`
