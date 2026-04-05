#!/usr/bin/env node
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const INPUT_PATH = path.join(ROOT, "scripts/rag_eval/rag_eval_results.json");
const OUTPUT_PATH = path.join(ROOT, "scripts/rag_eval/rag_eval_report_answer_only.md");

function avg(nums) {
  if (!nums.length) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function fmt(num) {
  return Number.isFinite(num) ? num.toFixed(2) : "0.00";
}

try {
  if (!fs.existsSync(INPUT_PATH)) {
    console.error(`missing input: ${INPUT_PATH}`);
    process.exit(2);
  }

  const raw = JSON.parse(fs.readFileSync(INPUT_PATH, "utf8"));
  const topkKeys = Object.keys(raw).sort((a, b) => Number(a) - Number(b));
  const now = new Date().toISOString();

  const lines = [];
  lines.push("# RAG Eval Report (Answer Only)");
  lines.push("");
  lines.push(`- generated_at_utc: ${now}`);
  lines.push(`- input: scripts/rag_eval/rag_eval_results.json`);
  lines.push(`- output: scripts/rag_eval/rag_eval_report_answer_only.md`);
  lines.push("");

  for (const k of topkKeys) {
    const rows = Array.isArray(raw[k]) ? raw[k] : [];
    const answerRows = rows.filter((r) => String(r?.decision_type ?? "") === "answer");
    const counts = {};
    const citesAll = [];
    const citesAnswer = [];

    for (const row of rows) {
      const dt = String(row?.decision_type ?? "unknown");
      counts[dt] = (counts[dt] || 0) + 1;
      const c = Number(row?.citations_count);
      if (Number.isFinite(c)) citesAll.push(c);
    }
    for (const row of answerRows) {
      const c = Number(row?.citations_count);
      if (Number.isFinite(c)) citesAnswer.push(c);
    }

    lines.push(`## topK=${k}`);
    lines.push(`- total: ${rows.length}`);
    lines.push(`- answer_only_total: ${answerRows.length}`);
    lines.push(`- avg_citations_count_overall: ${fmt(avg(citesAll))}`);
    lines.push(`- avg_citations_count_answer_only: ${fmt(avg(citesAnswer))}`);
    lines.push(`- decision_counts: ${JSON.stringify(counts)}`);
    lines.push("");
  }

  fs.writeFileSync(OUTPUT_PATH, `${lines.join("\n")}\n`, "utf8");
  console.log(`generated: ${OUTPUT_PATH}`);
  process.exit(0);
} catch (err) {
  console.error(`test_answer_only failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
