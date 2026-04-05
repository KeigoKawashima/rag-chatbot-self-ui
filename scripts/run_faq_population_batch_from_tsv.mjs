import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { classifyFaqReviewProposal } = require('../rag/server/faqProposalIntake.js');
const { upsertFaqReviewProposals } = require('../rag/server/faqReviewStore.js');

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const TSV_PATH = path.resolve(
  process.env.FAQ_POPULATION_TSV_PATH || path.resolve(SCRIPT_DIR, '_fixtures', 'manual260318.tsv')
);
const ENDPOINT = String(process.env.FAQ_POPULATION_ENDPOINT || 'https://rag.dreseo.com/chat').trim();
const REFERER = String(
  process.env.FAQ_POPULATION_REFERER || 'https://rag.dreseo.com/yado-chat/noel/gensen/'
).trim();
const FACILITY_SLUG = String(process.env.FAQ_POPULATION_FACILITY_SLUG || 'noel-hakone-gensen').trim();
const TIMEOUT_MS = Math.max(5000, Number(process.env.FAQ_POPULATION_TIMEOUT_MS || 45000) || 45000);
const FACILITY_ID = String(process.env.FAQ_POPULATION_FACILITY_ID || 'HKN001GNSN').trim();
const IMPORT_TO_FAQ_REVIEW = process.env.FAQ_POPULATION_IMPORT_TO_FAQ_REVIEW !== '0';

function nowIso() {
  return new Date().toISOString();
}

function safeSlug(text) {
  return String(text || '')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
}

function parseTsvLine(line) {
  const out = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === '\t' && !inQuotes) {
      out.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out;
}

