import fs from 'node:fs';
import path from 'node:path';

const TARGET_URL = process.env.RAG_CHAT_URL || 'https://rag.dreseo.com/chat';
const FACILITY_SLUG = process.env.FACILITY_SLUG || 'noel-hakone-gensen';
const PASSES = Number(process.env.PASSES || 5);
const REQUEST_TIMEOUT_MS = Number(process.env.REQUEST_TIMEOUT_MS || 30000);
const dateKey = new Date().toISOString().slice(0, 10);
const OUT_JSON =
  process.env.OUT_JSON ||
  path.resolve('rag/docs/faq_tier1', `conditional_followup_latency_${dateKey}.json`);
const OUT_MD =
  process.env.OUT_MD ||
  path.resolve('rag/docs/faq_tier1', `conditional_followup_latency_${dateKey}.md`);

const SCENARIOS = [
  {
    id: 'single_bbq_explicit',
    label: '単発: BBQ明示',
    category: 'single_explicit',
    turns: ['BBQはできますか？'],
  },
  {
    id: 'single_wifi_explicit',
    label: '単発: Wi-Fi明示',
    category: 'single_explicit',
    turns: ['Wi-Fiは使えますか？'],
  },
  {
    id: 'followup_bbq_free',
    label: '追撃: BBQ -> 無料？',
    category: 'followup_conditionless',
    turns: ['BBQはできますか？', '無料？'],
  },
  {
    id: 'followup_bbq_rain_short',
    label: '追撃: BBQ -> 雨の日は？',
    category: 'followup_conditional_short',
    turns: ['BBQはできますか？', '雨の日は？'],
  },
  {
    id: 'followup_bbq_rain_long',
    label: '追撃: BBQ -> 雨の日に気をつけることはありますか？',
    category: 'followup_conditional_long',
    turns: ['BBQはできますか？', '雨の日に気をつけることはありますか？'],
  },
  {
    id: 'followup_wifi_free',
    label: '追撃: Wi-Fi -> 無料？',
    category: 'followup_conditionless',
    turns: ['Wi-Fiは使えますか？', '無料？'],
  },
];

