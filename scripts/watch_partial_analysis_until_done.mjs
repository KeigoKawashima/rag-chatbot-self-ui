import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const batchJsonPath = process.argv[2] ? path.resolve(process.argv[2]) : '';
const outputPath = process.argv[3] ? path.resolve(process.argv[3]) : '';
const sleepMs = Math.max(5000, Number(process.env.PARTIAL_ANALYSIS_INTERVAL_MS || 15000) || 15000);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadProgress(filePath) {
  const payload = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return {
    completed: Number(payload.completed) || 0,
    total: Number(payload.total) || 0,
  };
}

async function main() {
  if (!batchJsonPath || !outputPath) {
    throw new Error('Usage: node scripts/watch_partial_analysis_until_done.mjs <batch.json> <partial_analysis.tsv>');
  }
  let lastCompleted = -1;
  while (true) {
    if (fs.existsSync(batchJsonPath)) {
      const progress = loadProgress(batchJsonPath);
      if (progress.completed !== lastCompleted) {
        const result = spawnSync(
          process.execPath,
          [
            '-e',
            `
const fs = require('fs');
const batch = JSON.parse(fs.readFileSync(${JSON.stringify(batchJsonPath)}, 'utf8'));
const rows = Array.isArray(batch.results) ? batch.results : [];
function esc(v) {
  const s = String(v == null ? '' : v);
  return /["\\t\\r\\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function list(values) {
  return Array.isArray(values) ? values.map((v) => String(v || '').trim()).filter(Boolean) : [];
}
function sameText(a, b) {
  return String(a || '').trim() === String(b || '').trim();
}
function summarizeFacts(item, answeredBy, pre, cond, route, directFit, main, usedChunkIds) {
  const facts = [];
  if (answeredBy) facts.push('answered_by=' + answeredBy);
  if (pre.selected_faq_id) facts.push('selected_faq_id=' + pre.selected_faq_id);
  if (main) facts.push('main_topic=' + main);
  if (cond.condition_topic) facts.push('condition_topic=' + cond.condition_topic);
  if (usedChunkIds) facts.push('used_chunk_ids=' + usedChunkIds);
  if (item.support_assessment) facts.push('support_assessment=' + item.support_assessment);
  if (item.support_strength_type) facts.push('support_strength_type=' + item.support_strength_type);
  if (route) facts.push('faq_route=' + route);
  if (typeof directFit === 'boolean') facts.push('direct_faq_fit=' + directFit);
  if (item.manual_quality) facts.push('manual_quality=' + item.manual_quality);
  if (item.note) facts.push('manual_note=' + String(item.note).trim());
  if (sameText(item.current_answer, item.prior_answer) && String(item.current_answer || '').trim()) facts.push('current_equals_prior=true');
  return facts.join(' / ');
}
const header = ['query','answer','answered_by','normalized_query','selected_faq_id','main_topic','condition_topic','used_chunk_ids','llm_kb','llm_interpretation','llm_answer','faq_absorption','faq_keying','faq_normalization','faq_document','analysis','next_action'];
const lines = [header.join('\\t')];
for (const item of rows) {
  const faq = item.faq_tier1 || {};
  const pre = faq.precheck || {};
  const cond = faq.conditional_gate || {};
  let main = '';
  for (const key of ['canonical_main_topic_keys','derived_canonical_main_topic_keys']) {
    const arr = pre[key] || [];
    if (arr.length) { main = String(arr[0] || ''); break; }
  }
  const answeredBy = String(item.answered_by || '');
  const usedChunkIds = Array.isArray(item.used_chunk_ids) ? item.used_chunk_ids.join(', ') : '';
  const directFit = faq.direct_fit_gate && typeof faq.direct_fit_gate.direct_faq_fit === 'boolean'
    ? faq.direct_fit_gate.direct_faq_fit
    : null;
  let llm_kb='', llm_interpretation='', llm_answer='', faq_absorption='', faq_keying='', faq_normalization='', faq_document='', analysis='', next_action='';
  if (answeredBy === 'FAQ') {
    faq_absorption = directFit ? 'direct_fit_true' : 'direct_fit_missing_or_false';
    faq_keying = main ? 'main_topic_present' : 'main_topic_missing';
    faq_normalization = cond.condition_topic ? 'condition_topic_present' : 'condition_topic_empty';
    faq_document = pre.selected_faq_id && directFit ? 'selected_faq_document_used' : 'document_review_needed';
    analysis = 'FAQ fact summary: ' + summarizeFacts(item, answeredBy, pre, cond, faq.route || '', directFit, main, usedChunkIds) + ' | absorption=' + faq_absorption + ' | keying=' + faq_keying + ' | normalization=' + faq_normalization + ' | document=' + faq_document;
    next_action = directFit && faq.route === 'selector_1' && pre.selected_faq_id ? 'spot_check_faq' : 'manual_review_faq';
  } else if (answeredBy === 'LLM') {
    const chunks = list(item.used_chunk_ids);
    llm_kb = chunks.length ? 'chunk_present' : 'chunk_missing';
    llm_interpretation = item.normalized_query ? 'normalized_query_present' : 'normalized_query_missing';
    if (sameText(item.current_answer, item.prior_answer) && String(item.current_answer || '').trim()) {
      llm_answer = 'matches_prior_answer';
      next_action = 'spot_check_llm';
    } else if (String(item.note || '').includes('問題なし') || String(item.manual_quality || '') === '3') {
      llm_answer = 'manual_sheet_positive';
      next_action = 'spot_check_llm';
    } else if (!chunks.length) {
      llm_answer = 'no_chunk_trace';
      next_action = 'review_llm_retrieval';
    } else {
      llm_answer = 'needs_manual_check';
      next_action = 'manual_review_llm';
    }
    analysis = 'LLM fact summary: ' + summarizeFacts(item, answeredBy, pre, cond, faq.route || '', directFit, main, usedChunkIds) + ' | KB=' + llm_kb + ' | interpretation=' + llm_interpretation + ' | answer=' + llm_answer;
  } else {
    analysis = 'Unknown answer source: ' + summarizeFacts(item, answeredBy, pre, cond, faq.route || '', directFit, main, usedChunkIds);
    next_action = 'manual_review_unknown';
  }
  lines.push([
    item.query || '',
    item.current_answer || '',
    answeredBy,
    item.normalized_query || '',
    pre.selected_faq_id || '',
    main,
    cond.condition_topic || '',
    usedChunkIds,
    llm_kb, llm_interpretation, llm_answer,
    faq_absorption, faq_keying, faq_normalization, faq_document,
    analysis, next_action,
  ].map(esc).join('\\t'));
}
fs.writeFileSync(${JSON.stringify(outputPath)}, lines.join('\\n') + '\\n');
            `,
          ],
          { encoding: 'utf8' }
        );
        if (result.status !== 0) {
          throw new Error(result.stderr || result.stdout || 'partial analysis update failed');
        }
        lastCompleted = progress.completed;
      }
      if (progress.total > 0 && progress.completed >= progress.total) {
        break;
      }
    }
    await sleep(sleepMs);
  }
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : String(error));
  process.exit(1);
});
