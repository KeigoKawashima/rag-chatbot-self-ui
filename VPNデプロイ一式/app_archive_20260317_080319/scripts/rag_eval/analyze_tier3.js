#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_INPUT = path.resolve('scripts/rag_eval/rag_eval_results.json');

function flatten(payload) {
  if (Array.isArray(payload)) return payload;
  return Object.values(payload || {}).flatMap((v) => (Array.isArray(v) ? v : []));
}

function inc(map, key) {
  map[key] = (map[key] || 0) + 1;
}

function uniqueById(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    const id = row && row.id !== undefined ? String(row.id) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(row);
  }
  return out;
}

function classifyTier3Reason(reasons) {
  const xs = Array.isArray(reasons) ? reasons.map((x) => String(x || '')) : [];
  if (xs.includes('pii_detected')) return 'pii_block';
  if (xs.includes('explicit_escalation_word')) return 'explicit_escalation';
  if (xs.includes('strong_negative_signal')) return 'sentiment_block';
  if (xs.includes('clarification_unresolved_3_turns')) return 'clarification_unresolved';
  if (xs.includes('tier3_fixed_fallback')) return 'tier3_fixed_fallback';
  return 'other';
}

function classifyTier3Action({ reasons, query }) {
  const xs = Array.isArray(reasons) ? reasons.map((x) => String(x || '')) : [];
  const q = String(query || '');
  if (
    xs.includes('pii_detected') ||
    xs.includes('explicit_escalation_word') ||
    xs.includes('strong_negative_signal') ||
    xs.includes('clarification_unresolved_3_turns')
  ) {
    return 'ops_contact';
  }
  if (xs.includes('tier3_fixed_fallback')) {
    if (/(タクシー|雪|凍結|チェーン|スタッドレス|ノーマルタイヤ|冬用タイヤ|冬タイヤ)/.test(q)) {
      return 'kb_add';
    }
    return 'ask_clarify';
  }
  return 'ops_contact';
}

function suggestKbKey(query) {
  const q = String(query || '');
  if (/(タクシー|配車|送迎)/.test(q)) return 'transport_taxi_policy';
  if (/(雪|凍結|チェーン|スタッドレス|ノーマルタイヤ|冬用タイヤ|冬タイヤ)/.test(q)) {
    return 'winter_access_road_condition';
  }
  if (/(暖房|冷房|空調|エアコン)/.test(q)) return 'hvac_operating_condition';
  if (/(朝食|夕食|食事|レストラン)/.test(q)) return 'meal_policy';
  return 'general_faq_gap';
}

function targetKbLocation(kbKey) {
  if (/policy|condition|access/.test(String(kbKey || ''))) {
    return `qa/${kbKey}.md`;
  }
  return `facts/${kbKey}.md`;
}

function kbStub(kbKey) {
  return [
    `# ${kbKey}`,
    '',
    '## 結論',
    '未確定: （未記入）',
    '',
    '## 根拠チャンクID',
    '根拠なし',
    '',
    '## 例外',
    '不明',
  ].join('\n');
}

