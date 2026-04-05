import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_FIXTURE_DIR = path.resolve(SCRIPT_DIR, '_fixtures');
const DEFAULT_LOG_ROOT = path.resolve(SCRIPT_DIR, '_logs');
const DEFAULT_BATCH_SCRIPT = path.resolve(SCRIPT_DIR, 'run_faq_population_batch_from_tsv.mjs');

const datasets = [
  {
    name: 'manual260318',
    tsvPath: process.env.FAQ_POPULATION_200_TSV_PATH
      || path.resolve(DEFAULT_FIXTURE_DIR, 'manual260318.tsv'),
  },
  {
    name: 'population300',
    tsvPath: process.env.FAQ_POPULATION_300_TSV_PATH
      || path.resolve(DEFAULT_FIXTURE_DIR, 'rag_population_300_v1.tsv'),
  },
];

const logRoot = path.resolve(process.env.FAQ_POPULATION_LOG_ROOT || DEFAULT_LOG_ROOT);
const batchScriptPath = path.resolve(process.env.FAQ_POPULATION_BATCH_SCRIPT || DEFAULT_BATCH_SCRIPT);
const outDir = path.resolve(logRoot, new Date().toISOString().slice(0, 10));
fs.mkdirSync(outDir, { recursive: true });
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const combinedTsvPath = path.join(outDir, `faq_population_suite_${runId}.tsv`);
const manifestPath = path.join(outDir, `faq_population_suite_${runId}.json`);

function parseBatchResult(stdout) {
  const text = String(stdout || '').trim();
  return JSON.parse(text);
}

const manifest = {
  generated_at: new Date().toISOString(),
  datasets: [],
  combined_tsv_path: combinedTsvPath,
};

const combinedRows = [['query', 'answer', 'answered_by', 'elapsed_ms', 'dataset'].join('\t')];

for (const dataset of datasets) {
  const env = {
    ...process.env,
    FAQ_POPULATION_TSV_PATH: dataset.tsvPath,
  };
  const result = spawnSync(
    process.execPath,
    [batchScriptPath],
    {
      env,
      encoding: 'utf8',
      maxBuffer: 1024 * 1024 * 10,
    }
  );
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout || '');
    process.exit(result.status || 1);
  }
  const paths = parseBatchResult(result.stdout);
  const summaryText = fs.readFileSync(paths.tsv, 'utf8');
  const lines = summaryText.split(/\r?\n/).filter(Boolean);
  for (const line of lines.slice(1)) {
    combinedRows.push(`${line}\t${dataset.name}`);
  }
  manifest.datasets.push({
    name: dataset.name,
    input_tsv_path: dataset.tsvPath,
    batch_json_path: paths.json,
    batch_tsv_path: paths.tsv,
  });
}

fs.writeFileSync(combinedTsvPath, `${combinedRows.join('\n')}\n`, 'utf8');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

console.log(JSON.stringify({
  manifest: manifestPath,
  combined_tsv: combinedTsvPath,
}, null, 2));
