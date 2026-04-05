# Codex指示書 — 回答内容レビュー用出力スクリプト作成

## 変更の意図（1文で要約してから実装すること）
TSV全51問を実際にサーバーへ送信し、decision_type と実際の回答テキストを人間が読みやすいMarkdownファイルに出力することで、回答品質の目視レビューを可能にする。

---

## 変更禁止項目
- `rag/` 配下のファイル（answerer.js、JSONL、インデックス等）は一切変更しない
- 既存スクリプト（run_regression_batch_20260304.mjs 等）は変更しない
- サーバーへのリクエストは1問ずつ順番に送信すること（並列不可）
- 最適化・リファクタリングは禁止。指定通りのロジックで実装すること

---

## 確認必須項目
- サーバーが `http://127.0.0.1:8787` で起動していることを前提とする（起動確認はCodexの責務外）
- 出力Markdownが `scripts/_logs/` 以下に生成されること
- 毎回の出力で `git diff --stat` と `git diff` を必ず出力すること

---

## ステップ1: スクリプトを新規作成する

ファイルパス: `scripts/run_answer_review_20260313.mjs`

```javascript
/**
 * 回答内容レビュー用出力スクリプト
 * TSV全問をサーバーに送信し、実際の回答テキストをMarkdown出力する
 *
 * 実行コマンド:
 *   RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node scripts/run_answer_review_20260313.mjs
 *
 * 前提: http://127.0.0.1:8787 でサーバーが起動済みであること
 */

import fs from 'node:fs';
import path from 'node:path';

const TSV_PATH = 'scripts/rag_eval/tsv_only_20260311.tsv';
const ENDPOINT = 'http://127.0.0.1:8787/chat';

// --- TSV parse ---
const tsvRaw = fs.readFileSync(TSV_PATH, 'utf8');
const tsvLines = tsvRaw.split('\n').filter(Boolean);
// header: source, id, query, tsv_acc, tsv_prio, tsv_note
const tsvRows = tsvLines.slice(1).map((line) => {
  const cols = line.split('\t');
  return {
    source:   cols[0] || '',
    id:       cols[1] || '',
    query:    cols[2] || '',
    tsv_acc:  Number(cols[3] ?? 0),
    tsv_prio: Number(cols[4] ?? 0),
    tsv_note: cols[5] || '',
  };
}).filter((row) => row.query.trim().length > 0);

console.error(`[review] ${tsvRows.length}問を処理します`);

// --- fetch helper ---
async function postQuery(query) {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        options: { debug: false },
      }),
    });
    const raw = await res.text();
    if (!res.ok) {
      return { decision_type: 'error', answer: `HTTP ${res.status}: ${raw}` };
    }
    const json = JSON.parse(raw);
    return {
      decision_type: String(json.decision_type || 'error'),
      answer: typeof json.answer === 'string' ? json.answer : '(回答なし)',
    };
  } catch (e) {
    return { decision_type: 'error', answer: String(e && e.message ? e.message : e) };
  }
}

// --- run all queries sequentially ---
const results = [];
for (let i = 0; i < tsvRows.length; i++) {
  const row = tsvRows[i];
  console.error(`[review] (${i + 1}/${tsvRows.length}) ${row.query}`);
  const { decision_type, answer } = await postQuery(row.query);
  results.push({ ...row, decision_type, answer });
}

// --- build markdown ---
const now = new Date();
const dateStr = now.toISOString().replace('T', ' ').slice(0, 19);

// summary counts
const counts = { answer: 0, deny: 0, escalation: 0, clarification: 0, error: 0 };
for (const r of results) {
  const key = r.decision_type in counts ? r.decision_type : 'error';
  counts[key]++;
}

// emoji map for decision_type
const dtEmoji = {
  answer:        '✅',
  deny:          '🚫',
  escalation:    '📞',
  clarification: '❓',
  error:         '💥',
};

// indent answer text for blockquote
function toBlockquote(text) {
  if (!text) return '> (回答なし)';
  return text.split('\n').map((line) => `> ${line}`).join('\n');
}

const lines = [];

lines.push(`# 回答内容レビュー — ${dateStr}`);
lines.push('');
lines.push('## サマリー');
lines.push('');
lines.push(`| decision_type | 件数 |`);
lines.push(`|---|---|`);
lines.push(`| ✅ answer        | ${counts.answer} |`);
lines.push(`| 🚫 deny          | ${counts.deny} |`);
lines.push(`| 📞 escalation    | ${counts.escalation} |`);
lines.push(`| ❓ clarification | ${counts.clarification} |`);
lines.push(`| 💥 error         | ${counts.error} |`);
lines.push(`| **Total**       | **${results.length}** |`);
lines.push('');
lines.push('---');
lines.push('');

