#!/usr/bin/env node
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const RESULTS_PATH = path.resolve(ROOT, 'scripts/rag_eval/rag_eval_results.json');

function runNodeScript(scriptRel, args = []) {
  const script = path.resolve(ROOT, scriptRel);
  const run = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    cwd: ROOT,
    env: process.env,
  });
  if (run.status !== 0) {
    const msg = run.stderr || run.stdout || `exit ${run.status}`;
    throw new Error(`[pipeline] failed: ${scriptRel}: ${msg}`);
  }
  return run.stdout;
}

function parseJson(output, label) {
  try {
    return JSON.parse(output);
  } catch (error) {
    throw new Error(`[pipeline] ${label} did not return JSON: ${error.message}`);
  }
}

function main() {
  const skipSmoke = process.argv.includes('--skip-smoke');
  runNodeScript('scripts/rag_eval/generate_results.js');
  const summary = parseJson(
    runNodeScript('scripts/rag_eval/summarize_rag_eval.js', [RESULTS_PATH]),
    'summarize_rag_eval.js'
  );
  const tier3 = parseJson(
    runNodeScript('scripts/rag_eval/analyze_tier3.js', [RESULTS_PATH]),
    'analyze_tier3.js'
  );
  if (!skipSmoke) {
    runNodeScript('scripts/rag_smoke_test.js');
  }

  const out = {
    input_path: RESULTS_PATH,
    tier3_fixed_total: Number(summary.tier3_fixed_total || 0),
    retrieval_hit_but_escalation_count: Number(summary.retrieval_hit_but_escalation_count || 0),
    no_reason_count: Number(summary.no_reason_count || 0),
    answer_without_citation_count: Number(summary.answer_without_citation_count || 0),
    tier3_fixed_kb_tasks: Array.isArray(tier3.tier3_fixed_kb_tasks) ? tier3.tier3_fixed_kb_tasks : [],
    pipeline_steps: ['generate_results', 'summarize_rag_eval', 'analyze_tier3'].concat(
      skipSmoke ? [] : ['rag_smoke_test']
    ),
    smoke_passed: skipSmoke ? null : true,
  };

  console.log(JSON.stringify(out, null, 2));
}

main();
