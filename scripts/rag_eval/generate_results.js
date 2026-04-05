#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const TARGET = path.join(ROOT, 'scripts/rag_eval/rag_eval_results.json');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : 0;
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

function requestJson({ port, method, pathname, body }) {
  return new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: pathname,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': String(payload.length),
            }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : {};
          } catch (error) {
            return reject(new Error(`Invalid JSON from ${pathname}: ${raw}`));
          }
          resolve({ status: res.statusCode || 0, json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function waitForHealth(port, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await requestJson({ port, method: 'GET', pathname: '/health' });
      if (res.status === 200 && res.json && res.json.ok === true) return;
    } catch (_) {}
    await sleep(150);
  }
  throw new Error('health check timeout');
}

function normalizeReasons(value) {
  return Array.isArray(value) ? value.map((x) => String(x)).filter(Boolean) : [];
}

function normalizeHits(value) {
  return Array.isArray(value) ? value : [];
}

async function main() {
  if (!fs.existsSync(TARGET)) {
    console.error(`missing input template: ${TARGET}`);
    process.exit(2);
  }

  const template = JSON.parse(fs.readFileSync(TARGET, 'utf8'));
  const port = await findFreePort();
  const server = spawn(process.execPath, [path.join(ROOT, 'rag/server/app.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      RAG_TEST_MODE: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverErr = '';
  server.stderr.on('data', (d) => {
    serverErr += d.toString('utf8');
  });

  try {
    await waitForHealth(port);

    const generated = {};
    for (const [topKKey, rows] of Object.entries(template)) {
      if (!Array.isArray(rows)) {
        generated[topKKey] = rows;
        continue;
      }

      const topK = Number(topKKey);
      generated[topKKey] = [];
      for (const row of rows) {
        const query = String(row && row.query ? row.query : '').trim();
        if (!query) {
          generated[topKKey].push(row);
          continue;
        }
        const res = await requestJson({
          port,
          method: 'POST',
          pathname: '/chat',
          body: { query, options: { topK, vecThreshold: -1 } },
        });

        if (res.status !== 200) {
          throw new Error(`chat failed status=${res.status} query="${query}" body=${JSON.stringify(res.json)}`);
        }

        const response = res.json || {};
        const reasons = normalizeReasons(response.decision_reasons);
        const responseDebug =
          response.debug_retrieval && typeof response.debug_retrieval === 'object'
            ? response.debug_retrieval
            : null;
        const baseDebug =
          row && row.debug_retrieval && typeof row.debug_retrieval === 'object'
            ? row.debug_retrieval
            : {};

        const debugRetrieval = {
          ...baseDebug,
          ...(responseDebug || {}),
          topK,
          hits: normalizeHits((responseDebug && responseDebug.hits) || []),
        };

        generated[topKKey].push({
          id: row.id,
          query,
          category: row.category || '',
          decision_type: String(response.decision_type || 'unknown'),
          answer_head: String(response.answer || '').slice(0, 80),
          citations: Array.isArray(response.citations) ? response.citations : [],
          citations_count: Array.isArray(response.citations) ? response.citations.length : 0,
          used_chunks_count: Array.isArray(response.used_chunks) ? response.used_chunks.length : 0,
          debug_retrieval: debugRetrieval,
          decision_reasons: reasons,
        });
      }
    }

    fs.writeFileSync(TARGET, `${JSON.stringify(generated, null, 2)}\n`, 'utf8');
    console.log(`generated: ${TARGET}`);
  } finally {
    server.kill('SIGTERM');
    await sleep(120);
    if (!server.killed) server.kill('SIGKILL');
    if (serverErr.trim()) {
      process.stderr.write(serverErr);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
