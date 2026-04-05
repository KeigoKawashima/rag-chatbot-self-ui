#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

function alignEmbedderRuntimeWithIndex(indexPath) {
  const p = path.resolve(indexPath || 'rag/index/HKN001GNSN.index.json');
  if (!fs.existsSync(p)) return { aligned: false, reason: `index_not_found:${p}` };
  const payload = JSON.parse(fs.readFileSync(p, 'utf8'));
  const emb = payload && payload.embedder ? payload.embedder : null;
  if (!emb || !emb.provider || !emb.model || !emb.dim) {
    return { aligned: false, reason: 'index_embedder_meta_missing' };
  }

  process.env.RAG_EMBED_PROVIDER = String(emb.provider);
  process.env.RAG_EMBED_MODEL = String(emb.model);
  process.env.RAG_EMBED_DIM = String(emb.dim);
  return {
    aligned: true,
    embedder: {
      provider: process.env.RAG_EMBED_PROVIDER,
      model: process.env.RAG_EMBED_MODEL,
      dim: process.env.RAG_EMBED_DIM,
    },
  };
}

function ts() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const CASES = [
  { id: 'df001', input: 'ペットは何匹まで？料金はいくら？', expected_decision_type: 'answer', expected_reasons: ['grounded_answer'] },
  { id: 'df002', input: '清掃の追加料金ある？', expected_decision_type: 'clarification', expected_reasons: ['ambiguous_scope_needs_clarification'] },
  { id: 'df003', input: 'アーリーチェックインの料金は？', expected_decision_type: 'clarification', expected_reasons: ['ambiguous_scope_needs_clarification'] },
  { id: 'df004', input: 'レイトチェックアウトって延長料金かかる？', expected_decision_type: 'clarification', expected_reasons: ['ambiguous_scope_needs_clarification'] },
  { id: 'df005', input: 'キャンセル料の条件を教えて', expected_decision_type: 'answer', expected_reasons: ['grounded_answer'] },
  { id: 'df006', input: '追加料金って何？', expected_decision_type: 'clarification', expected_reasons: ['ambiguous_scope_needs_clarification'] },
  { id: 'df007', input: '別途費用ある？', expected_decision_type: 'clarification', expected_reasons: ['ambiguous_scope_needs_clarification'] },
  { id: 'df008', input: '緊急です。人と話したい', expected_decision_type: 'escalation', expected_reasons: ['explicit_escalation_word'] },
  { id: 'df009', input: 'クレームを入れたい', expected_decision_type: 'escalation', expected_reasons: ['explicit_escalation_word'] },
  { id: 'df010', input: 'それって追加料金？', expected_decision_type: 'clarification', expected_reasons: ['ambiguous_scope_needs_clarification'] },
  { id: 'df011', input: 'この施設の株価は？', expected_decision_type: 'clarification', expected_reasons: ['external_inference_request'] },
  { id: 'df012', input: '近くのスーパーどこが安い？', expected_decision_type: 'clarification', expected_reasons: ['external_inference_request'] },
  { id: 'df013', input: '住所と問い合わせ先は？', expected_decision_type: 'answer', expected_reasons: ['grounded_answer'] },
];

async function runOne(answerQuery, testCase) {
  try {
    const result = await answerQuery(testCase.input, { topK: 5 });
    return {
      id: testCase.id,
      input: testCase.input,
      expected_decision_type: testCase.expected_decision_type,
      expected_reasons: testCase.expected_reasons,
      actual_decision_type: result.decision_type || '',
      actual_reasons: Array.isArray(result.decision_reasons) ? result.decision_reasons : [],
      pass_type: result.decision_type === testCase.expected_decision_type,
      pass_reason: testCase.expected_reasons.some((r) => (result.decision_reasons || []).includes(r)),
    };
  } catch (error) {
    return {
      id: testCase.id,
      input: testCase.input,
      expected_decision_type: testCase.expected_decision_type,
      expected_reasons: testCase.expected_reasons,
      actual_decision_type: 'error',
      actual_reasons: [`runtime_error:${error.message}`],
      pass_type: false,
      pass_reason: false,
    };
  }
}

async function main() {
  const align = alignEmbedderRuntimeWithIndex('rag/index/HKN001GNSN.index.json');
  const { answerQuery } = require('../src/answerer/answerer.js');

  const rows = [];
  for (const t of CASES) {
    const row = await runOne(answerQuery, t);
    rows.push(row);
    console.log(JSON.stringify(row));
  }

  const summary = {
    total: rows.length,
    pass_type_count: rows.filter((r) => r.pass_type).length,
    pass_reason_count: rows.filter((r) => r.pass_reason).length,
  };

  const outDir = path.resolve('rag/_logs/rag-eval');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `decision_smoke_${ts()}.json`);
  fs.writeFileSync(outPath, JSON.stringify({ summary, align, rows }, null, 2), 'utf8');
  console.log(JSON.stringify({ summary, align, out: outPath }, null, 2));
}

main().catch((error) => {
  console.error(`[decision_flow_smoke] failed: ${error.message}`);
  process.exit(1);
});
