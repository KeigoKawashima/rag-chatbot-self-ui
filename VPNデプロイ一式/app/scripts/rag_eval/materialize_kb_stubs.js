#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DEFAULT_INPUT = path.resolve('scripts/rag_eval/rag_eval_results.json');
const DEFAULT_ROOT = path.resolve('.');

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function loadTasks(inputPath) {
  const analyzeScript = path.resolve('scripts/rag_eval/analyze_tier3.js');
  const run = spawnSync(process.execPath, [analyzeScript, inputPath], { encoding: 'utf8' });
  if (run.status !== 0) {
    fail(`analyze_tier3 failed: ${run.stderr || run.stdout || `exit ${run.status}`}`, 2);
  }
  let payload = null;
  try {
    payload = JSON.parse(run.stdout);
  } catch (error) {
    fail(`analyze_tier3 output is not valid JSON: ${error.message}`, 3);
  }
  const tasks = Array.isArray(payload.tier3_fixed_kb_tasks) ? payload.tier3_fixed_kb_tasks : [];
  return tasks.slice(0, 20);
}

function main() {
  const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_INPUT;
  const outRoot = process.env.KB_OUT_ROOT ? path.resolve(process.env.KB_OUT_ROOT) : DEFAULT_ROOT;

  if (!fs.existsSync(inputPath)) {
    fail(`missing input: ${inputPath}`, 4);
  }

  const tasks = loadTasks(inputPath);
  const out = {
    input_path: inputPath,
    output_root: outRoot,
    created: 0,
    skipped_exists: 0,
    targets: [],
  };

  for (const task of tasks) {
    const relativeTarget = String(task && task.target_kb_location ? task.target_kb_location : '').trim();
    const stub = String(task && task.kb_stub ? task.kb_stub : '').trim();
    if (!relativeTarget || !stub) continue;

    const absTarget = path.resolve(outRoot, relativeTarget);
    const parent = path.dirname(absTarget);
    fs.mkdirSync(parent, { recursive: true });

    if (fs.existsSync(absTarget)) {
      out.skipped_exists += 1;
      out.targets.push({ path: absTarget, status: 'skipped' });
      continue;
    }

    fs.writeFileSync(absTarget, `${stub}\n`, 'utf8');
    out.created += 1;
    out.targets.push({ path: absTarget, status: 'created' });
  }

  out.targets = out.targets.slice(0, 20);
  console.log(JSON.stringify(out, null, 2));
}

main();

