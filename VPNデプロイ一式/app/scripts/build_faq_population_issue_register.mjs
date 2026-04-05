import fs from 'node:fs';
import path from 'node:path';

function parseTsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (ch === '\t' && !inQuotes) {
      row.push(cell);
      cell = '';
      continue;
    }

    if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(cell);
      cell = '';
      if (row.some((value) => String(value || '').length > 0)) rows.push(row);
      row = [];
      continue;
    }

    cell += ch;
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((value) => String(value || '').length > 0)) rows.push(row);
  }

  if (!rows.length) return [];
  const header = rows[0];
  return rows.slice(1).map((cols) => {
    const out = {};
    for (let i = 0; i < header.length; i += 1) out[header[i]] = cols[i] || '';
    return out;
  });
}

function toTsvCell(value) {
  const text = String(value == null ? '' : value);
  if (!/["\t\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function loadText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function buildManualIndex(manifest) {
  const index = new Map();
  for (const dataset of manifest.datasets || []) {
    const batch = loadJson(dataset.batch_json_path);
    for (const item of batch.results || []) {
      index.set(`${dataset.name}\t${String(item.query || '').trim()}`, {
        manual_quality: String(item.manual_quality || '').trim(),
        manual_priority: String(item.manual_priority || '').trim(),
        manual_note: String(item.note || '').trim(),
      });
    }
  }
  return index;
}

function classifyIssue(row, manual) {
  const answeredBy = String(row.answered_by || '').trim();
  const mq = String(manual.manual_quality || '').trim();
  const note = String(manual.manual_note || '').trim();
  const priority = String(manual.manual_priority || '').trim();

  if (!answeredBy || !String(row.answer || '').trim()) {
    return {
      issue_category: 'runtime_failure',
      issue_subcategory: 'no_answer',
      fact: row.fact_summary,
      hypothesis: '実行時に回答を返せていない。HTTP/timeout/例外ログの確認が必要。',
      required_facts: 'request log / error field / timeout trace',
      responsibility: 'runtime_or_api',
      review_priority: priority || '3',
    };
  }

  if (mq === '3' && (!note || note === '問題なし')) {
    return {
      issue_category: 'ok',
      issue_subcategory: answeredBy === 'FAQ' ? 'faq_ok' : 'llm_ok',
      fact: row.fact_summary,
      hypothesis: '現時点では重大問題なし。spot check のみ。',
      required_facts: row.required_facts,
      responsibility: row.responsibility,
      review_priority: priority || '0',
    };
  }

  if (answeredBy === 'FAQ') {
    let category = 'faq_review_needed';
    let subcategory = 'faq_answer_gap';
    if (row.faq_absorption !== 'direct_fit_true') {
      category = 'faq_document_or_key_gap';
      subcategory = 'faq_fit_false';
    } else if (row.faq_document !== 'selected_faq_document_used') {
      category = 'faq_document_gap';
      subcategory = 'faq_document_insufficient';
    } else if (row.faq_keying === 'main_topic_missing') {
      category = 'faq_key_gap';
      subcategory = 'main_topic_missing';
    } else if (row.faq_normalization === 'condition_topic_empty' && String(row.condition_topic || '').trim()) {
      category = 'faq_normalization_gap';
      subcategory = 'condition_key_not_absorbed';
    } else {
      category = 'faq_answer_gap';
      subcategory = 'faq_hit_but_note_negative';
    }
    return {
      issue_category: category,
      issue_subcategory: subcategory,
      fact: row.fact_summary,
      hypothesis: note
        ? `外部評価との差分あり。${note}`
        : 'FAQで閉じているが、selected_faq文面とquery主眼の一致確認が必要。',
      required_facts: row.required_facts,
      responsibility: row.responsibility || 'faq_review',
      review_priority: priority || '3',
    };
  }

  if (answeredBy === 'LLM') {
    let category = 'llm_review_needed';
    let subcategory = 'llm_answer_gap';
    if (row.llm_kb === 'chunk_missing') {
      category = 'llm_retrieval_gap';
      subcategory = 'no_chunk_trace';
    } else if (row.llm_interpretation === 'normalized_query_missing') {
      category = 'llm_interpretation_gap';
      subcategory = 'normalized_query_missing';
    } else if (row.llm_answer === 'matches_prior_answer' || row.llm_answer === 'manual_sheet_positive') {
      category = 'llm_review_needed';
      subcategory = 'external_note_conflict';
    } else {
      category = 'llm_answer_gap';
      subcategory = 'answer_needs_manual_check';
    }
    return {
      issue_category: category,
      issue_subcategory: subcategory,
      fact: row.fact_summary,
      hypothesis: note
        ? `外部評価との差分あり。${note}`
        : row.hypothesis,
      required_facts: row.required_facts,
      responsibility: row.responsibility || 'llm_review',
      review_priority: priority || '3',
    };
  }

  return {
    issue_category: 'unknown',
    issue_subcategory: 'unclassified',
    fact: row.fact_summary,
    hypothesis: '分類不能。元ログを確認。',
    required_facts: row.required_facts,
    responsibility: row.responsibility || 'unknown',
    review_priority: priority || '3',
  };
}

function main() {
  const manifestPath = process.argv[2] ? path.resolve(process.argv[2]) : '';
  const analysisPath = process.argv[3] ? path.resolve(process.argv[3]) : '';
  const outPath = process.argv[4] ? path.resolve(process.argv[4]) : '';
  if (!manifestPath || !analysisPath || !outPath) {
    throw new Error('Usage: node scripts/build_faq_population_issue_register.mjs <suite-manifest.json> <analysis.tsv> <output.tsv>');
  }

  const manifest = loadJson(manifestPath);
  const analysisRows = parseTsv(loadText(analysisPath));
  const manualIndex = buildManualIndex(manifest);

  const header = [
    'dataset',
    'query',
    'answered_by',
    'issue_category',
    'issue_subcategory',
    'review_priority',
    'fact',
    'external_note',
    'hypothesis',
    'required_facts',
    'responsibility',
    'selected_faq_id',
    'main_topic',
    'condition_topic',
    'used_chunk_ids',
    'analysis',
    'next_action',
  ];

  const rows = analysisRows.map((row) => {
    const manual = manualIndex.get(`${row.dataset}\t${String(row.query || '').trim()}`) || {
      manual_quality: '',
      manual_priority: '',
      manual_note: row.external_note || '',
    };
    const issue = classifyIssue(row, manual);
    return {
      dataset: row.dataset,
      query: row.query,
      answered_by: row.answered_by,
      issue_category: issue.issue_category,
      issue_subcategory: issue.issue_subcategory,
      review_priority: issue.review_priority,
      fact: issue.fact,
      external_note: manual.manual_note || row.external_note || '',
      hypothesis: issue.hypothesis,
      required_facts: issue.required_facts,
      responsibility: issue.responsibility,
      selected_faq_id: row.selected_faq_id,
      main_topic: row.main_topic,
      condition_topic: row.condition_topic,
      used_chunk_ids: row.used_chunk_ids,
      analysis: row.analysis,
      next_action: row.next_action,
    };
  });

  const lines = [
    header.join('\t'),
    ...rows.map((row) => header.map((key) => toTsvCell(row[key])).join('\t')),
  ];
  fs.writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
  console.log(JSON.stringify({ output: outPath, rows: rows.length }, null, 2));
}

main();
