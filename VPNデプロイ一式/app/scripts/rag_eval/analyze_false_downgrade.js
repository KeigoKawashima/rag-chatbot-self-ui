#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_INPUT = path.resolve('scripts/rag_eval/rag_eval_results.json');

function flatten(payload) {
  if (Array.isArray(payload)) return payload;
  return Object.values(payload || {}).flatMap((v) => (Array.isArray(v) ? v : []));
}

function pickPrimaryCategory(reasons) {
  const xs = Array.isArray(reasons) ? reasons.map((x) => String(x || '')) : [];

  const hasPolicy = xs.some((r) => /^escalation_policy_/.test(r));
  if (hasPolicy) return 'policy_block';

  const hasSentiment = xs.some((r) => r === 'strong_negative_signal');
  if (hasSentiment) return 'sentiment_block';

  const hasParameter = xs.some((r) => r === 'clarification_missing_parameters');
  if (hasParameter) return 'parameter_missing';

  const hasScope = xs.some((r) => /^clarification_scope_/.test(r));
  if (hasScope) return 'scope_mismatch';

  const hasRetrievalMiss = xs.some((r) => /^retrieval_miss_/.test(r));
  if (hasRetrievalMiss) return 'retrieval_miss';

  return 'scope_mismatch';
}

function inc(map, key) {
  map[key] = (map[key] || 0) + 1;
}

function buildFingerprintRows(rows, n = 10) {
  const map = new Map();
  for (const row of rows) {
    const fp = String(
      (row && row.query_fingerprint) ||
        (row && row.query && typeof row.query === 'string'
          ? require('node:crypto').createHash('sha256').update(row.query, 'utf8').digest('hex')
          : '')
    );
    if (!fp) continue;
    map.set(fp, (map.get(fp) || 0) + 1);
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([query_fingerprint, count]) => ({ query_fingerprint, count }));
}

function pickTopHitChunkId(row) {
  const hits =
    row &&
    row.debug_retrieval &&
    Array.isArray(row.debug_retrieval.hits) &&
    row.debug_retrieval.hits.length > 0
      ? row.debug_retrieval.hits
      : [];
  const first = hits[0];
  if (!first || typeof first !== 'object') return '';
  return String(first.chunk_id || first.id || '');
}

function buildRepresentativeCases(rows, n = 3) {
  const byId = new Map();
  for (const row of rows) {
    const key = row && row.id !== undefined ? String(row.id) : String(row && row.query_fingerprint ? row.query_fingerprint : '');
    if (!key || byId.has(key)) continue;
    byId.set(key, row);
  }

  return [...byId.values()]
    .slice(0, n)
    .map((row) => ({
      id: row.id,
      query: String(row.query || ''),
      decision_type: String(row.decision_type || ''),
      decision_reasons: Array.isArray(row.decision_reasons) ? row.decision_reasons : [],
      top_hit_chunk_id: pickTopHitChunkId(row),
      citations_count: Array.isArray(row.citations) ? row.citations.length : 0,
      answer_head: String(row.answer_head || ''),
    }));
}

function main() {
  const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_INPUT;
  if (!fs.existsSync(inputPath)) {
    console.error(`missing input: ${inputPath}`);
    process.exit(2);
  }

  const payload = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const rows = flatten(payload);
  const total = rows.length;

  const falseDowngrades = rows.filter((row) => {
    const usedChunksCount = Number(
      row && row.used_chunks_count !== undefined
        ? row.used_chunks_count
        : Array.isArray(row && row.citations)
        ? row.citations.length
        : 0
    );
    const decisionType = String((row && row.decision_type) || '');
    return usedChunksCount > 0 && decisionType !== 'answer';
  });

  const byDecisionType = {};
  const byStructuralCategory = {
    retrieval_miss: 0,
    parameter_missing: 0,
    scope_mismatch: 0,
    policy_block: 0,
    sentiment_block: 0,
  };

  for (const row of falseDowngrades) {
    inc(byDecisionType, String(row.decision_type || 'unknown'));
    const category = pickPrimaryCategory(row.decision_reasons);
    inc(byStructuralCategory, category);
  }

  const out = {
    total,
    tier3_rate:
      total > 0
        ? Number(
            (
              rows.filter((row) => {
                const reasons = Array.isArray(row && row.decision_reasons) ? row.decision_reasons : [];
                return reasons.includes('tier3_fixed_fallback');
              }).length / total
            ).toFixed(4)
          )
        : 0,
    false_downgrade_total: falseDowngrades.length,
    false_downgrade_rate: total > 0 ? Number((falseDowngrades.length / total).toFixed(4)) : 0,
    retrieval_hit_answer_rate: total > 0 ? Number(((total - falseDowngrades.length) / total).toFixed(4)) : 0,
    by_decision_type: byDecisionType,
    by_structural_category: byStructuralCategory,
    top_queries_fingerprint: buildFingerprintRows(falseDowngrades),
    false_downgrade_examples: buildRepresentativeCases(falseDowngrades),
  };

  console.log(JSON.stringify(out, null, 2));
}

main();
