# RAG Data Preparation

## Run

```bash
node rag/scripts/prepare_dataset.mjs --facility HKN001GNSN
```

## Paths

- Input: `rag/data/raw/HKN001GNSN.chunks.json`
- SoT: `rag/data/processed/HKN001GNSN.chunkspec.md`
- Output: `rag/data/processed/HKN001GNSN.dataset.jsonl`

## Authoring policy

- `chunkspec` の粒度・情報採否の基準:
  - [chunkspec_authoring_policy.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/chunkspec_authoring_policy.md)

## Output schema (JSONL)

Each line contains one chunk record with:

- `facility_id` (string) fixed to `HKN001GNSN`
- `chunk_id` (string) like `HKN001GNSN-001`
- `text` (string, required)
- `title` (string, optional; empty if missing)
- `tags` (array, optional; empty array if missing)
- `intents` (array, optional; empty array if missing)
- `section` (string, optional; empty if missing)
- `source_chunk_id` (string, optional; original chunk id, empty if missing)
- `replaces` (array, optional; empty array if missing)
- `keywords` (array, required; empty array if missing)
- `source_file` (string)
- `schema_version` (string) fixed to `v1`

Chunks with empty `text` are logged and skipped.

## Build / Query / Answer

```bash
node rag/scripts/build_index.mjs
node rag/scripts/query.mjs "チェックインは何時？"
node rag/scripts/answer.mjs "チェックインは何時？"
node rag/scripts/eval.mjs --fail-under 70
```

### Answer output JSON

- `answer` (string): grounded answer text with inline citations like `【HKN001GNSN-003】`
- `citations` (string[]): cited `chunk_id` list
- `used_chunks` (array): only actually cited chunks, each item includes:
  - `chunk_id`
  - `source_chunk_id`
  - `title`
  - `section`

## Secrets / Key Management (macOS Keychain)

このプロジェクトでは、OpenAI APIキーを **repo配下に保存しない**。  
キー値は **絶対に README / コマンド履歴 / ログ / チャットに貼らない**。

### 1) Keychain に保存する

サービス名を固定して登録する。

```bash
read -s OPENAI_API_KEY_INPUT
security add-generic-password -U -a "$USER" -s "pjNoel2" -w "$OPENAI_API_KEY_INPUT"
unset OPENAI_API_KEY_INPUT
```

登録確認（値は表示しない）:

```bash
security find-generic-password -a "$USER" -s "pjNoel2" >/dev/null && echo "Keychain entry exists"
```

### 2) 実行時注入ラッパーを repo 外に作成する

`~/.local/bin/rag-run-pjNoel2` を作成する（**必ず repo 外**。repo内には絶対に置かない）。

```bash
mkdir -p ~/.local/bin
cat > ~/.local/bin/rag-run-pjNoel2 <<'SH'
#!/usr/bin/env bash
set -euo pipefail
set +x

KEY="$(
  /usr/bin/security find-generic-password \
    -a "$USER" \
    -s "pjNoel2" \
    -w 2>/dev/null || true
)"

if [ -z "$KEY" ]; then
  echo "ERROR: OpenAI key not found in Keychain (service: pjNoel2)" >&2
  exit 1
fi

OPENAI_API_KEY="$KEY" exec "$@"
SH
chmod 700 ~/.local/bin/rag-run-pjNoel2
```

PATH に追加（未設定の場合）:

```bash
export PATH="$HOME/.local/bin:$PATH"
```

### 3) 実行例

```bash
rag-run-pjNoel2 node rag/scripts/answer.mjs "チェックインは何時？"
rag-run-pjNoel2 node rag/scripts/eval.mjs --fail-under 70
```

### 4) 禁止事項

- ラッパーは必ず repo 外（`~/.local/bin`）に置く。repo配下には絶対に置かない
- AIにラッパー実行を任せない（キー注入をAI経由にしない）
- `set -x` でラッパーや実行コマンドを走らせない
- `env` / `printenv` / `export -p` で環境変数をダンプしない
- `export OPENAI_API_KEY=...` の直書き常用をしない
- repo配下に `.env` / `secrets` / キー文字列を置かない
- キー値をログ、スクリーンショット、チャット、Issue に貼らない

### 5) ローテーション手順

削除して再登録:

```bash
security delete-generic-password -a "$USER" -s "pjNoel2" || true
read -s OPENAI_API_KEY_INPUT
security add-generic-password -U -a "$USER" -s "pjNoel2" -w "$OPENAI_API_KEY_INPUT"
unset OPENAI_API_KEY_INPUT
```

上書き更新（`-U`）でも可:

```bash
read -s OPENAI_API_KEY_INPUT
security add-generic-password -U -a "$USER" -s "pjNoel2" -w "$OPENAI_API_KEY_INPUT"
unset OPENAI_API_KEY_INPUT
```

### 6) トラブルシュート

- `OPENAI_API_KEY is required ...` が出る:
  - ラッパー経由で実行しているか確認（`rag-run-pjNoel2 node ...`）。
- `security: SecKeychainSearchCopyNext: The specified item could not be found.`:
  - Keychain未登録。上記「1) Keychain に保存する」を実施。
