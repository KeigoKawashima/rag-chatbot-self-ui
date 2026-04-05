const fs = require('node:fs');
const path = require('node:path');
const { embedText, l2Normalize, getEmbedderMeta } = require('./embedder.js');
const { normalizeStringArray } = require('./ruleBoost.js');

const DEFAULT_INPUT = path.resolve('rag/data/processed/HKN001GNSN.dataset.jsonl');
const DEFAULT_OUTPUT = path.resolve('rag/index/HKN001GNSN.index.json');
const EXPECTED_SCHEMA_VERSION = 'v1';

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
        throw new Error(`Invalid JSONL at line ${idx + 1}: ${error.message}`);
      }
    });
}

function buildEmbeddingInput(row) {
  return String(row.text || '').trim();
}

async function buildIndex(options = {}) {
  const inputPath = path.resolve(options.inputPath || DEFAULT_INPUT);
  const outputPath = path.resolve(options.outputPath || DEFAULT_OUTPUT);
  const facilityId = options.facilityId || 'HKN001GNSN';

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Input dataset not found: ${inputPath}`);
  }

  const rows = readJsonl(inputPath);
  for (const row of rows) {
    if (row.schema_version !== EXPECTED_SCHEMA_VERSION) {
      throw new Error(
        `Unsupported dataset schema_version: ${row.schema_version || '(missing)'} (expected ${EXPECTED_SCHEMA_VERSION})`,
      );
    }
  }
  const records = [];

  for (const row of rows) {
    const embeddingInput = buildEmbeddingInput(row);
    const emb = await embedText(embeddingInput);

    records.push({
      chunk_id: row.chunk_id || '',
      source_chunk_id: row.source_chunk_id || '',
      text: row.text || '',
      title: row.title || '',
      section: row.section || '',
      keywords: normalizeStringArray(row.keywords),
      replaces: normalizeStringArray(row.replaces),
      embedding: l2Normalize(emb),
    });
  }

  const payload = {
    facility_id: facilityId,
    schema_version: EXPECTED_SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    embedder: getEmbedderMeta(),
    size: records.length,
    records,
  };

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(payload, null, 2), 'utf8');

  return {
    inputPath,
    outputPath,
    records: records.length,
    embedder: payload.embedder,
  };
}

module.exports = {
  buildIndex,
};
