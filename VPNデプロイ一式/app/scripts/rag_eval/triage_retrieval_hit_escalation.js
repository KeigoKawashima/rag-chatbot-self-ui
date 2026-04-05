#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

function usage() {
  console.error('Usage: node scripts/rag_eval/triage_retrieval_hit_escalation.js <summary.json>');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function hasReason(reasons, key) {
  return Array.isArray(reasons) && reasons.includes(key);
}

function classify(item) {
  const reasons = Array.isArray(item.decision_reasons) ? item.decision_reasons : [];
  const tags = [];
  const q = String(item.query || '');
  const answerHead = String(item.answer_head || '');

  if (
    hasReason(reasons, 'explicit_escalation_word') ||
    hasReason(reasons, 'strong_negative_signal') ||
    hasReason(reasons, 'pii_detected')
  ) {
    return { bucket: 'B', cause_tags: tags };
  }

  if (hasReason(reasons, 'citation_marker_missing')) {
    tags.push('citation_absent');
    return { bucket: 'A', cause_tags: tags };
  }

  if (hasReason(reasons, 'missing_in_kb') && Number(item.hit_count || 0) > 0) {
    tags.push('reason_mismatch');
    if (!item.citations_present) tags.push('citation_absent');
    if (/要確認/.test(answerHead)) tags.push('needs_confirmation_overtrigger');

    if (/最寄り|徒歩|タクシー|ノーマルタイヤ|雪|暖房/.test(q)) {
      return { bucket: 'C', cause_tags: tags };
    }
    return { bucket: 'A', cause_tags: tags };
  }

  if (hasReason(reasons, 'multi_escalation')) {
    return { bucket: 'C', cause_tags: tags };
  }

  return { bucket: 'C', cause_tags: tags };
}

function main() {
  const arg = process.argv[2];
  if (!arg) {
    usage();
    process.exit(1);
  }

  const inputPath = path.resolve(arg);
  const summary = readJson(inputPath);
  const items = Array.isArray(summary.retrieval_hit_but_escalation)
    ? summary.retrieval_hit_but_escalation
    : [];

  const out = {
    input_path: inputPath,
    total: items.length,
    by_bucket: { A: 0, B: 0, C: 0 },
    A: [],
    B: [],
    C: [],
  };

  for (const item of items) {
    const { bucket, cause_tags } = classify(item);
    out.by_bucket[bucket] += 1;
    out[bucket].push({
      id: item.id,
      query: item.query,
      decision_type: item.decision_type,
      decision_reasons: item.decision_reasons || [],
      hit_count: item.hit_count || 0,
      top_hit_chunk_id: item.top_hit_chunk_id || '',
      citations_present: Boolean(item.citations_present),
      answer_head: item.answer_head || '',
      cause_tags,
    });
  }

  console.log(JSON.stringify(out, null, 2));
}

main();
