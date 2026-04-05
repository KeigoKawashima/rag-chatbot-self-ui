import fs from 'node:fs';
import path from 'node:path';

function toTsvCell(value) {
  const text = String(value == null ? '' : value);
  if (!/["\t\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

function normalizeStringList(values) {
  return Array.isArray(values)
    ? values.map((value) => String(value || '').trim()).filter(Boolean)
    : [];
}

function pickFirstNonEmpty(...values) {
  for (const value of values) {
    const text = String(value || '').trim();
    if (text) return text;
  }
  return '';
}

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function sameText(a, b) {
  return String(a || '').trim() === String(b || '').trim();
}

function summarizeFacts(item, row, faq, precheck, conditionalGate, directFitGate) {
  const facts = [];
  if (row.answered_by) facts.push(`answered_by=${row.answered_by}`);
  if (precheck.selected_faq_id) facts.push(`selected_faq_id=${precheck.selected_faq_id}`);
  if (row.main_topic) facts.push(`main_topic=${row.main_topic}`);
  if (row.condition_topic) facts.push(`condition_topic=${row.condition_topic}`);
  if (row.used_chunk_ids) facts.push(`used_chunk_ids=${row.used_chunk_ids}`);
  if (item.support_assessment) facts.push(`support_assessment=${item.support_assessment}`);
  if (item.support_strength_type) facts.push(`support_strength_type=${item.support_strength_type}`);
  if (faq.route) facts.push(`faq_route=${faq.route}`);
  if (directFitGate && typeof directFitGate.direct_faq_fit === 'boolean') {
    facts.push(`direct_faq_fit=${directFitGate.direct_faq_fit}`);
  }
  if (item.manual_quality) facts.push(`manual_quality=${item.manual_quality}`);
  if (item.note) facts.push(`manual_note=${String(item.note).trim()}`);
  if (sameText(item.current_answer, item.prior_answer) && String(item.current_answer || '').trim()) {
    facts.push('current_equals_prior=true');
  }
  if (
    conditionalGate &&
    conditionalGate.answer_changes_if_reasons_or_conditions_removed &&
    !row.condition_topic
  ) {
    facts.push('conditional_without_condition_topic=true');
  }
  return facts.join(' / ');
}

function classifyLlm(item, row) {
  const chunks = normalizeStringList(item && item.used_chunk_ids);
  const note = String(item && item.note || '').trim();
  const supportAssessment = String(item && item.support_assessment || '').trim();
  const supportStrength = String(item && item.support_strength_type || '').trim();
  const current = String(item && item.current_answer || '').trim();
  const prior = String(item && item.prior_answer || '').trim();
  const quality = String(item && item.manual_quality || '').trim();

  const llmKb = chunks.length > 0 ? 'chunk_present' : 'chunk_missing';
  const llmInterpretation = row.normalized_query ? 'normalized_query_present' : 'normalized_query_missing';
  let llmAnswer = 'needs_manual_check';
  let nextAction = 'manual_review_llm';

  if (prior && current && sameText(current, prior)) {
    llmAnswer = 'matches_prior_answer';
    nextAction = 'spot_check_llm';
  } else if (note.includes('問題なし') || quality === '3') {
    llmAnswer = 'manual_sheet_positive';
    nextAction = 'spot_check_llm';
  } else if (!chunks.length) {
    llmAnswer = 'no_chunk_trace';
    nextAction = 'review_llm_retrieval';
  }

  const analysis = [
    `LLM fact summary: ${summarizeFacts(item, row, {}, {}, {}, null)}`,
    `KB=${llmKb}`,
    `interpretation=${llmInterpretation}`,
    `answer=${llmAnswer}`,
  ].join(' | ');

  const factSummary = summarizeFacts(item, row, {}, {}, {}, null);
  const externalNote = String(item && item.note || '').trim();
  const hypothesis = String(item && item.manual_quality || '') !== '3'
    ? '外部評価で低評価。used_chunk本文、normalized_query、回答文の三層のどこでずれたか追加確認が必要。'
    : '現時点で大きな問題は見えていないが、chunk本文と回答整合の spot check は必要。';
  const requiredFacts = [
    row.used_chunk_ids ? 'used_chunk本文' : 'retrieval trace',
    row.normalized_query ? 'normalized_query妥当性' : 'query normalization trace',
    'current_answerの記述根拠',
  ].join(' / ');
  const responsibility = 'llm_retrieval_or_interpretation_or_answering';

  return {
    llm_kb: llmKb,
    llm_interpretation: llmInterpretation,
    llm_answer: llmAnswer,
    fact_summary: factSummary,
    external_note: externalNote,
    hypothesis,
    required_facts: requiredFacts,
    responsibility,
    analysis,
    next_action: nextAction,
  };
}

function classifyFaq(item, row, faq, precheck, conditionalGate, directFitGate) {
  const route = String(faq && faq.route || '').trim();
  const selectedFaqId = String(precheck && precheck.selected_faq_id || '').trim();
  const directFit = Boolean(directFitGate && directFitGate.direct_faq_fit);
  const faqAbsorption = directFit ? 'direct_fit_true' : 'direct_fit_missing_or_false';
  const faqKeying = row.main_topic ? 'main_topic_present' : 'main_topic_missing';
  const faqNormalization = row.condition_topic ? 'condition_topic_present' : 'condition_topic_empty';
  const faqDocument = selectedFaqId && directFit ? 'selected_faq_document_used' : 'document_review_needed';

  let nextAction = 'manual_review_faq';
  if (directFit && route === 'selector_1' && selectedFaqId) {
    nextAction = 'spot_check_faq';
  } else if (!directFit) {
    nextAction = 'review_faq_fit';
  }

  const analysis = [
    `FAQ fact summary: ${summarizeFacts(item, row, faq, precheck, conditionalGate, directFitGate)}`,
    `absorption=${faqAbsorption}`,
    `keying=${faqKeying}`,
    `normalization=${faqNormalization}`,
    `document=${faqDocument}`,
  ].join(' | ');

  const factSummary = summarizeFacts(item, row, faq, precheck, conditionalGate, directFitGate);
  const externalNote = String(item && item.note || '').trim();
  const hypothesis = directFit
    ? 'FAQで閉じている。誤吸着でないか、selected_faq文面とquery主眼の一致確認が必要。'
    : 'FAQ候補には当たっているが direct fit 不成立。文面不足か key 粒度不足かの切り分けが必要。';
  const requiredFacts = [
    precheck.selected_faq_id ? 'selected_faq文面' : 'selected_faq未確定理由',
    row.main_topic ? 'main_topic妥当性' : 'main_topic導出 trace',
    row.condition_topic ? 'condition_topic正規化' : 'condition_topic不要/不足判定',
    'direct_fit_gate reasoning',
  ].join(' / ');
  const responsibility = directFit ? 'faq_absorption_review' : 'faq_key_or_document_review';

  return {
    faq_absorption: faqAbsorption,
    faq_keying: faqKeying,
    faq_normalization: faqNormalization,
    faq_document: faqDocument,
    fact_summary: factSummary,
    external_note: externalNote,
    hypothesis,
    required_facts: requiredFacts,
    responsibility,
    analysis,
    next_action: nextAction,
  };
}

function buildRowsFromBatch(batchPath, datasetName = '') {
  const batch = loadJson(batchPath);
  const results = Array.isArray(batch.results) ? batch.results : [];
  return results.map((item) => {
    const faq = item && item.faq_tier1 && typeof item.faq_tier1 === 'object' ? item.faq_tier1 : {};
    const precheck = faq.precheck && typeof faq.precheck === 'object' ? faq.precheck : {};
    const conditionalGate = faq.conditional_gate && typeof faq.conditional_gate === 'object' ? faq.conditional_gate : {};
    const directFitGate = faq.direct_fit_gate && typeof faq.direct_fit_gate === 'object' ? faq.direct_fit_gate : null;
    const row = {
      dataset: datasetName,
      query: String(item && item.query || '').trim(),
      answer: String(item && item.current_answer || '').trim(),
      answered_by: String(item && item.answered_by || '').trim(),
      normalized_query: String(item && item.normalized_query || '').trim(),
      selected_faq_id: String(precheck.selected_faq_id || '').trim(),
      main_topic: pickFirstNonEmpty(
        ...(Array.isArray(precheck.canonical_main_topic_keys) ? precheck.canonical_main_topic_keys : []),
        ...(Array.isArray(precheck.derived_canonical_main_topic_keys) ? precheck.derived_canonical_main_topic_keys : []),
        ...(Array.isArray(item && item.heuristic_topic_keys) ? item.heuristic_topic_keys : [])
      ),
      condition_topic: String(conditionalGate.condition_topic || '').trim(),
      used_chunk_ids: normalizeStringList(item && item.used_chunk_ids).join(', '),
      llm_kb: '',
      llm_interpretation: '',
      llm_answer: '',
      faq_absorption: '',
      faq_keying: '',
      faq_normalization: '',
      faq_document: '',
      fact_summary: '',
      external_note: '',
      hypothesis: '',
      required_facts: '',
      responsibility: '',
      analysis: '',
      next_action: '',
    };

    if (row.answered_by === 'FAQ') {
      Object.assign(row, classifyFaq(item, row, faq, precheck, conditionalGate, directFitGate));
    } else if (row.answered_by === 'LLM') {
      Object.assign(row, classifyLlm(item, row));
    } else {
      row.analysis = `Unclassified fact summary: ${summarizeFacts(item, row, faq, precheck, conditionalGate, directFitGate)}`;
      row.next_action = 'manual_review_unknown';
    }

    return row;
  });
}

function main() {
  const manifestPath = process.argv[2] ? path.resolve(process.argv[2]) : '';
  const outPath = process.argv[3] ? path.resolve(process.argv[3]) : '';
  const datasetName = process.argv[4] ? String(process.argv[4]).trim() : '';
  if (!manifestPath || !outPath) {
    throw new Error('Usage: node scripts/build_faq_population_analysis_sheet.mjs <suite-manifest.json|batch.json> <output.tsv> [dataset-name]');
  }
  const payload = loadJson(manifestPath);
  const rows = Array.isArray(payload.datasets)
    ? payload.datasets.flatMap((dataset) =>
        buildRowsFromBatch(dataset.batch_json_path, String(dataset.name || '').trim())
      )
    : buildRowsFromBatch(manifestPath, datasetName);
  const header = [
    'dataset',
    'query',
    'answer',
    'answered_by',
    'normalized_query',
    'selected_faq_id',
    'main_topic',
    'condition_topic',
    'used_chunk_ids',
    'llm_kb',
    'llm_interpretation',
    'llm_answer',
    'faq_absorption',
    'faq_keying',
    'faq_normalization',
    'faq_document',
    'fact_summary',
    'external_note',
    'hypothesis',
    'required_facts',
    'responsibility',
    'analysis',
    'next_action',
  ];
  const lines = [
    header.join('\t'),
    ...rows.map((row) => header.map((key) => toTsvCell(row[key])).join('\t')),
  ];
  fs.writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
  console.log(JSON.stringify({ output: outPath, rows: rows.length }, null, 2));
}

main();
