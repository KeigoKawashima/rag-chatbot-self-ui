import fs from 'node:fs';
import path from 'node:path';

const FACILITY_ID = 'HKN001GNSN';
const INPUT_PATH = path.resolve('rag/data/processed/chunkspec_editting.md');
const OUTPUT_PATH = path.resolve('rag/data/processed/HKN001GNSN.dataset.jsonl');
const SCHEMA_VERSION = 'v1';
const SOURCE_FILE = 'chunkspec_editting.md';
const CHUNK_HEADER_PATTERN = /^HKN001GNSN-\d{3}(?:-[A-Z])?\s+\|\s+.+\s+\|\s+[a-z_]+$/;
const STOP_MARKERS = new Set(['【旧チャンク】', '【未投入（残タスク）】']);
const SEPARATOR_LINE = '────────────────────────────────────';

function toTrimmedString(value) {
  if (typeof value !== 'string') return '';
  return value.trim();
}

function ensureSentence(text) {
  const trimmed = toTrimmedString(text);
  if (!trimmed) return '';
  return /[。！？]$/.test(trimmed) ? trimmed : `${trimmed}。`;
}

function parseHeader(line) {
  const parts = line.split('|').map((part) => part.trim());
  if (parts.length !== 3) {
    throw new Error(`Header must have exactly 3 pipe-delimited parts: ${line}`);
  }

  const [chunkId, title, section] = parts;
  if (!CHUNK_HEADER_PATTERN.test(line.trim())) {
    throw new Error(`Invalid chunk header format: ${line}`);
  }
  if (!chunkId) throw new Error(`Missing chunk_id in header: ${line}`);
  if (!title) throw new Error(`Missing title in header: ${line}`);
  if (!section) throw new Error(`Missing section in header: ${line}`);

  return { chunkId, title, section };
}

function finalizeChunk(chunk) {
  if (!chunk) return null;

  const bodyLines = chunk.bodyItems.map(ensureSentence).filter(Boolean);
  if (bodyLines.length === 0) {
    throw new Error(`Chunk has no body items: ${chunk.chunk_id}`);
  }

  return {
    facility_id: FACILITY_ID,
    chunk_id: chunk.chunk_id,
    title: chunk.title,
    section: chunk.section,
    text: bodyLines.join('\n'),
    keywords: [],
    tags: [],
    intents: [],
    source_chunk_id: chunk.chunk_id,
    replaces: [],
    source_file: SOURCE_FILE,
    schema_version: SCHEMA_VERSION,
  };
}

function parseChunkspec(markdown) {
  const lines = markdown.split(/\r?\n/);
  const records = [];
  let currentChunk = null;
  let currentSubLabel = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (STOP_MARKERS.has(line)) {
      const finalized = finalizeChunk(currentChunk);
      if (finalized) records.push(finalized);
      break;
    }

    if (!line || line === SEPARATOR_LINE) {
      continue;
    }

    if (CHUNK_HEADER_PATTERN.test(line)) {
      const finalized = finalizeChunk(currentChunk);
      if (finalized) records.push(finalized);

      const header = parseHeader(line);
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

  const finalized = finalizeChunk(currentChunk);
  if (finalized && (records.length === 0 || records[records.length - 1].chunk_id !== finalized.chunk_id)) {
    records.push(finalized);
  }

  return records;
}

function runSelfTests() {
  if (ensureSentence('Wi-Fi利用可') !== 'Wi-Fi利用可。') {
    throw new Error('self-test failed: sentence terminator should be added');
  }

  if (ensureSentence('Wi-Fi利用可。') !== 'Wi-Fi利用可。') {
    throw new Error('self-test failed: existing punctuation should be preserved');
  }

  const sample = [
    'HKN001GNSN-001 | テスト | stay_rules',
    '',
    '- 1行目',
    '料金',
    '- 2行目',
    '【旧チャンク】',
    '- 無視される',
  ].join('\n');
  const parsed = parseChunkspec(sample);
  if (parsed.length !== 1) {
    throw new Error('self-test failed: sample should yield exactly one record');
  }
  if (parsed[0].text !== '1行目。\n料金: 2行目。') {
    throw new Error('self-test failed: sublabel lines should prefix bullet items');
  }
}

function main() {
  runSelfTests();

  if (!fs.existsSync(INPUT_PATH)) {
    console.error(`Input file not found: ${INPUT_PATH}`);
    process.exit(1);
  }

  const markdown = fs.readFileSync(INPUT_PATH, 'utf8');
  let records;
  try {
    records = parseChunkspec(markdown);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  const jsonl = records.map((record) => JSON.stringify(record)).join('\n');
  fs.writeFileSync(OUTPUT_PATH, jsonl + (jsonl ? '\n' : ''), 'utf8');

  console.log(`Input file: ${INPUT_PATH}`);
  console.log(`Output records: ${records.length}`);
  console.log(`Wrote: ${OUTPUT_PATH}`);
}

main();
