#!/usr/bin/env node
const { spawnSync } = require("child_process");
const path = require("path");

const SCRIPT_DIR = __dirname;

const steps = [
  "generate_results.js",
  "enrich_results.js",
  "test_topk.js",
  "test_answer_only.js",
];

for (const script of steps) {
  const scriptPath = path.resolve(SCRIPT_DIR, script);
  console.log(`running: node ${scriptPath}`);
  const result = spawnSync("node", [scriptPath], { stdio: "inherit" });
  if (result.error) {
    console.error(`failed to start ${script}: ${result.error.message}`);
    process.exit(1);
  }
  if ((result.status ?? 1) !== 0) {
    console.error(`failed: node ${script} exit=${result.status}`);
    process.exit(result.status ?? 1);
  }
}

console.log("rag_eval run_tests: all steps completed");
