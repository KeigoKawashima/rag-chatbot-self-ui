import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(__dirname, '../../../../');
const aiClientPath = path.resolve(frontendRoot, 'ai/aiClient.js');
const manifestPath = path.resolve(frontendRoot, 'manifest.json');
const expectedAnswererPath = path.resolve(repoRoot, 'rag/src/answerer/answerer.js');
const expectedIndexPath = path.resolve(repoRoot, 'rag/index/HKN001GNSN.index.json');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch (_) {
      // retry
    }
    await sleep(250);
  }
  return false;
}

function extractDefaultRagBase(src) {
  const m = src.match(/const\s+DEFAULT_RAG_BASE\s*=\s*['"]([^'"]+)['"]/);
  return m ? m[1] : '';
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const aiClientSrc = fs.readFileSync(aiClientPath, 'utf8');
  const defaultRagBase = extractDefaultRagBase(aiClientSrc);

  assert(defaultRagBase, 'DEFAULT_RAG_BASE not found in aiClient.js');
  assert(manifest.expected_rag_base === defaultRagBase, 'manifest.expected_rag_base mismatch with DEFAULT_RAG_BASE');

  const rag = spawn('node', ['rag/server/app.js'], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'] });
  const ui = spawn('python3', ['-m', 'http.server', '8000'], { cwd: frontendRoot, stdio: ['ignore', 'pipe', 'pipe'] });

  let ragLog = '';
  let uiLog = '';
  rag.stdout.on('data', (d) => { ragLog += String(d); });
  rag.stderr.on('data', (d) => { ragLog += String(d); });
  ui.stdout.on('data', (d) => { uiLog += String(d); });
  ui.stderr.on('data', (d) => { uiLog += String(d); });

  try {
    assert(await waitFor(`${defaultRagBase}/healthz`), 'rag /healthz not ready');
    assert(await waitFor('http://127.0.0.1:8000/manifest.json'), 'ui manifest not ready');

    const manifestRes = await fetch('http://127.0.0.1:8000/manifest.json');
    const servedManifest = await manifestRes.json();
    assert(servedManifest.expected_rag_base === defaultRagBase, 'served manifest expected_rag_base mismatch');

    const healthRes = await fetch(`${defaultRagBase}/healthz`);
    const health = await healthRes.json();

    assert(health && typeof health === 'object', 'healthz payload missing');
    assert(health.runtime && health.runtime.answerer_js === expectedAnswererPath, 'healthz runtime.answerer_js mismatch');
    assert(health.indexPath === expectedIndexPath, 'healthz indexPath mismatch');
    assert(health.embedder && health.embedder.model, 'healthz embedder.model missing');

    const expect = health.expect && typeof health.expect === 'object' ? health.expect : {};
    if (expect.cwd) assert(expect.cwd === health.runtime.cwd, 'healthz expect.cwd mismatch');
    if (expect.app_js) assert(expect.app_js === health.runtime.app_js, 'healthz expect.app_js mismatch');
    if (expect.answerer_js) assert(expect.answerer_js === health.runtime.answerer_js, 'healthz expect.answerer_js mismatch');
    if (expect.indexPath) assert(expect.indexPath === health.indexPath, 'healthz expect.indexPath mismatch');
    if (expect.embedder_model) assert(expect.embedder_model === health.embedder.model, 'healthz expect.embedder_model mismatch');

    console.log(JSON.stringify({
      test: 'regression_eventC_ui_integrity',
      manifest_expected_rag_base: servedManifest.expected_rag_base,
      default_rag_base: defaultRagBase,
      healthz_indexPath: health.indexPath,
      healthz_answerer_js: health.runtime.answerer_js,
      healthz_embedder_model: health.embedder.model,
      result: 'PASS'
    }, null, 2));
  } finally {
    rag.kill('SIGTERM');
    ui.kill('SIGTERM');
    await sleep(250);
    if (rag.exitCode === null) rag.kill('SIGKILL');
    if (ui.exitCode === null) ui.kill('SIGKILL');
    if (ragLog.trim()) {
      console.log('[rag-log-head]');
      console.log(ragLog.split('\n').slice(0, 4).join('\n'));
    }
    if (uiLog.trim()) {
      console.log('[ui-log-head]');
      console.log(uiLog.split('\n').slice(0, 4).join('\n'));
    }
  }
}

main().catch((err) => {
  console.error(`[regression_eventC_ui_integrity] FAIL: ${err.message}`);
  process.exit(1);
});