function loadRows(tsvPath) {
  const text = fs.readFileSync(tsvPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const header = parseTsvLine(lines[0]);
  const rows = [];
  for (const line of lines.slice(1)) {
    const cols = parseTsvLine(line);
    const row = {};
    for (let i = 0; i < header.length; i += 1) {
      row[header[i]] = cols[i] || '';
    }
    rows.push(row);
  }
  return rows;
}

function pickFirstFilled(row, keys) {
  for (const key of keys) {
    const value = String(row && row[key] || '').trim();
    if (value) return value;
  }
  return '';
}

function toTsvCell(value) {
  const text = String(value == null ? '' : value);
  if (!/["\t\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

function inferAnsweredBy(body) {
  const debugRetrieval = body && body.debug_retrieval && typeof body.debug_retrieval === 'object'
    ? body.debug_retrieval
    : {};
  const faq = debugRetrieval.faq_tier1 && typeof debugRetrieval.faq_tier1 === 'object'
    ? debugRetrieval.faq_tier1
    : {};
  const precheck = faq.precheck && typeof faq.precheck === 'object' ? faq.precheck : {};
  const directFitGate = faq.direct_fit_gate && typeof faq.direct_fit_gate === 'object' ? faq.direct_fit_gate : {};
  const route = String(faq.route || '').trim();
  const selectedFaqId = String(precheck.selected_faq_id || '').trim();
  const supportAssessment = String(body && body.support_assessment || '').trim();
  const supportStrengthType = String(body && body.support_strength_type || '').trim();
  if (
    route === 'selector_1'
    && selectedFaqId
    && (
      directFitGate.direct_faq_fit === true
      || supportAssessment === 'faq_tier1'
      || supportStrengthType === 'fixed_answer'
    )
  ) {
    return 'FAQ';
  }
  return 'LLM';
}

async function postChat(query, sessionId) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        referer: REFERER,
      },
      body: JSON.stringify({
        query,
        facilitySlug: FACILITY_SLUG,
        options: {
          conversation_meta: {
            session_id: sessionId,
          },
        },
      }),
      signal: controller.signal,
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (_) {
      json = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      body: json,
      raw: text,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const rows = loadRows(TSV_PATH);
  const logRoot = path.resolve(
    process.env.FAQ_POPULATION_LOG_ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), '_logs')
  );
  const outDir = path.resolve(logRoot, new Date().toISOString().slice(0, 10));
  fs.mkdirSync(outDir, { recursive: true });
  const runId = nowIso().replace(/[:.]/g, '-');
  const outPath = path.join(outDir, `faq_population_batch_${runId}.json`);
  const summaryPath = path.join(outDir, `faq_population_batch_${runId}.tsv`);

  const state = {
    generated_at: nowIso(),
    endpoint: ENDPOINT,
    referer: REFERER,
    facility_slug: FACILITY_SLUG,
    tsv_path: TSV_PATH,
    total: rows.length,
    completed: 0,
    errors: 0,
    results: [],
  };

  const flush = () => {
    fs.writeFileSync(outPath, JSON.stringify(state, null, 2));
    const summaryLines = [
      ['query', 'answer', 'answered_by', 'elapsed_ms'].join('\t'),
      ...state.results.map((item) => [
        toTsvCell(item.query),
        toTsvCell(item.current_answer),
        toTsvCell(item.answered_by),
        toTsvCell(item.elapsed_ms),
      ].join('\t')),
    ];
    fs.writeFileSync(summaryPath, `${summaryLines.join('\n')}\n`, 'utf8');
  };

  let importedKeyCount = 0;
  let importedDocumentCount = 0;

  const importResultToFaqReview = (result) => {
    if (!IMPORT_TO_FAQ_REVIEW || !FACILITY_ID) return;
    const classified = classifyFaqReviewProposal({ facilityId: FACILITY_ID, result });
    if (!classified || !classified.proposal) return;
    if (classified.kind === 'key') importedKeyCount += 1;
    if (classified.kind === 'document') importedDocumentCount += 1;
    upsertFaqReviewProposals({
      facilityId: FACILITY_ID,
      keyProposals: classified.kind === 'key' ? [classified.proposal] : [],
      documentProposals: classified.kind === 'document' ? [classified.proposal] : [],
    });
  };

  flush();

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const query = pickFirstFilled(row, ['質問', 'query']);
    const priorAnswer = pickFirstFilled(row, ['回答', 'answer']);
    const quality = String(row['回答精度（3：問題なし）'] || '').trim();
    const priority = String(row['修正優先レベル（3：最優先）'] || '').trim();
    const note = String(row['回答内容備考'] || '').trim();
    const startedAt = Date.now();
    const sessionId = `faq-pop-${index + 1}-${crypto.randomUUID()}`;

    try {
      const response = await postChat(query, sessionId);
      const body = response.body && typeof response.body === 'object' ? response.body : {};
      const answeredBy = response.ok ? inferAnsweredBy(body) : '';
      state.results.push({
        index: index + 1,
        query,
        prior_answer: priorAnswer,
        manual_quality: quality,
        manual_priority: priority,
        note,
        elapsed_ms: Date.now() - startedAt,
        http_ok: response.ok,
        http_status: response.status,
        current_answer: String(body.answer || ''),
        answered_by: answeredBy,
        decision_type: String(body.decision_type || ''),
        support_assessment: String(body.support_assessment || ''),
        support_strength_type: String(body.support_strength_type || ''),
        normalized_query:
          body.debug_retrieval && typeof body.debug_retrieval.normalized_query === 'string'
            ? body.debug_retrieval.normalized_query
            : '',
        heuristic_topic_keys:
          body.debug_retrieval && Array.isArray(body.debug_retrieval.heuristic_topic_keys)
            ? body.debug_retrieval.heuristic_topic_keys
            : [],
        faq_tier1:
          body.debug_retrieval && body.debug_retrieval.faq_tier1 && typeof body.debug_retrieval.faq_tier1 === 'object'
            ? body.debug_retrieval.faq_tier1
            : null,
        phase_timing_ms:
          body.phase_timing_ms && typeof body.phase_timing_ms === 'object' ? body.phase_timing_ms : null,
        decision_reasons: Array.isArray(body.decision_reasons) ? body.decision_reasons : [],
        citations: Array.isArray(body.citations) ? body.citations : [],
        used_chunk_ids: Array.isArray(body.used_chunks)
          ? body.used_chunks.map((chunk) => chunk && (chunk.chunk_id || chunk.id)).filter(Boolean)
          : [],
        error: '',
        raw_response: response.ok ? '' : String(response.raw || ''),
      });
    } catch (error) {
      state.errors += 1;
      state.results.push({
        index: index + 1,
        query,
        prior_answer: priorAnswer,
        manual_quality: quality,
        manual_priority: priority,
        note,
        elapsed_ms: Date.now() - startedAt,
        http_ok: false,
        http_status: 0,
        current_answer: '',
        answered_by: '',
        decision_type: '',
        support_assessment: '',
        support_strength_type: '',
        normalized_query: '',
        heuristic_topic_keys: [],
        faq_tier1: null,
        phase_timing_ms: null,
        decision_reasons: [],
        citations: [],
        used_chunk_ids: [],
        error: error && error.message ? String(error.message) : 'request_failed',
        raw_response: '',
      });
    }
    state.completed = index + 1;
    importResultToFaqReview(state.results[state.results.length - 1]);
    flush();
  }

  if (IMPORT_TO_FAQ_REVIEW && FACILITY_ID) {
    const saved = upsertFaqReviewProposals({
      facilityId: FACILITY_ID,
      keyProposals: [],
      documentProposals: [],
    });
    state.faq_review_import = {
      facility_id: FACILITY_ID,
      imported_key_count: importedKeyCount,
      imported_document_count: importedDocumentCount,
      state_key_count: Array.isArray(saved && saved.keyProposals) ? saved.keyProposals.length : 0,
      state_document_count: Array.isArray(saved && saved.documentProposals) ? saved.documentProposals.length : 0,
    };
    flush();
  }

  flush();
  console.log(JSON.stringify({ json: outPath, tsv: summaryPath }, null, 2));
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : String(error));
  process.exit(1);
});