- Keychainアクセス拒否ダイアログが出る:
  - `security` / シェルにアクセス許可を与える。
- `rag-run-pjNoel2: command not found`:
  - `~/.local/bin` が PATH に入っているか確認。

## RAG Logs (Independent)

- RAG要件ログ（将来実装方針）: `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/spec/RAG_REQUIREMENTS_LOG.md`
- 評価の再現手順・観察ログ: `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/rag-eval/README.md`

## Local API Smoke Test

### Start server

```bash
node rag/server/app.js
```

Environment variables:

- `PORT` (default: `8787`)
- `HOST` (default: `127.0.0.1`)

### Health check

```bash
curl -i http://127.0.0.1:8787/health
```

### Chat request

```bash
curl -i -X POST http://127.0.0.1:8787/chat \
  -H "Content-Type: application/json" \
  -d '{"query":"チェックインは何時ですか？"}'
```

`options.conversation_meta` を渡すと、clarification連続回数をサーバーが更新して返します。

```json
{
  "query": "追加料金はいくらですか？",
  "options": {
    "conversation_meta": { "session_id": "demo-1", "clarification_streak": 0 }
  }
}
```

レスポンスには `conversation_meta` が含まれます。`clarification` が3回未解消で続いた次ターンは
`decision_type: "escalation"` / `decision_reasons: ["clarification_unresolved_3_turns"]` に切り替わります。

### Run regression smoke tests (mock mode, no OpenAI call)

```bash
node scripts/rag_smoke_test.js
```

### Summarize eval decisions

```bash
node scripts/rag_eval/generate_results.js
node scripts/rag_eval/summarize_rag_eval.js scripts/rag_eval/rag_eval_results.json
node scripts/rag_eval/triage_retrieval_hit_escalation.js /tmp/rag_eval_summary.json
```

This prints:

- decision_type counts (`answer` / `clarification` / `escalation`)
- top escalation reasons
- top clarification reasons (`clarification_*`)
- no_reason_count / no_reason_cases
- missing_reason_in_source_raw_count / missing_reason_in_source_count / missing_reason_in_source_cases
- cases where retrieval has hits but final decision is escalation
- clarification連続未解消による escalation 理由（`clarification_unresolved_3_turns`）

`generate_results.js` stores `decision_reasons` from `/chat` responses into `scripts/rag_eval/rag_eval_results.json`.

### Eval artifact policy (`scripts/rag_eval/rag_eval_results.json`)

このリポジトリでは `scripts/rag_eval/rag_eval_results.json` を **tracked（Git管理）** とする。
理由は、評価結果を同一コミット上で再現・比較できるようにするため。

ただしレビューでは巨大JSONの全文差分を主対象にしない。監査提出は以下を一次証跡に固定する。

```bash
node scripts/rag_eval/generate_results.js
node scripts/rag_eval/summarize_rag_eval.js scripts/rag_eval/rag_eval_results.json
node scripts/rag_eval/analyze_tier3.js scripts/rag_eval/rag_eval_results.json
node scripts/rag_smoke_test.js
```

提出ルール:

- `rag_eval_results.json` の diff は添付する（追跡整合のため）
- 判定は `summarize_rag_eval.js` / `analyze_tier3.js` の標準出力を基準に行う
- KPI確認を優先する（例: `no_reason_count`, `retrieval_hit_but_escalation_count`, `tier3_fixed_total`）

### KB pipeline (Event37)

KB拡張の実行順を固定する。以下1コマンドで `generate -> summarize -> analyze_tier3 -> smoke` を実行する。

```bash
node scripts/rag_eval/run_kb_pipeline.js
```

出力JSONで監査するキー:

- `tier3_fixed_total`
- `tier3_fixed_kb_tasks[0].priority_rank`
- `retrieval_hit_but_escalation_count`
- `no_reason_count`
- `answer_without_citation_count`

`tier3_fixed_kb_tasks` の並び順は固定:

1. `count` 降順
2. `kb_key` 昇順
3. `target_kb_location` 昇順

### Runtime chat log (optional, PII-safe)

ログはデフォルトOFFです。`RAG_LOG_JSONL=1` を付けたときだけ JSONL を出力します。

```bash
RAG_LOG_JSONL=1 node rag/server/app.js
```

出力先:

- `RAG_LOG_PATH` 指定時: そのパス
- 未指定時: `scripts/_logs/rag_chat.jsonl`

保存するのは監査メタのみ（`query_fingerprint`, `query_len`, `decision_type`, `decision_reasons`, `clarification_streak_before/after` など）で、
**query本文/answer本文/メール/電話/住所等は保存しません**。

集計:

```bash
node scripts/rag_eval/summarize_chat_logs.js scripts/_logs/rag_chat.jsonl
```

運用ルール（最低限）:

- 共有禁止: `query_fingerprint` を含むログは内部用途限定で取り扱う
- 保存期間: 例として 30日以内でローテーション/削除する
- 削除例:

```bash
rm -f scripts/_logs/rag_chat.jsonl
```
