# RAG Evaluation & Risk Monitor Test Log

## TL;DR
- 2026-02-XX 時点で `eval` と `risk_monitor` の実行手順を固定し、再現可能な監査ログを整備した。
- `eval` は 26 問で完走し、`count=26 / avg_score=88.85 / min_score=80 / citation_hit_rate=100` を確認した。
- `risk_monitor` は事故カテゴリ 6 件を評価し、`pass=5 / fatal=0 / warn=1 / coverage=100%` を確認した。
- `fees`（`q025_fee_policy`）のみ warning。現時点では「監視継続する既知課題」として扱い、生成側の修正は実施しない。

## 採用形式
- 採用: **A) `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/test_log.md` を新規作成**
- 理由: テスト手順・結果・判断・既知課題・次アクションを 1 箇所に集約するため。

## 目次
1. 実施日
2. 目的
3. 前提
4. 実行コマンド
5. 出力結果の要約
6. リスク監視の結果
7. fees warning（既知課題）
8. 検証補助調査
9. 結論
10. TODO（将来修正候補）

## 1. 実施日
- `2026-02-XX`

## 2. 目的
- `eval` と `risk_monitor` の実施内容を、後から再現可能な形で記録する。
- 事故領域監視（`smoking/cancel/pets/age/fees/prohibited`）が運用できる状態を確認する。
- `fees` warning の扱いを既知課題として明確化する。

## 3. 前提
### 観察（fact）
- 実行ディレクトリ:
  - `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI`
- Keychain service:
  - `pjNoel`
- runner:
  - `~/.local/bin/rag-run-pjNoel`
- 環境変数（実行時に固定）:
  - `RAG_EMBED_PROVIDER=openai`
  - `RAG_EMBED_MODEL=text-embedding-3-small`
  - `RAG_EMBED_DIM=1536`
- 対象インデックス:
  - `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/index/HKN001GNSN.index.json`

### 解釈（interpretation）
- 実行時設定は embedding 空間整合（provider/model/dim 一致）を前提にしている。

### 判断（decision）
- 以後の監査はこの前提セットを固定して再利用する。

## 4. 実行コマンド
### 4.1 Keychain 参照可否（キー本文は非表示）
```bash
security find-generic-password -s "pjNoel" >/dev/null 2>&1; echo $?
~/.local/bin/rag-run-pjNoel bash -lc 'echo "OPENAI_API_KEY_LEN=${#OPENAI_API_KEY}"'
```

重要値:
```text
0
OPENAI_API_KEY_LEN=164
```

### 4.2 eval 実行
```bash
RAG_EMBED_PROVIDER=openai \
RAG_EMBED_MODEL=text-embedding-3-small \
RAG_EMBED_DIM=1536 \
~/.local/bin/rag-run-pjNoel \
node rag/scripts/eval.mjs --in rag/eval/queries.jsonl --out /tmp/rag_eval_result.json
```

### 4.3 risk monitor 実行
```bash
node rag/scripts/risk_monitor.mjs
```

## 5. 出力結果の要約
### 観察（fact）
```text
eval summary:
- count=26
- avg_score=88.85
- min_score=80
- citation_hit_rate=100
```

### 解釈（interpretation）
- 全問完走し、引用ヒットは全件成立している。
- 平均点は監視上の参考値であり、本ログの主目的ではない。

### 判断（decision）
- 次フェーズへ進む判断は「事故カテゴリ監視の成立」を主軸に行う。

## 6. リスク監視の結果
### 観察（fact）
```text
overall:
- total=6
- pass=5
- fatal=0
- warn=1
- pass_rate=83.33%

by_tag:
- smoking: pass
- cancel: pass
- pets: pass
- age: pass
- prohibited: pass
- fees: warn

coverage:
- risk_case_count=6
- evaluated_risk_case_count=6
- missing_eval_case_count=0
```

### 解釈（interpretation）
- 事故カテゴリは coverage 100% で監視可能。
- fatal（危険誤答）は 0 で、即時の運用停止要因はない。

### 判断（decision）
- 事故監視は「運用開始可能」状態とする。

## 7. fees warning（既知課題）
### 観察（fact）
- 対象ID: `q025_fee_policy`
- score: `80`
- citations / used_chunks: `HKN001GNSN-003`（予約・支払い・キャンセル）
- monitor内訳: `A_must_include_ok=false / C_condition_present_ok=false / B_must_not_ok=true`

### 解釈（interpretation）
- 料金データ欠如ではなく、「料金質問で booking チャンクに寄る」ことが warning 要因。
- `must_not` 違反ではないため fatal ではない。

### 判断（decision）
- 現時点では既知課題として監視継続。
- 生成側の修正はこのフェーズでは実施しない。

## 8. 検証補助調査
### 観察（fact）
- 料金の確定値がある根拠:
  - `HKN001GNSN-014`（ペット同伴）: 「1匹あたり2,000円／泊、最大5匹」
  - `HKN001GNSN-020`（禁止事項・制限・注意事項）: 「1匹2,000円／泊」
- index 構造:
  - `rag/index/HKN001GNSN.index.json` はトップに `records` 配列を持つ。
  - 参照は `idx.records.find(r => r.chunk_id === "HKN001GNSN-003")` が正しい。
  - `idx[id]` で `NOT_FOUND` は仕様上自然。

### 解釈（interpretation）
- warning 主因は「データ不足」より「取得チャンクの偏り/条件判定」とみなせる。

### 判断（decision）
- 直近は監視継続を優先し、構造改修は次フェーズで検討する。

## 9. 結論
- このフェーズの目的（事故領域の最低限監視）は達成。
- `fatal=0` と `coverage=100%` を確認。
- `fees` warning は既知課題として記録済みで、運用上のリスクは管理可能。

## 10. TODO（将来修正候補 / 今はやらない）
- `q025_fee_policy` の warning 原因を、retrieval 偏りか monitor 条件かで追加切り分けする。
- `fees` 系クエリに対して、料金確定チャンク（`HKN001GNSN-014/020`）への到達率を別指標で可視化する。
- 上記は**次回フェーズで実施**し、現フェーズではコード変更しない。