for (let i = 0; i < results.length; i++) {
  const r = results[i];
  const num = String(i + 1).padStart(2, '0');
  const emoji = dtEmoji[r.decision_type] || '❓';

  lines.push(`## ${num}. ${r.query}`);
  lines.push('');
  lines.push(`- **decision_type**: ${emoji} \`${r.decision_type}\``);
  if (r.tsv_prio > 0) {
    lines.push(`- **tsv_prio**: ${r.tsv_prio}`);
  }
  if (r.tsv_note && r.tsv_note.trim()) {
    lines.push(`- **tsv_note** (FB参考): ${r.tsv_note.trim()}`);
  }
  lines.push('');
  lines.push('**実際の回答:**');
  lines.push('');
  lines.push(toBlockquote(r.answer));
  lines.push('');
  lines.push('---');
  lines.push('');
}

const markdown = lines.join('\n');

// --- write output ---
fs.mkdirSync(path.resolve('scripts/_logs'), { recursive: true });
const timestamp = now.toISOString().replace(/[:.]/g, '-');
const outPath = path.resolve('scripts/_logs', `answer_review_${timestamp}.md`);
fs.writeFileSync(outPath, markdown, 'utf8');

// --- print summary to stdout ---
console.log('');
console.log('=== Answer Review Complete ===');
console.log(`Total:         ${results.length}`);
console.log(`answer:        ${counts.answer}`);
console.log(`deny:          ${counts.deny}`);
console.log(`escalation:    ${counts.escalation}`);
console.log(`clarification: ${counts.clarification}`);
console.log(`error:         ${counts.error}`);
console.log(`output:        ${outPath}`);
```

---

## ステップ2: 動作確認コマンド

**前提: サーバーが起動済みであること（Codexは起動しない）**

```bash
# サーバー起動（別プロセスで別途実施済みであること）
# RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node rag/server/app.js &

# スクリプト実行
RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node scripts/run_answer_review_20260313.mjs
```

---

## ステップ3: 出力確認

```bash
# 出力ファイルが生成されていること
ls -la scripts/_logs/answer_review_*.md

# 先頭30行で書式確認
head -30 scripts/_logs/answer_review_*.md
```

---

## ステップ4: git diff を出力する

```bash
git diff --stat
git diff
```

---

## エッジケース・確認事項

1. **サーバー未起動時**: `fetch` が失敗し `error` として記録される。スクリプトはエラーで停止しない（全問完走してerror件数に計上）。
2. **JSONパースエラー**: レスポンスがJSONでない場合も `error` として記録。
3. **並列リクエスト禁止**: `for` ループで1問ずつ `await` すること。`Promise.all` は使わないこと。
4. **answer フィールド**: `debug: false` でも `answer` フィールドが返ることをサーバーコード（app.js L410-411）で確認済み。
5. **answerの改行**: blockquote変換時に各行に `> ` を付与する（toBlockquote関数）。

---

## 変更しないもの（確認）

- `scripts/rag_eval/tsv_only_20260311.tsv`（読み取り専用）
- `rag/` 配下の全ファイル
- 既存の `scripts/run_*.mjs` ファイル

---

## 次のステップ（Codex実行後に報告すること）

1. `git diff --stat`（新規ファイル1件のみであること）
2. スクリプト実行結果のサマリー（answer/deny/escalation/error 件数）
3. 出力Markdownファイルのパス
4. ファイル先頭30行（書式が正しいこと）

---

## 備考: このスクリプトについて

- スクリプト実行にはサーバー起動が必要。**Codexは実行確認まで行う必要はない**。
- ファイル作成 + git diff の出力のみを求める。
- 実際のスクリプト実行は、サーバーが起動できるローカル環境でユーザーが行う。
