import fs from 'node:fs';
import path from 'node:path';
import { createIsolatedMainlineFlowHelpers } from '../src/answerer/isolatedMainlineFlow.js';

const outDir = path.resolve(process.cwd(), 'rag/docs/faq_tier1');
const outJson = path.join(outDir, 'faq_selector1_latency_2026-03-28.json');
const outMd = path.join(outDir, 'faq_selector1_latency_2026-03-28.md');

const PASSES = 3;
const QUERY = 'プロジェクターはありますか？';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function avg(values) {
  if (!values.length) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

const helper = createIsolatedMainlineFlowHelpers({
  callOpenAIForJson: async ({ systemPrompt, userPrompt }) => {
    const s = String(systemPrompt || '');
    const u = String(userPrompt || '');
    if (s.includes('conditional 安全ゲート判定器')) {
      await sleep(120);
      return {
        reason_or_condition_is_personal_context: false,
        answer_changes_if_reasons_or_conditions_removed: false,
        conditional_confidence: 'high',
        condition_scope: 'none',
        should_block_base_faq_direct: false,
        reasoning_brief: '通常質問',
      };
    }
    if (u.startsWith('Query: ')) {
      await sleep(650);
      return {
        primary_goal: 'プロジェクターの有無を確認すること',
        is_yes_no_question: true,
        has_reason_or_condition: false,
        reason_or_condition_is_personal_context: false,
        answer_changes_if_reasons_or_conditions_removed: false,
        governing_source_type: 'facility_rule',
        domain_relevance: 'facility_core',
        request_mode: 'facility_question',
        should_bypass_retrieval_and_escalate: false,
        bypass_reason: 'none',
        shared_context: '',
        needs_subject_inheritance: false,
        sub_questions: [],
        user_preference: { text: '', if_method_fails_then_what: '', needs_alternative_from_kb: false },
        required_info: [{ label: 'プロジェクターの有無' }],
        reasoning_brief: '通常質問',
      };
    }
    await sleep(450);
    return {
      answer:
        'プロジェクターは2台ございます。\n1台は1階寝室、もう1台は2階リビングでご利用いただけます。\nご利用人数や使い方によって台数が不足する場合は、外部プロジェクターのお持ち込みも可能です。',
      citations: ['HKN001GNSN-013'],
      escalation: false,
      escalation_mode: 'none',
      decision_type: 'answer',
      decision_reasons: ['stub_answer'],
    };
  },
});

async function runCase(disableSelector1) {
  const startedAt = Date.now();
  const result = await helper.runIsolatedMainlineFlow({
    query: QUERY,
    options: {
      conversation_meta: { history: [] },
      debug: true,
      indexPath: path.resolve(process.cwd(), 'rag/index/HKN001GNSN.index.json'),
      disable_faq_tier1_selector_1: disableSelector1,
    },
  });
  return {
    elapsed_ms: Date.now() - startedAt,
    fallback_path: result.kpi_summary?.fallback_path || '',
    natural_language_probe_ms: result.phase_timing_ms?.natural_language_probe_ms ?? null,
    faq_conditional_gate_ms: result.phase_timing_ms?.faq_conditional_gate_ms ?? null,
    faq_precheck_ms: result.phase_timing_ms?.faq_precheck_ms ?? null,
    retrieval_ms: result.phase_timing_ms?.retrieval_ms ?? null,
    answer_generation_ms: result.phase_timing_ms?.answer_generation_ms ?? null,
  };
}

const before = [];
const after = [];
for (let i = 0; i < PASSES; i += 1) {
  before.push(await runCase(true));
  after.push(await runCase(false));
}

const summary = {
  query: QUERY,
  passes: PASSES,
  before: {
    mode: 'selector1_disabled_control',
    avg_elapsed_ms: avg(before.map((v) => v.elapsed_ms)),
    avg_probe_ms: avg(before.map((v) => v.natural_language_probe_ms || 0)),
    avg_gate_ms: avg(before.map((v) => v.faq_conditional_gate_ms || 0)),
  },
  after: {
    mode: 'selector1_enabled',
    avg_elapsed_ms: avg(after.map((v) => v.elapsed_ms)),
    avg_probe_ms: avg(after.map((v) => v.natural_language_probe_ms || 0)),
    avg_gate_ms: avg(after.map((v) => v.faq_conditional_gate_ms || 0)),
  },
  delta_ms: avg(before.map((v) => v.elapsed_ms)) - avg(after.map((v) => v.elapsed_ms)),
  before_runs: before,
  after_runs: after,
};

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outJson, JSON.stringify(summary, null, 2));

const md = [
  '# FAQ Selector #1 Latency Benchmark',
  '',
  `- query: ${QUERY}`,
  `- passes: ${PASSES}`,
  '',
  '## Summary',
  '',
  `- before avg elapsed: ${summary.before.avg_elapsed_ms.toFixed(1)}ms`,
  `- after avg elapsed: ${summary.after.avg_elapsed_ms.toFixed(1)}ms`,
  `- delta: ${summary.delta_ms.toFixed(1)}ms`,
  `- before avg natural_language_probe_ms: ${summary.before.avg_probe_ms.toFixed(1)}ms`,
  `- after avg natural_language_probe_ms: ${summary.after.avg_probe_ms.toFixed(1)}ms`,
  '',
  '## Before runs',
  '',
  ...before.map((item) => `- ${JSON.stringify(item)}`),
  '',
  '## After runs',
  '',
  ...after.map((item) => `- ${JSON.stringify(item)}`),
  '',
];
fs.writeFileSync(outMd, `${md.join('\n')}\n`);

console.log(JSON.stringify({ out_json: outJson, out_md: outMd, summary }, null, 2));
