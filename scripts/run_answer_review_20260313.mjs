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
const dateDir = now.toISOString().slice(0, 10);
fs.mkdirSync(path.resolve('scripts/_logs', dateDir), { recursive: true });
const timestamp = now.toISOString().replace(/[:.]/g, '-');
const outPath = path.resolve('scripts/_logs', dateDir, `answer_review_${timestamp}.md`);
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
