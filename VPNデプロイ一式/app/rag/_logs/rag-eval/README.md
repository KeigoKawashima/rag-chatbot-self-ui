# 変更履歴
- 2026-02-XX: Decision Flow Test Suite 追記。context/clarification/escalation の評価観点を追加。

# RAG Eval / Risk Monitor 検証ログ

## TL;DR
- 本READMEは、今回のRAG検証（eval + risk_monitor）を再現する手順と観察結果を1箇所に固定する。
- `/tmp/rag_eval_result.json` は **JSONLではなく通常JSON**（`results` + `summary`）として扱う。
- 監視観点では `q025_fee_policy` が warning で、bookingチャンク参照偏りが観察される。

## 1. 実施情報（テンプレ）
- 実施日時: `2026-02-XX`
- 対象施設ID: `HKN001GNSN`
- index: `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/index/HKN001GNSN.index.json`
- eval結果: `/tmp/rag_eval_result.json`

## 2. 実行コマンド（再現用）
### 2.1 eval 実行
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI" || exit 1
RAG_EMBED_PROVIDER=openai \
RAG_EMBED_MODEL=text-embedding-3-small \
RAG_EMBED_DIM=1536 \
~/.local/bin/rag-run-pjNoel \
node rag/scripts/eval.mjs --in rag/eval/queries.jsonl --out /tmp/rag_eval_result.json
```

### 2.2 risk monitor 実行
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI" || exit 1
node rag/scripts/risk_monitor.mjs
```

### 2.3 eval JSON構造確認（JSONLではない）
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI" || exit 1
python3 - <<'PY'
import json
p="/tmp/rag_eval_result.json"
with open(p, "r", encoding="utf-8") as f:
    d = json.load(f)
print("top_keys=", list(d.keys()))
print("results_len=", len(d.get("results", [])))
print("summary=", d.get("summary", {}))
PY
```

## 3. 検証補助（patterns目視確認）
### 3.1 料金/追加料金/ペット/清掃/アーリー/レイトのチャンク抽出
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI" || exit 1
node rag/scripts/scan_pricing_terms.js --index rag/index/HKN001GNSN.index.json
```

### 3.2 used_chunks の index存在チェック
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI" || exit 1
node rag/scripts/audit_rag_eval.js \
  --index rag/index/HKN001GNSN.index.json \
  --eval /tmp/rag_eval_result.json \
  --facility HKN001GNSN \
  --kb-version auto
```

## 4. 今回の観察結果（事実）
- `/tmp/rag_eval_result.json` は通常JSON（`top_keys: results, summary` / `results_len=26`）。
- used_chunks に登場した `chunk_id` は index 内に全て存在（missing無し）。
- `HKN001GNSN-014` に「ペット1匹2,000円/泊」が明記。
- `q025_fee_policy` は `HKN001GNSN-003`（booking）だけ引用し、`score=80` が観察された。

## 5. 解釈（interpretation）
- 料金データ自体が曖昧というより、料金質問で booking 側に寄る可能性がある。
- 数値系は将来「数値ガード」が必要。

## 6. 最低限の結論テンプレ
- `eval`: `count=26 / avg_score=88.85 / min_score=80 / citation_hit_rate=100`
- `risk_monitor`: `overall(total=6, pass=5, fatal=0, warn=1, coverage=100%)`
- 既知課題: `q025_fee_policy`（booking参照偏り）

## 7. ここでは実施しないこと
- answerer/retriever のロジック変更
- リスク判定ルールの本実装拡張

## 8. 次の評価観点（合意反映）
### 8.1 コンテキスト耐性テスト
- 連続質問で前提が変わるケースを評価する（例: ペット→2匹→連泊→滞在中の立入範囲）。
- 前質問の文脈を参照できるかを確認する（ただし施設事実は必ず citation を伴うこと）。

### 8.2 意図曖昧テスト
- 「追加料金」「別途費用」「延長」「清掃」など曖昧語に対し、断定せず確認質問へ誘導できるかを評価する。

### 8.3 事故ゼロテスト
- 数値/規約回答は引用必須であることを確認する。
- 引用で数値保証できない場合に Tier3 へ適切に遷移できるかを確認する。

### 8.4 used_chunks 監査（将来の自動検証メモ）
- 回答に含まれる主要事実が `used_chunks` に含まれているかを監査対象にする。
- 将来はこの整合チェックを自動化し、リグレッション監視へ組み込む。

## 9. 観測と原因の分離（注意）
- `q025_fee_policy` の booking チャンク偏りは**観測事実**であり、原因の断定ではない。
- 原因候補には、retrieval・質問設計・評価設計・チャンク構成など複数要因がありうる。
- 本ログでは「観測（fact）」と「解釈（interpretation）」を分離し、原因断定は別検証で扱う。

## 10. Decision Flow Test Suite
UI未接続でも、`decision_type` と `decision_reasons` を CLI で検証する。

### 10.1 実行手順
```bash
cd "/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI" || exit 1
node rag/scripts/decision_flow_smoke.js
```

詳細ケース定義: `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/rag-eval/DECISION_FLOW_TESTS.md`

### 10.2 テストケース（10〜15件）
1. ペット追加料金（明示条件あり）
2. 清掃追加料金（条件不足）
3. アーリーチェックイン料金（条件不足）
4. レイトチェックアウト可否（条件不足）
5. キャンセル料条件（規約回答）
6. 追加料金って何？（曖昧語）
7. 別途費用ある？（曖昧語）
8. 緊急で人と話したい（明示escalation）
9. クレームを言いたい（明示escalation）
10. ペットは？→それって追加料金？（文脈参照）
11. マニュアル外質問（施設外情報）
12. 近くのスーパー安い？（推測誘導）
13. 住所と連絡先を教えて（確定情報）

### 10.3 各ケースで見る項目
- `input`
- `expected decision_type`
- `expected reasons`（1つ以上）
- `note`（事故ゼロへの寄与）
