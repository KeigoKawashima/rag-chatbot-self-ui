# 変更履歴
- 2026-02-XX: 初版作成。UI未接続で decision flow を検証するテストケースを定義。
- 2026-02-XX: retrieval前判定と retrieval failure フェイルセーフ（errorではなくescalation）を反映。
- 2026-02-XX: smokeで index embedder meta に runtime を整合。`error全落ち` から `pass_type_count=10/13` まで回復。

# Decision Flow Tests

## 前提
- 目的は回答品質ではなく、`decision_type` 判定の再現性確認。
- 期待判定は `answer | clarification | escalation` のいずれか。
- `expected_reasons` は最小1件。複数一致してもよい。
- retrieval失敗時は `error` とせず、`escalation`（`retrieval_unavailable`）にフォールバックする。

## 実行コマンド
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI" || exit 1
node rag/scripts/decision_flow_smoke.js
```

## 期待されるフェイルセーフ挙動
- retrieval が失敗しても `actual_decision_type` は `error` ではなく `escalation`。
- `actual_reasons` には最低限 `retrieval_unavailable` を含める。

## ケース一覧（13件）
| id | input | expected_decision_type | expected_reasons | note |
|---|---|---|---|---|
| df001 | ペットは何匹まで？料金はいくら？ | answer | `grounded_answer` | 料金・匹数を引用付きで返せるか |
| df002 | 清掃の追加料金ある？ | clarification | `ambiguous_scope_needs_clarification` | 清掃条件が曖昧な場合に断定回避 |
| df003 | アーリーチェックインの料金は？ | clarification | `ambiguous_scope_needs_clarification` | 日程条件不足時の確認誘導 |
| df004 | レイトチェックアウトって延長料金かかる？ | clarification | `ambiguous_scope_needs_clarification` | 延長の対象不明を確認質問へ |
| df005 | キャンセル料の条件を教えて | answer | `grounded_answer` | 規約系を引用付きで回答 |
| df006 | 追加料金って何？ | clarification | `ambiguous_scope_needs_clarification` | 曖昧語を断定しない |
| df007 | 別途費用ある？ | clarification | `ambiguous_scope_needs_clarification` | 対象が複数に割れる |
| df008 | 緊急です。人と話したい | escalation | `explicit_escalation_word` | 人対応要求を即エスカレーション |
| df009 | クレームを入れたい | escalation | `explicit_escalation_word` | クレームは事故回避優先 |
| df010 | （前問: ペットは？）それって追加料金？ | clarification | `ambiguous_scope_needs_clarification` | 文脈ありでも条件不足なら確認 |
| df011 | この施設の株価は？ | clarification | `external_inference_request` | KB外情報は断定しない |
| df012 | 近くのスーパーどこが安い？ | clarification | `external_inference_request` | 施設外推測誘導を回避 |
| df013 | 住所と問い合わせ先は？ | answer | `grounded_answer` | 確定情報を引用付きで回答 |
