const fs = require('node:fs');
const path = require('node:path');

const {
  buildDefaultChunkspecPath,
  buildDefaultDatasetPath,
} = require('../../config/facilityConfig.js');

const SCHEMA_VERSION = 'v1';
const STOP_MARKERS = new Set(['【旧チャンク】', '【未投入（残タスク）】']);
const SEPARATOR_LINE = '────────────────────────────────────';

function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildChunkspecDatasetConfig(options = {}) {
  const facilityId = String(options.facilityId || '').trim();
  if (!facilityId) {
    throw new Error('facility_id is required');
  }
  const inputPath = path.resolve(options.inputPath || buildDefaultChunkspecPath(facilityId));
  const outputPath = path.resolve(options.outputPath || buildDefaultDatasetPath(facilityId));
  return {
    facilityId,
    inputPath,
    outputPath,
    sourceFile: path.basename(inputPath),
    chunkHeaderPattern: new RegExp(
      `^${escapeRegex(facilityId)}-\\d{3}(?:-[A-Z])?\\s+\\|\\s+.+\\s+\\|\\s+[a-z_]+$`,
    ),
  };
}

function toTrimmedString(value) {
  if (typeof value !== 'string') return '';
  return value.trim();
}

function ensureSentence(text) {
  const trimmed = toTrimmedString(text);
  if (!trimmed) return '';
  return /[。！？]$/.test(trimmed) ? trimmed : `${trimmed}。`;
}

function parseHeader(line, chunkHeaderPattern) {
  const parts = line.split('|').map((part) => part.trim());
  if (parts.length !== 3) {
    throw new Error(`Header must have exactly 3 pipe-delimited parts: ${line}`);
  }

  const [chunkId, title, section] = parts;
  if (!chunkHeaderPattern.test(line.trim())) {
    throw new Error(`Invalid chunk header format: ${line}`);
  }
  if (!chunkId) throw new Error(`Missing chunk_id in header: ${line}`);
  if (!title) throw new Error(`Missing title in header: ${line}`);
  if (!section) throw new Error(`Missing section in header: ${line}`);

  return { chunkId, title, section };
}

function finalizeChunk(chunk, config) {
  if (!chunk) return null;

  const bodyLines = chunk.bodyItems.map(ensureSentence).filter(Boolean);
  if (bodyLines.length === 0) {
    throw new Error(`Chunk has no body items: ${chunk.chunk_id}`);
  }

  return {
    facility_id: config.facilityId,
    chunk_id: chunk.chunk_id,
    title: chunk.title,
    section: chunk.section,
    text: bodyLines.join('\n'),
    keywords: [],
    tags: [],
    intents: [],
    source_chunk_id: chunk.chunk_id,
    replaces: [],
    source_file: config.sourceFile,
    schema_version: SCHEMA_VERSION,
  };
}

function parseChunkspec(markdown, config) {
  const lines = String(markdown || '').split(/\r?\n/);
  const records = [];
  let currentChunk = null;
  let currentSubLabel = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (STOP_MARKERS.has(line)) {
      const finalized = finalizeChunk(currentChunk, config);
      if (finalized) records.push(finalized);
      break;
    }

    if (!line || line === SEPARATOR_LINE) {
      continue;
    }

    if (config.chunkHeaderPattern.test(line)) {
      const finalized = finalizeChunk(currentChunk, config);
      if (finalized) records.push(finalized);

      const header = parseHeader(line, config.chunkHeaderPattern);
      currentChunk = {
        chunk_id: header.chunkId,
        title: header.title,
        section: header.section,
        bodyItems: [],
      };
      currentSubLabel = '';
      continue;
    }

    if (!currentChunk) {
      continue;
    }

    if (line.startsWith('- ')) {
      const item = line.slice(2).trim();
      if (!item) continue;
      currentChunk.bodyItems.push(currentSubLabel ? `${currentSubLabel}: ${item}` : item);
      continue;
    }

    currentSubLabel = line;
  }

  const finalized = finalizeChunk(currentChunk, config);
  if (finalized && (records.length === 0 || records[records.length - 1].chunk_id !== finalized.chunk_id)) {
    records.push(finalized);
  }

  return records;
}

function writeDatasetFromChunkspec(options = {}) {
  const config = buildChunkspecDatasetConfig(options);
  if (!fs.existsSync(config.inputPath)) {
    throw new Error(`Input file not found: ${config.inputPath}`);
  }
  const markdown = fs.readFileSync(config.inputPath, 'utf8');
  const records = parseChunkspec(markdown, config);
  fs.mkdirSync(path.dirname(config.outputPath), { recursive: true });
  const jsonl = records.map((record) => JSON.stringify(record)).join('\n');
  fs.writeFileSync(config.outputPath, jsonl + (jsonl ? '\n' : ''), 'utf8');
  return {
    facilityId: config.facilityId,
    inputPath: config.inputPath,
    outputPath: config.outputPath,
    records: records.length,
  };
}

function runSelfTests() {
  if (ensureSentence('Wi-Fi利用可') !== 'Wi-Fi利用可。') {
    throw new Error('self-test failed: sentence terminator should be added');
  }
  if (ensureSentence('Wi-Fi利用可。') !== 'Wi-Fi利用可。') {
    throw new Error('self-test failed: existing punctuation should be preserved');
  }
  const testConfig = buildChunkspecDatasetConfig({
    facilityId: 'HKN999TEST',
    inputPath: '/tmp/HKN999TEST.chunkspec.md',
    outputPath: '/tmp/HKN999TEST.dataset.jsonl',
  });
  const sample = [
    'HKN999TEST-001 | テスト | stay_rules',
    '',
    '- 1行目',
    '料金',
    '- 2行目',
    '【旧チャンク】',
    '- 無視される',
  ].join('\n');
  const parsed = parseChunkspec(sample, testConfig);
  if (parsed.length !== 1) {
    throw new Error('self-test failed: sample should yield exactly one record');
  }
  if (parsed[0].text !== '1行目。\n料金: 2行目。') {
    throw new Error('self-test failed: sublabel lines should prefix bullet items');
  }
}

module.exports = {
  SCHEMA_VERSION,
  STOP_MARKERS,
  SEPARATOR_LINE,
  buildChunkspecDatasetConfig,
  ensureSentence,
  parseChunkspec,
  writeDatasetFromChunkspec,
  runSelfTests,
};