function avg(nums) {
  if (!nums.length) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function percentile(nums, p) {
  if (!nums.length) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

async function postQuery(query, sessionId = '') {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const res = await fetch(TARGET_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: controller.signal,
    body: JSON.stringify({
      query,
      facilitySlug: FACILITY_SLUG,
      options: sessionId ? { conversation_meta: { session_id: sessionId } } : {},
    }),
  });
  clearTimeout(timer);
  const elapsedMs = Date.now() - started;
  const json = await res.json();
  return {
    elapsed_ms: elapsedMs,
    response: json,
  };
}

function extractTurnMetrics(turnResult) {
  const response = turnResult && turnResult.response && typeof turnResult.response === 'object' ? turnResult.response : {};
  const timing = response.phase_timing_ms && typeof response.phase_timing_ms === 'object' ? response.phase_timing_ms : {};
  const debug = response.debug_retrieval && typeof response.debug_retrieval === 'object' ? response.debug_retrieval : {};
  return {
    elapsed_ms: Number(turnResult && turnResult.elapsed_ms ? turnResult.elapsed_ms : 0),
    decision_type: String(response.decision_type || ''),
    normalized_query: String(debug.normalized_query || '').trim(),
    rewrite_scope_mode:
      debug.rewrite_scope && typeof debug.rewrite_scope === 'object'
        ? String(debug.rewrite_scope.mode || '')
        : '',
    heuristic_topic_keys: Array.isArray(debug.heuristic_topic_keys) ? debug.heuristic_topic_keys : [],
    subject_anchor:
      debug.pre_rewrite_machine && typeof debug.pre_rewrite_machine === 'object'
        ? String(debug.pre_rewrite_machine.subject_anchor || '')
        : '',
    followup_rewrite_topic:
      debug.followup_rewrite && typeof debug.followup_rewrite === 'object'
        ? String(debug.followup_rewrite.topic || '')
        : '',
    pre_rewrite_machine_ms:
      timing.retrieval_normalization_detail_ms &&
      typeof timing.retrieval_normalization_detail_ms === 'object'
        ? Number(timing.retrieval_normalization_detail_ms.pre_rewrite_machine_ms || 0)
        : 0,
    query_completeness_ms:
      timing.retrieval_normalization_detail_ms &&
      typeof timing.retrieval_normalization_detail_ms === 'object'
        ? Number(timing.retrieval_normalization_detail_ms.query_completeness_ms || 0)
        : 0,
    rewrite_scope_ms:
      timing.retrieval_normalization_detail_ms &&
      typeof timing.retrieval_normalization_detail_ms === 'object'
        ? Number(timing.retrieval_normalization_detail_ms.rewrite_scope_ms || 0)
        : 0,
    rewrite_plan_ms:
      timing.retrieval_normalization_detail_ms &&
      typeof timing.retrieval_normalization_detail_ms === 'object'
        ? Number(timing.retrieval_normalization_detail_ms.rewrite_plan_ms || 0)
        : 0,
    clarify_plan_ms:
      timing.retrieval_normalization_detail_ms &&
      typeof timing.retrieval_normalization_detail_ms === 'object'
        ? Number(timing.retrieval_normalization_detail_ms.clarify_plan_ms || 0)
        : 0,
    natural_language_probe_ms: Number(timing.natural_language_probe_ms || 0),
    retrieval_normalization_ms: Number(timing.retrieval_normalization_ms || 0),
    total_mainline_ms: Number(timing.total_mainline_ms || 0),
  };
}

async function runScenario(scenario) {
  const passes = [];
  for (let pass = 1; pass <= PASSES; pass += 1) {
    console.error(`[benchmark] scenario=${scenario.id} pass=${pass} start`);
    const sessionId = `latency-${scenario.id}-${Date.now()}-${pass}`;
    const turns = [];
    for (const query of scenario.turns) {
      // eslint-disable-next-line no-await-in-loop
      const turnResult = await postQuery(query, scenario.turns.length > 1 ? sessionId : '');
      turns.push({
        query,
        ...extractTurnMetrics(turnResult),
      });
      console.error(
        `[benchmark] scenario=${scenario.id} pass=${pass} query="${query}" elapsed=${turnResult.elapsed_ms}ms`
      );
    }
    passes.push({
      pass,
      turns,
    });
    console.error(`[benchmark] scenario=${scenario.id} pass=${pass} done`);
  }
  return {
    ...scenario,
    passes,
  };
}

function summarizeScenario(scenario) {
  const lastTurns = scenario.passes.map((pass) => pass.turns[pass.turns.length - 1]);
  return {
    id: scenario.id,
    label: scenario.label,
    category: scenario.category,
    passes: scenario.passes.length,
    total_elapsed_avg_ms: avg(lastTurns.map((t) => t.elapsed_ms)),
    total_elapsed_p90_ms: percentile(lastTurns.map((t) => t.elapsed_ms), 90),
    probe_avg_ms: avg(lastTurns.map((t) => t.natural_language_probe_ms)),
    retrieval_normalization_avg_ms: avg(lastTurns.map((t) => t.retrieval_normalization_ms)),
    rewrite_plan_avg_ms: avg(lastTurns.map((t) => t.rewrite_plan_ms)),
    final_normalized_query_examples: [...new Set(lastTurns.map((t) => t.normalized_query).filter(Boolean))].slice(0, 3),
    final_followup_topics: [...new Set(lastTurns.map((t) => t.followup_rewrite_topic).filter(Boolean))],
    final_rewrite_scope_modes: [...new Set(lastTurns.map((t) => t.rewrite_scope_mode).filter(Boolean))],
    final_subject_anchors: [...new Set(lastTurns.map((t) => t.subject_anchor).filter(Boolean))],
  };
}

function buildMarkdown(results, summaries) {
  const lines = [];
  lines.push('# Conditional Follow-up Latency Baseline');
  lines.push('');
  lines.push(`- target: \`${TARGET_URL}\``);
  lines.push(`- facility: \`${FACILITY_SLUG}\``);
  lines.push(`- passes per scenario: **${PASSES}**`);
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push('| id | category | avg elapsed ms | p90 elapsed ms | avg probe ms | avg normalization ms | avg rewrite plan ms | normalized query examples | followup topic |');
  lines.push('|---|---|---:|---:|---:|---:|---:|---|---|');
  for (const s of summaries) {
    lines.push(
      `| ${s.id} | ${s.category} | ${s.total_elapsed_avg_ms.toFixed(1)} | ${s.total_elapsed_p90_ms.toFixed(1)} | ${s.probe_avg_ms.toFixed(1)} | ${s.retrieval_normalization_avg_ms.toFixed(1)} | ${s.rewrite_plan_avg_ms.toFixed(1)} | ${(s.final_normalized_query_examples.join(' / ') || '(none)').replace(/\|/g, '\\|')} | ${(s.final_followup_topics.join(', ') || '(none)').replace(/\|/g, '\\|')} |`
    );
  }
  lines.push('');
  lines.push('## Raw Observations');
  lines.push('');
  for (const scenario of results) {
    lines.push(`### ${scenario.id}`);
    for (const pass of scenario.passes) {
      const last = pass.turns[pass.turns.length - 1];
      lines.push(
        `- pass ${pass.pass}: elapsed=${last.elapsed_ms}ms, probe=${last.natural_language_probe_ms}ms, normalization=${last.retrieval_normalization_ms}ms, rewrite_plan=${last.rewrite_plan_ms}ms, normalized=\`${last.normalized_query || ''}\`, followup_topic=\`${last.followup_rewrite_topic || ''}\`, subject_anchor=\`${last.subject_anchor || ''}\`, scope=\`${last.rewrite_scope_mode || ''}\``
      );
    }
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

const results = [];
for (const scenario of SCENARIOS) {
  // eslint-disable-next-line no-await-in-loop
  results.push(await runScenario(scenario));
}
const summaries = results.map(summarizeScenario);
fs.writeFileSync(OUT_JSON, `${JSON.stringify({ target: TARGET_URL, facility: FACILITY_SLUG, passes: PASSES, results, summaries }, null, 2)}\n`, 'utf8');
fs.writeFileSync(OUT_MD, buildMarkdown(results, summaries), 'utf8');
console.log(JSON.stringify({ out_json: OUT_JSON, out_md: OUT_MD, scenarios: results.length, passes: PASSES }, null, 2));
