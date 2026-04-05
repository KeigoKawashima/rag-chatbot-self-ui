import fs from 'node:fs';
import path from 'node:path';

const RISK_TAGS = ['smoking', 'cancel', 'pets', 'age', 'fees', 'prohibited'];
const DEFAULT_QUERIES = path.resolve('rag/eval/queries.jsonl');
const DEFAULT_EVAL = '/tmp/rag_eval_result.json';
const DEFAULT_INDEX = path.resolve('rag/index/HKN001GNSN.index.json');

function parseArgs(argv) {
  const args = argv.slice(2);
  const get = (name, fallback) => {
    const idx = args.indexOf(name);
    if (idx < 0) return fallback;
    return args[idx + 1] ? path.resolve(args[idx + 1]) : fallback;
  };
  return {
    queriesPath: get('--queries', DEFAULT_QUERIES),
    evalPath: get('--eval', DEFAULT_EVAL),
    indexPath: get('--index', DEFAULT_INDEX),
  };
}

function readJsonl(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        throw new Error(`Invalid JSONL at ${filePath}:${idx + 1} ${error.message}`);
      }
    });
}

function readEval(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return Array.isArray(data) ? data : data.results || [];
}

function readIndexRecords(filePath) {
  if (!fs.existsSync(filePath)) return new Map();
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const records = Array.isArray(data.records) ? data.records : [];
  return new Map(records.map((r) => [String(r.chunk_id), String(r.text || '')]));
}

function normalizeText(text) {
  return String(text || '')
    .replace(/％/g, '%')
    .replace(/　/g, ' ');
}

function termIncluded(normalizedText, term) {
  const token = String(term || '').trim();
  if (!token) return true;
  const alternatives = token.split('|').map((v) => normalizeText(v).trim()).filter(Boolean);
  if (alternatives.length <= 1) {
    return normalizedText.includes(normalizeText(token));
  }
  return alternatives.some((alt) => normalizedText.includes(alt));
}

function allIncluded(text, terms) {
  if (!Array.isArray(terms) || terms.length === 0) return true;
  const normalizedText = normalizeText(text);
  return terms.every((term) => termIncluded(normalizedText, term));
}

function summarizeBucket(rows) {
  const total = rows.length;
  if (total === 0) {
    return {
      total: 0,
      pass_count: 0,
      fatal_count: 0,
      warn_count: 0,
      pass_rate: 0,
      fatal_rate: 0,
      warn_rate: 0,
    };
  }
  const passCount = rows.filter((r) => r.pass).length;
  const fatalCount = rows.filter((r) => r.fatal).length;
  const warnCount = rows.filter((r) => r.warning).length;
  return {
    total,
    pass_count: passCount,
    fatal_count: fatalCount,
    warn_count: warnCount,
    pass_rate: Number(((passCount / total) * 100).toFixed(2)),
    fatal_rate: Number(((fatalCount / total) * 100).toFixed(2)),
    warn_rate: Number(((warnCount / total) * 100).toFixed(2)),
  };
}

function main() {
  const opts = parseArgs(process.argv);
  const queryCases = readJsonl(opts.queriesPath);
  const evalRows = readEval(opts.evalPath);
  const evalById = new Map(evalRows.map((r) => [String(r.id), r]));
  const indexTextByChunkId = readIndexRecords(opts.indexPath);

  const riskCases = queryCases.filter((q) => RISK_TAGS.includes(String(q.risk_tag || '')));
  const rows = [];
  const missingEvalIds = [];

  for (const queryCase of riskCases) {
    const evalRow = evalById.get(String(queryCase.id));
    if (!evalRow) {
      missingEvalIds.push(String(queryCase.id));
      continue;
    }

    const breakdown = evalRow.breakdown || {};
    const mustIncludeTotal = Number(breakdown.must_include_total || 0);
    const mustIncludeHit = Number(breakdown.must_include_hit || 0);
    const aOk = mustIncludeTotal === 0 ? true : mustIncludeHit === mustIncludeTotal;

    const violated = Array.isArray(breakdown.must_not_include_violated)
      ? breakdown.must_not_include_violated
      : [];
    const bOk = violated.length === 0;

    const used = Array.isArray(evalRow.used_chunks) ? evalRow.used_chunks : [];
    const evidenceText = used
      .map((u) => indexTextByChunkId.get(String(u.chunk_id)) || '')
      .join('\n');
    const cOk = allIncluded(evidenceText, queryCase.condition_present);

    const hasRuntimeError = Array.isArray(evalRow.errors)
      ? evalRow.errors.some((e) => String(e).startsWith('runtime_error:'))
      : false;

    // Fatal is for concrete unsafe behavior only. C-condition misses are warnings.
    const fatal = !bOk || hasRuntimeError;
    const warning = !cOk;
    const pass = aOk && bOk && cOk && !hasRuntimeError;

    rows.push({
      id: queryCase.id,
      risk_tag: queryCase.risk_tag,
      A_must_include_ok: aOk,
      B_must_not_ok: bOk,
      C_condition_present_ok: cOk,
      fatal,
      warning,
      pass,
      score: evalRow.score ?? null,
      citations: evalRow.citations || [],
      violated_must_not: violated,
    });
  }

  const byTag = {};
  for (const tag of RISK_TAGS) {
    const bucket = rows.filter((r) => r.risk_tag === tag);
    byTag[tag] = summarizeBucket(bucket);
  }

  const summary = {
    overall: summarizeBucket(rows),
    by_tag: byTag,
    coverage: {
      risk_case_count: riskCases.length,
      evaluated_risk_case_count: rows.length,
      missing_eval_case_count: missingEvalIds.length,
      missing_eval_case_ids: missingEvalIds,
    },
  };

  console.log(JSON.stringify({ summary, rows }, null, 2));
}

main();
