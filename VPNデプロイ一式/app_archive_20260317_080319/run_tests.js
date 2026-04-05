#!/usr/bin/env node
const { spawnSync } = require("child_process");
const path = require("path");

const steps = [
  "scripts/rag_eval/generate_results.js",
  "scripts/rag_eval/enrich_results.js",
  "scripts/rag_eval/test_topk.js",
  "scripts/rag_eval/test_answer_only.js",
];

for (const script of steps) {
  const scriptPath = path.resolve(__dirname, script);
  console.log(`running: node ${scriptPath}`);
  const r = spawnSync("node", [scriptPath], { stdio: "inherit" });
  if (r.error) {
    console.error(`failed to start ${script}: ${r.error.message}`);
    process.exit(1);
  }
  if ((r.status ?? 1) !== 0) {
    console.error(`failed: node ${script} exit=${r.status}`);
    process.exit(r.status ?? 1);
  }
}

console.log("run_tests: all steps completed");
