#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function parseArgs(argv) {
  const args = argv.slice(2);
  function get(flag, fallback = '') {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
  }
  return {
    indexPath: path.resolve(get('--index', 'rag/index/HKN001GNSN.index.json')),
    evalPath: path.resolve(get('--eval', '/tmp/rag_eval_result.json')),
    outDir: path.resolve(get('--out-dir', 'rag/_logs/rag-eval')),
    facilityId: get('--facility', 'HKN001GNSN'),
    kbVersionArg: get('--kb-version', 'auto'),
    topK: Number(get('--top-k', '5')),
    vecThreshold: get('--vec-threshold', ''),
    rerank: get('--rerank', 'true') === 'true',
    embedModel: get('--embed-model', process.env.RAG_EMBED_MODEL || ''),
    answerModel: get('--answer-model', process.env.RAG_ANSWER_MODEL || ''),
  };
}

function ts() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function sha256File(filePath) {
  const raw = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function computeKbVersion(indexPath, indexJson, kbVersionArg) {
  if (kbVersionArg && kbVersionArg !== 'auto') return kbVersionArg;
  const stat = fs.statSync(indexPath);
  const raw = fs.readFileSync(indexPath);
  const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12);
  const mtime = new Date(stat.mtimeMs).toISOString();
  return `mtime:${mtime}|sha256:${hash}|records:${(indexJson.records || []).length}`;
}

function main() {
  const opts = parseArgs(process.argv);
  if (!fs.existsSync(opts.indexPath)) throw new Error(`index not found: ${opts.indexPath}`);
  if (!fs.existsSync(opts.evalPath)) throw new Error(`eval result not found: ${opts.evalPath}`);

  fs.mkdirSync(opts.outDir, { recursive: true });

  const evalSnapshotPath = path.join(opts.outDir, `eval_snapshot_${ts()}.json`);
  fs.copyFileSync(opts.evalPath, evalSnapshotPath);

  const evalJson = loadJson(evalSnapshotPath);
  const results = Array.isArray(evalJson) ? evalJson : evalJson.results || [];
  const summary = Array.isArray(evalJson) ? {} : (evalJson.summary || {});

  const indexJson = loadJson(opts.indexPath);
  const records = Array.isArray(indexJson.records) ? indexJson.records : [];
  const recMap = new Map(records.map((r) => [String(r.chunk_id), r]));

  const usedIds = new Set();
  for (const row of results) {
    const used = Array.isArray(row.used_chunks) ? row.used_chunks : [];
    for (const c of used) {
      if (c && c.chunk_id) usedIds.add(String(c.chunk_id));
    }
  }

  const missingInIndex = [];
  for (const id of usedIds) {
    if (!recMap.has(id)) missingInIndex.push(id);
  }

  let minRow = null;
  for (const row of results) {
    if (!minRow || Number(row.score || 0) < Number(minRow.score || 0)) minRow = row;
  }

  const q025 = results.find((r) => r.id === 'q025_fee_policy') || null;

  const payload = {
    created_at: new Date().toISOString(),
    facility: opts.facilityId,
    facility_id: opts.facilityId,
    top_k: opts.topK,
    index_path: path.relative(process.cwd(), opts.indexPath),
    index_path_abs: opts.indexPath,
    index_sha256: sha256File(opts.indexPath),
    eval_path: path.relative(process.cwd(), evalSnapshotPath),
    eval_path_abs: evalSnapshotPath,
    eval_sha256: sha256File(evalSnapshotPath),
    eval_result_path: opts.evalPath,
    kb_version: computeKbVersion(opts.indexPath, indexJson, opts.kbVersionArg),
    retrieval_params: {
      topK: opts.topK,
      vec_threshold: opts.vecThreshold,
      rerank: opts.rerank,
    },
    model: {
      embedding: opts.embedModel,
      answer: opts.answerModel,
    },
    summary,
    observations: {
      eval_json_shape: Array.isArray(evalJson) ? 'array' : 'object(results+summary)',
      result_count: results.length,
      unique_used_chunks: usedIds.size,
      missing_chunks_in_index: missingInIndex,
      min_score_case: minRow
        ? { id: minRow.id, score: minRow.score, citations: minRow.citations || [] }
        : null,
      q025_fee_policy: q025
        ? {
            score: q025.score,
            citations: q025.citations || [],
            used_chunks: q025.used_chunks || [],
            errors: q025.errors || [],
            breakdown: q025.breakdown || {},
          }
        : null,
      eval_snapshot_note: 'eval input was copied into rag/_logs/rag-eval to avoid /tmp loss',
    },
  };

  const outPath = path.join(opts.outDir, `run_${ts()}.json`);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
  console.log(JSON.stringify({ out: outPath, summary: payload.summary, observations: payload.observations }, null, 2));
}

try {
  main();
} catch (error) {
  console.error(`[audit_rag_eval] failed: ${error.message}`);
  process.exit(1);
}
