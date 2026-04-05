const fs = require('fs');
const path = require('path');
const { classifyIntentLayer } = require('../../rag/src/answerer/intentLayer.js');
const { detectTopicKeys } = require('../../rag/src/answerer/multiQuestionFlow.js');

const DEFAULT_INPUT_FILES = [
  'scripts/_logs/rag_regression_batch_20260304_2026-03-11T10-23-09-084Z.jsonl',
  'scripts/_logs/rag_regression_batch_20260304_2026-03-11T11-00-40-916Z.jsonl',
  'scripts/_logs/rag_regression_batch_20260304_2026-03-11T11-11-47-651Z.jsonl',
];
const cliFiles = process.argv.slice(2).filter(Boolean);
const INPUT_FILES = cliFiles.length > 0 ? cliFiles : DEFAULT_INPUT_FILES;

const OUT_PATH = path.resolve('scripts/_logs/shadow_mismatch_analysis.md');

function readJsonl(filePath) {
  return fs
    .readFileSync(filePath, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function normalizeBool(v) {
  return Boolean(v);
}

function normalizeScope(v) {
  const s = String(v || '').trim();
  return s || 'none';
}

function normalizeTopicKeys(arr) {
  return [...new Set((Array.isArray(arr) ? arr : []).map((v) => String(v || '').trim()).filter(Boolean))].sort();
}

function compareTopicKeys(a, b) {
  const sa = normalizeTopicKeys(a);
  const sb = normalizeTopicKeys(b);
  return JSON.stringify(sa) === JSON.stringify(sb);
}

function formatPattern(values) {
  return values.map((v) => (v ? '✓' : '✗')).join(' / ');
}

function keyForRow(row) {
  if (row.kind === 'single') return `single::${row.id}`;
  return `session::${row.session_id}::${row.id}`;
}

const runs = INPUT_FILES.map((p) => {
  const rows = readJsonl(path.resolve(p));
  const map = new Map();
  for (const row of rows) {
    const response = row.response || {};
    const debug = response.debug_retrieval || {};
    const shadow = debug.query_analysis_shadow || {};
    const unified = (shadow && shadow.unified_result) || {};
    const query = String(row.query || '');
    const currentIntent = classifyIntentLayer(query);
    const currentTopics = detectTopicKeys(query);
    map.set(keyForRow(row), {
      query,
      id: row.id,
      kind: row.kind,
      session_id: row.session_id || '',
      unified,
      debug,
      currentIntent,
      currentTopics,
    });
  }
  return map;
});

const keys = [...runs[0].keys()];
const mismatchRows = [];
let intentMismatchCount = 0;
let topicMismatchCount = 0;
let outsideMismatchCount = 0;
let needsFillMismatchCount = 0;
const TARGET_QUERIES = [
  '近くに歩いて行ける距離のコンビニはありますか？',
  '一番近い温泉施設はどこですか？',
  'おすすめのランチスポットを教えてください。',
];
const targetRows = new Map();

for (const key of keys) {
  const rows = runs.map((run) => run.get(key));
  const query = rows[0].query;
  const unifiedScopes = rows.map((r) => normalizeScope(r.unified.rewrite_scope));
  const currentScopes = rows.map((r) => normalizeScope((r.debug.rewrite_scope || {}).scope));
  const scopeMismatch = rows.map((_, i) => unifiedScopes[i] !== currentScopes[i]);

  const unifiedNeeds = rows.map((r) =>
    normalizeBool(((r.unified.query_completeness || {}).needs_context_fill))
  );
  const currentNeeds = rows.map((r) =>
    normalizeBool((((r.debug.query_completeness || {}).needs_context_fill)))
  );
  const needsMismatch = rows.map((_, i) => unifiedNeeds[i] !== currentNeeds[i]);

  const unifiedIntentFlags = rows.map((r) => (r.unified.intent_flags || {}));
  const currentIntentFlags = rows.map((r) => ({
    outside_facility: normalizeBool(r.currentIntent.outside_facility),
    bringing_or_exist: normalizeBool(r.currentIntent.bringing_or_exist),
    substitution_eligible: normalizeBool(r.currentIntent.substitution_eligible),
    condition_check_query: normalizeBool(r.currentIntent.condition_check_query),
  }));
  const intentMismatch = rows.map((_, i) => {
    const u = unifiedIntentFlags[i];
    const c = currentIntentFlags[i];
    return !(
      normalizeBool(u.outside_facility) === c.outside_facility &&
      normalizeBool(u.bringing_or_exist) === c.bringing_or_exist &&
      normalizeBool(u.substitution_eligible) === c.substitution_eligible &&
      normalizeBool(u.condition_check_query) === c.condition_check_query
    );
  });
  if (intentMismatch.some(Boolean)) intentMismatchCount += 1;
  const outsideMismatch = rows.map((_, i) => {
    const u = unifiedIntentFlags[i] || {};
    const c = currentIntentFlags[i] || {};
    return normalizeBool(u.outside_facility) !== normalizeBool(c.outside_facility);
  });
  if (outsideMismatch.some(Boolean)) outsideMismatchCount += 1;

  const unifiedTopics = rows.map((r) => normalizeTopicKeys(r.unified.topic_keys));
  const currentTopics = rows.map((r) => normalizeTopicKeys(r.currentTopics));
  const topicMismatch = rows.map((_, i) => !compareTopicKeys(unifiedTopics[i], currentTopics[i]));
  if (topicMismatch.some(Boolean)) topicMismatchCount += 1;
  if (needsMismatch.some(Boolean)) needsFillMismatchCount += 1;

  if (TARGET_QUERIES.includes(query)) {
    targetRows.set(query, {
      shadow: unifiedIntentFlags.map((v) => normalizeBool((v || {}).outside_facility)),
      current: currentIntentFlags.map((v) => normalizeBool((v || {}).outside_facility)),
      matched: outsideMismatch.map((m) => !m),
    });
  }

  if (
    scopeMismatch.some(Boolean) ||
    needsMismatch.some(Boolean) ||
    intentMismatch.some(Boolean) ||
    topicMismatch.some(Boolean)
  ) {
    mismatchRows.push({
      query,
      scopeMismatch,
      unifiedScopes,
      currentScopes,
      needsMismatch,
      unifiedNeeds,
      currentNeeds,
      intentMismatch,
      unifiedIntentFlags,
      currentIntentFlags,
      topicMismatch,
      unifiedTopics,
      currentTopics,
    });
  }
}

const lines = [];
lines.push('# Shadow Mismatch Analysis');
lines.push('');
lines.push('対象ログ:');
for (const p of INPUT_FILES) lines.push(`- ${p}`);
lines.push('');
lines.push('## Summary');
lines.push('');
lines.push(`- intent_flags mismatch queries (3周中いずれか不一致): **${intentMismatchCount}**`);
lines.push(`- topic_keys mismatch queries (3周中いずれか不一致): **${topicMismatchCount}**`);
lines.push(`- outside_facility mismatch queries (3周中いずれか不一致): **${outsideMismatchCount}**`);
lines.push(`- needs_context_fill mismatch queries (3周中いずれか不一致): **${needsFillMismatchCount}**`);
lines.push('');
lines.push('## Outside-Facility Target Queries');
lines.push('');
lines.push('| query | shadow outside_facility (3周) | 現行 outside_facility (3周) | 一致パターン |');
lines.push('|---|---|---|---|');
for (const q of TARGET_QUERIES) {
  const row = targetRows.get(q);
  if (!row) {
    lines.push(`| ${q} | (not found) | (not found) | - |`);
    continue;
  }
  lines.push(
    `| ${q} | ${row.shadow.join(' / ')} | ${row.current.join(' / ')} | ${formatPattern(row.matched)} |`
  );
}
lines.push('');
lines.push('## Mismatch Table');
lines.push('');
lines.push('| query | 判定種別 | shadow値 | 現行値 | 3周一致パターン |');
lines.push('|---|---|---|---|---|');

for (const row of mismatchRows) {
  const add = (kind, shadowVal, currentVal, pattern) => {
    lines.push(`| ${row.query.replace(/\|/g, '\\|')} | ${kind} | \`${shadowVal}\` | \`${currentVal}\` | ${pattern} |`);
  };
  if (row.scopeMismatch.some(Boolean)) {
    add(
      'rewrite_scope',
      row.unifiedScopes.join(' / '),
      row.currentScopes.join(' / '),
      formatPattern(row.scopeMismatch.map((v) => !v))
    );
  }
  if (row.needsMismatch.some(Boolean)) {
    add(
      'needs_context_fill',
      row.unifiedNeeds.join(' / '),
      row.currentNeeds.join(' / '),
      formatPattern(row.needsMismatch.map((v) => !v))
    );
  }
  if (row.intentMismatch.some(Boolean)) {
    add(
      'intent_flags',
      row.unifiedIntentFlags.map((v) => JSON.stringify(v)).join(' / '),
      row.currentIntentFlags.map((v) => JSON.stringify(v)).join(' / '),
      formatPattern(row.intentMismatch.map((v) => !v))
    );
  }
  if (row.topicMismatch.some(Boolean)) {
    add(
      'topic_keys',
      row.unifiedTopics.map((v) => JSON.stringify(v)).join(' / '),
      row.currentTopics.map((v) => JSON.stringify(v)).join(' / '),
      formatPattern(row.topicMismatch.map((v) => !v))
    );
  }
}

fs.writeFileSync(OUT_PATH, `${lines.join('\n')}\n`, 'utf8');
console.log(
  JSON.stringify(
    { ok: true, outPath: OUT_PATH, intentMismatchCount, topicMismatchCount, outsideMismatchCount, needsFillMismatchCount },
    null,
    2
  )
);
