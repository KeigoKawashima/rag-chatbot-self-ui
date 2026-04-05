import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../../');
const expectedIndexPath = path.resolve(repoRoot, 'rag/index/HKN001GNSN.index.json');
const expectedAnswererPath = path.resolve(repoRoot, 'rag/src/answerer/answerer.js');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function buildUiPayload(query, search = '') {
  const params = new URLSearchParams(search);
  const options = { topK: 5 };
  if (params.get('debug') === '1') options.debug = true;
  return { query, options };
}

async function waitForHealth(url, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch (_) {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function main() {
  const server = spawn('node', ['rag/server/app.js'], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logBuf = '';
  server.stdout.on('data', (d) => { logBuf += String(d); });
  server.stderr.on('data', (d) => { logBuf += String(d); });

  try {
    const healthy = await waitForHealth('http://127.0.0.1:8787/health');
    assert(healthy, 'rag server health timeout');

    const payload = buildUiPayload('ペットも連れて行ける？', '?debug=1');
    assert(payload.options.debug === true, 'payload.options.debug must be true when ?debug=1');

    const res = await fetch('http://127.0.0.1:8787/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert(res.ok, `chat response must be ok, got ${res.status}`);

    const json = await res.json();
    assert(json && typeof json === 'object', 'chat JSON must exist');
    assert(json.debug_retrieval && typeof json.debug_retrieval === 'object', 'debug_retrieval required');
    assert(json.debug_retrieval.indexPath === expectedIndexPath, 'debug_retrieval.indexPath mismatch');
    assert(
      json.debug_retrieval.runtime && json.debug_retrieval.runtime.answerer_js === expectedAnswererPath,
      'debug_retrieval.runtime.answerer_js mismatch'
    );
    assert(json.decision_type === 'answer', 'decision_type must be answer');
    assert(Array.isArray(json.citations) && json.citations.length >= 1, 'citations required');
    assert(Array.isArray(json.used_chunks) && json.used_chunks.length >= 1, 'used_chunks required');

    console.log(JSON.stringify({
      test: 'regression_event3_ui_payload',
      payload,
      decision_type: json.decision_type,
      citations: json.citations,
      used_chunks_count: json.used_chunks.length,
      debug_indexPath: json.debug_retrieval.indexPath,
      debug_answerer_js: json.debug_retrieval.runtime.answerer_js,
      result: 'PASS',
    }, null, 2));
  } finally {
    server.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    if (server.exitCode === null) server.kill('SIGKILL');
    if (logBuf.trim()) {
      console.log('[server-log-head]');
      console.log(logBuf.split('\n').slice(0, 4).join('\n'));
    }
  }
}

main().catch((err) => {
  console.error(`[regression_event3_ui_payload] FAIL: ${err.message}`);
  process.exit(1);
});
