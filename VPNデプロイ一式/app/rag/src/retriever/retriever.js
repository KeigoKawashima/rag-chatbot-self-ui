const fs = require('node:fs');
const path = require('node:path');
const { embedText, getRuntimeEmbedderMeta } = require('./embedder.js');
const { calcRuleBoost } = require('./ruleBoost.js');
const { getRetrieverTuning } = require('../config/ragTuning.js');

const DEFAULT_INDEX = path.resolve(__dirname, '../../index/HKN001GNSN.index.json');
const EXPECTED_SCHEMA_VERSION = 'v1';

function resolveIndexPath(indexPath = DEFAULT_INDEX) {
  return path.resolve(indexPath || DEFAULT_INDEX);
}

function dot(a, b) {
  const n = Math.min(a.length, b.length);
  let v = 0;
  for (let i = 0; i < n; i += 1) v += a[i] * b[i];
  return v;
}

function snippet(text, maxLen = 160) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen)}...`;
}

function normalizeReplaces(value) {
  if (Array.isArray(value)) {
    return value.map((v) => String(v || '').trim()).filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return [value.trim()];
  }
  return [];
}

function loadIndex(indexPath = DEFAULT_INDEX) {
  const p = resolveIndexPath(indexPath);
  if (!fs.existsSync(p)) {
    throw new Error(`Index not found: ${p}. Run build_index first.`);
  }
  const payload = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (!payload || !Array.isArray(payload.records)) {
    throw new Error(`Invalid index format: ${p}`);
  }
  return payload;
}

function assertRuntimeCompatibility(index) {
  if (index.schema_version !== EXPECTED_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported index schema_version: ${index.schema_version || '(missing)'} (expected ${EXPECTED_SCHEMA_VERSION}). Rebuild index.`,
    );
  }

  const runtime = getRuntimeEmbedderMeta();
  const idx = index.embedder || {};
  const mismatch = [];

  if (idx.provider !== runtime.provider) {
    mismatch.push(`provider(index=${idx.provider || '(missing)'}, runtime=${runtime.provider})`);
  }
  if (idx.model !== runtime.model) {
    mismatch.push(`model(index=${idx.model || '(missing)'}, runtime=${runtime.model})`);
  }
  if (Number(idx.dim) !== Number(runtime.dim)) {
    mismatch.push(`dim(index=${idx.dim || '(missing)'}, runtime=${runtime.dim})`);
  }

  if (mismatch.length > 0) {
    throw new Error(
      `Embedder mismatch detected (${mismatch.join(', ')}). Run build_index with the current embedder settings before querying.`,
    );
  }

  return runtime;
}

async function retrieve(query, options = {}) {
  const indexPath = resolveIndexPath(options.indexPath || DEFAULT_INDEX);
  const topK = Number(options.topK || 5);
  const prefetchN = Number(options.prefetchN || 20);
  const prefetchNRule = Number(options.prefetchNRule || prefetchN);

  const q = String(query || '').trim();
  if (!q) return [];

  const index = loadIndex(indexPath);
  const runtimeMeta = assertRuntimeCompatibility(index);
  const tuning = getRetrieverTuning();
  const defaultThreshold =
    runtimeMeta.provider === 'local-hash'
      ? tuning.defaultVecThresholdLocalHash
      : tuning.defaultVecThresholdOpenAI;
  const threshold =
    options.vecThreshold === undefined || options.vecThreshold === null
      ? defaultThreshold
      : Number(options.vecThreshold);
  const qEmbedding = await embedText(q);

  const scored = index.records.map((item) => {
    const vecScore = dot(qEmbedding, item.embedding || []);
    return {
      ...item,
      vecScore,
    };
  });

  scored.sort((a, b) => b.vecScore - a.vecScore);
  const topVec = scored.slice(0, prefetchN);
  const ruleCache = new Map();
  for (const item of scored) {
    ruleCache.set(item.chunk_id, calcRuleBoost(q, item));
  }

  const topRule = [...scored]
    .map((item) => ({
      item,
      ruleScore: ruleCache.get(item.chunk_id).ruleScore,
    }))
    .sort((a, b) => b.ruleScore - a.ruleScore)
    .slice(0, prefetchNRule)
    .map((entry) => entry.item);

  const unionMap = new Map();
  for (const item of topVec) unionMap.set(item.chunk_id, item);
  for (const item of topRule) unionMap.set(item.chunk_id, item);
  const prefetch = [...unionMap.values()];

  if (prefetch.length === 0 || prefetch[0].vecScore < threshold) {
    return [];
  }

  const reranked = prefetch.map((item) => {
    const cached = ruleCache.get(item.chunk_id);
    const { ruleScore, reasons } = cached || calcRuleBoost(q, item);
    const finalScore = item.vecScore + ruleScore;
    return {
      chunk_id: item.chunk_id,
      source_chunk_id: item.source_chunk_id || '',
      title: item.title || '',
      section: item.section || '',
      vecScore: Number(item.vecScore.toFixed(6)),
      ruleScore,
      finalScore: Number(finalScore.toFixed(6)),
      text_preview: snippet(item.text, Number(options.snippetLength || 180)),
      reasons,
      replaces: normalizeReplaces(item.replaces),
    };
  });

  reranked.sort((a, b) => b.finalScore - a.finalScore);
  const replacedIds = new Set();
  for (const item of reranked) {
    for (const replacedId of normalizeReplaces(item.replaces)) {
      replacedIds.add(replacedId);
    }
  }

  const filtered = reranked.filter((item) => !replacedIds.has(item.chunk_id));
  return filtered.slice(0, topK);
}

module.exports = {
  retrieve,
  loadIndex,
  resolveIndexPath,
};