function main() {
  const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_INPUT;
  if (!fs.existsSync(inputPath)) {
    console.error(`missing input: ${inputPath}`);
    process.exit(2);
  }

  const payload = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const rows = flatten(payload);
  const tier3Rows = rows.filter((row) => String(row && row.decision_type || '') === 'escalation');
  const tier3FixedRows = tier3Rows.filter((row) => {
    const reasons = Array.isArray(row && row.decision_reasons) ? row.decision_reasons : [];
    return reasons.map((x) => String(x || '')).includes('tier3_fixed_fallback');
  });

  const reasonBreakdown = {};
  const actionBreakdown = {};
  const cases = [];
  const fixedReasonBreakdown = {};
  const fixedActionBreakdown = {};
  const fixedCases = [];

  for (const row of tier3Rows) {
    const reasons = Array.isArray(row.decision_reasons) ? row.decision_reasons : [];
    const reasonTag = classifyTier3Reason(reasons);
    const actionTag = classifyTier3Action({ reasons, query: row.query });
    inc(reasonBreakdown, reasonTag);
    inc(actionBreakdown, actionTag);

    const hits =
      row && row.debug_retrieval && Array.isArray(row.debug_retrieval.hits)
        ? row.debug_retrieval.hits
        : [];
    const topHitChunkId = hits[0] && hits[0].chunk_id ? hits[0].chunk_id : '';

    cases.push({
      id: row.id,
      query: String(row.query || ''),
      answer_head: String(row.answer_head || '').slice(0, 80),
      decision_reasons: reasons.map((x) => String(x)),
      used_chunks_count: Number(row.used_chunks_count || 0),
      citations_count: Number(row.citations_count || 0),
      hit_count: hits.length,
      top_hit_chunk_id: topHitChunkId,
      structural_reason: reasonTag,
      suggested_action: actionTag,
    });
  }

  for (const row of tier3FixedRows) {
    const reasons = Array.isArray(row.decision_reasons) ? row.decision_reasons : [];
    const reasonTag = classifyTier3Reason(reasons);
    const actionTag = classifyTier3Action({ reasons, query: row.query });
    inc(fixedReasonBreakdown, reasonTag);
    inc(fixedActionBreakdown, actionTag);

    const hits =
      row && row.debug_retrieval && Array.isArray(row.debug_retrieval.hits)
        ? row.debug_retrieval.hits
        : [];
    const topHitChunkId = hits[0] && hits[0].chunk_id ? hits[0].chunk_id : '';

    fixedCases.push({
      id: row.id,
      query: String(row.query || ''),
      answer_head: String(row.answer_head || '').slice(0, 80),
      decision_reasons: reasons.map((x) => String(x)),
      used_chunks_count: Number(row.used_chunks_count || 0),
      citations_count: Number(row.citations_count || 0),
      hit_count: hits.length,
      top_hit_chunk_id: topHitChunkId,
      structural_reason: reasonTag,
      suggested_action: actionTag,
      suggested_kb_key: suggestKbKey(row.query),
    });
  }

  const out = {
    input_path: inputPath,
    total: rows.length,
    tier3_total: tier3Rows.length,
    tier3_fixed_total: tier3FixedRows.length,
    tier3_rate: rows.length > 0 ? Number((tier3Rows.length / rows.length).toFixed(4)) : 0,
    tier3_reason_breakdown: reasonBreakdown,
    tier3_action_breakdown: actionBreakdown,
    tier3_cases: cases.slice(0, 20),
    tier3_fixed_reason_breakdown: fixedReasonBreakdown,
    tier3_fixed_action_breakdown: fixedActionBreakdown,
    tier3_fixed_cases: uniqueById(fixedCases).slice(0, 20),
    tier3_fixed_kb_tasks: Object.values(
      uniqueById(fixedCases).reduce((acc, row) => {
        const key = String(row.suggested_kb_key || 'general_faq_gap');
        if (!acc[key]) {
          acc[key] = {
            kb_key: key,
            count: 0,
            case_ids: [],
            example_queries: [],
            target_kb_location: targetKbLocation(key),
            kb_stub: kbStub(key),
          };
        }
        acc[key].count += 1;
        if (acc[key].case_ids.length < 10) acc[key].case_ids.push(row.id);
        if (acc[key].example_queries.length < 3) acc[key].example_queries.push(row.query);
        return acc;
      }, {})
    )
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        if (a.kb_key !== b.kb_key) return a.kb_key.localeCompare(b.kb_key, 'en');
        return a.target_kb_location.localeCompare(b.target_kb_location, 'en');
      })
      .slice(0, 20)
      .map((task, idx) => ({
        ...task,
        priority_rank: idx + 1,
      })),
  };

  console.log(JSON.stringify(out, null, 2));
}

main();
