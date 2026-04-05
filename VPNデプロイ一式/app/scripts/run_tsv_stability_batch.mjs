import fs from 'node:fs';
import path from 'node:path';

const TSV_PATH = 'scripts/rag_eval/tsv_only_20260311.tsv';
const ENDPOINT = 'http://127.0.0.1:8787/chat';
const PASSES = 3;

// --- TSV parse ---
const tsvRaw = fs.readFileSync(TSV_PATH, 'utf8');
const tsvLines = tsvRaw.split('\n').filter(Boolean);
const tsvHeader = tsvLines[0].split('\t'); // source, id, query, tsv_acc, tsv_prio, tsv_note
const tsvRows = tsvLines.slice(1).map((line) => {
  const cols = line.split('\t');
  return {
    source: cols[0] || '',
    id: cols[1] || '',
    query: cols[2] || '',
    tsv_acc: Number(cols[3] ?? 0),
    tsv_prio: Number(cols[4] ?? 0),
    tsv_note: cols[5] || '',
  };
}).filter((row) => row.query.trim().length > 0);

// --- per-query result accumulator ---
// Map: query -> { meta, passResults: [] }
const accumulator = new Map();
for (const row of tsvRows) {
  accumulator.set(row.query, {
    meta: { tsv_acc: row.tsv_acc, tsv_prio: row.tsv_prio, tsv_note: row.tsv_note },
    passResults: [],
  });
}

// --- fetch helper ---
async function postQuery(query) {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, options: { debug: false } }),
    });
    const raw = await res.text();
    if (!res.ok) return 'error';
    const json = JSON.parse(raw);
    return String(json.decision_type || 'error');
  } catch (_e) {
    return 'error';
  }
}

// --- 3 passes ---
const now = new Date();
const dateDir = now.toISOString().slice(0, 10);
fs.mkdirSync(path.resolve('scripts/_logs', dateDir), { recursive: true });
const timestamp = now.toISOString().replace(/[:.]/g, '-');
const outPath = path.resolve('scripts/_logs', dateDir, `tsv_stability_${timestamp}.jsonl`);

for (let pass = 1; pass <= PASSES; pass++) {
  for (const row of tsvRows) {
    const decision_type = await postQuery(row.query);
    accumulator.get(row.query).passResults.push({ pass, decision_type });
    console.error(`[pass${pass}] ${row.query} → ${decision_type}`);
  }
}

// --- compute stability & write JSONL ---
const outputRows = [];
for (const row of tsvRows) {
  const entry = accumulator.get(row.query);
  const decisions = entry.passResults.map((r) => r.decision_type);
  const allSame = decisions.every((d) => d === decisions[0]);
  const stability = allSame ? 'stable' : 'flaky';
  const stable_decision = allSame ? decisions[0] : null;
  const outputRow = {
    query: row.query,
    tsv_acc: entry.meta.tsv_acc,
    tsv_prio: entry.meta.tsv_prio,
    tsv_note: entry.meta.tsv_note,
    pass_results: entry.passResults,
    stability,
    stable_decision,
  };
  outputRows.push(outputRow);
  fs.appendFileSync(outPath, `${JSON.stringify(outputRow)}\n`);
}

// --- summary ---
const stableAnswer       = outputRows.filter((r) => r.stability === 'stable' && r.stable_decision === 'answer').length;
const stableDeny         = outputRows.filter((r) => r.stability === 'stable' && r.stable_decision === 'deny').length;
const stableEscalation   = outputRows.filter((r) => r.stability === 'stable' && r.stable_decision === 'escalation').length;
const stableClarification= outputRows.filter((r) => r.stability === 'stable' && r.stable_decision === 'clarification').length;
const flakyRows          = outputRows.filter((r) => r.stability === 'flaky');
const highPrioProblems   = outputRows.filter((r) => r.tsv_prio >= 2 && r.stable_decision !== 'answer');

console.log('');
console.log('=== TSV Stability Report ===');
console.log(`Total: ${outputRows.length}`);
console.log(`stable_answer:        ${stableAnswer}`);
console.log(`stable_deny:          ${stableDeny}`);
console.log(`stable_escalation:    ${stableEscalation}`);
console.log(`stable_clarification: ${stableClarification}`);
console.log(`flaky:                ${flakyRows.length}`);
console.log(`log: ${outPath}`);

if (flakyRows.length > 0) {
  console.log('');
  console.log('--- Flaky Queries ---');
  for (const r of flakyRows) {
    const passStr = r.pass_results.map((p) => p.decision_type).join('/');
    console.log(`[prio=${r.tsv_prio}] ${r.query}  (${passStr})`);
  }
}

if (highPrioProblems.length > 0) {
  console.log('');
  console.log('--- High Priority Failures (tsv_prio >= 2, not stable_answer) ---');
  for (const r of highPrioProblems) {
    const label = r.stability === 'flaky'
      ? 'flaky'
      : `stable_${r.stable_decision}`;
    console.log(`[acc=${r.tsv_acc}, prio=${r.tsv_prio}] ${r.query}  → ${label}`);
  }
}
