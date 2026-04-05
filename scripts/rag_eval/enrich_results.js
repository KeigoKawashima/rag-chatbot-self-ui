#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const TARGET = path.join(ROOT, 'scripts/rag_eval/rag_eval_results.json');

function toArrayOrEmpty(value) {
  return Array.isArray(value) ? value : [];
}

function validateCase(item, topKKey, idx) {
  const errors = [];
  const id = item && item.id !== undefined ? item.id : `row:${idx}`;
  const decisionType = String(item.decision_type || 'unknown');
  const reasons = toArrayOrEmpty(item.decision_reasons).map((x) => String(x));
  const debug = item && typeof item.debug_retrieval === 'object' ? item.debug_retrieval : null;
  const hits = debug ? debug.hits : null;

  if (!Array.isArray(item.decision_reasons)) {
    errors.push(`[topK=${topKKey} id=${id}] decision_reasons must be array`);
  }
  if (decisionType === 'escalation') {
    if (reasons.length === 0) {
      errors.push(`[topK=${topKKey} id=${id}] escalation has empty decision_reasons`);
    }
    if (reasons.length === 1 && reasons[0] === 'missing_reason_in_source') {
      errors.push(`[topK=${topKKey} id=${id}] escalation reason unresolved: missing_reason_in_source`);
    }
  }
  if (!debug || typeof debug !== 'object') {
    errors.push(`[topK=${topKKey} id=${id}] debug_retrieval must exist`);
  } else if (!Array.isArray(hits)) {
    errors.push(`[topK=${topKKey} id=${id}] debug_retrieval.hits must be array`);
  }

  return errors;
}

function main() {
  if (!fs.existsSync(TARGET)) {
    console.error(`missing input: ${TARGET}`);
    process.exit(2);
  }

  const raw = JSON.parse(fs.readFileSync(TARGET, 'utf8'));
  const errors = [];
  let total = 0;

  for (const [key, value] of Object.entries(raw)) {
    if (!Array.isArray(value)) continue;
    total += value.length;
    value.forEach((item, idx) => {
      errors.push(...validateCase(item, key, idx));
    });
  }

  if (errors.length > 0) {
    console.error(`validation failed: ${TARGET}`);
    for (const err of errors) {
      console.error(`- ${err}`);
    }
    process.exit(1);
  }

  console.log(`validated: ${TARGET} (${total} cases)`);
}

main();
