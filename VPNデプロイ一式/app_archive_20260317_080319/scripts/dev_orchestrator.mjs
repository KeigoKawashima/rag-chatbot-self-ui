import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const RAG_PORT = 8787;
const UI_PORT = 8080;
const RAG_HEALTHZ = `http://127.0.0.1:${RAG_PORT}/healthz`;
const UI_URL = `http://127.0.0.1:${UI_PORT}`;

let shuttingDown = false;
let ragProc = null;
let uiProc = null;

function log(msg) {
  process.stdout.write(`${msg}\n`);
}

function err(msg) {
  process.stderr.write(`${msg}\n`);
}

function runCapture(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    let out = '';
    let er = '';
    p.stdout.on('data', (d) => { out += String(d); });
    p.stderr.on('data', (d) => { er += String(d); });
    p.on('close', (code) => resolve({ code, stdout: out, stderr: er }));
    p.on('error', (e) => resolve({ code: 1, stdout: '', stderr: String(e && e.message ? e.message : e) }));
  });
}

async function listPortListeners(port) {
  const r = await runCapture('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN']);
  const txt = `${r.stdout || ''}${r.stderr || ''}`.trim();
  if (!txt) return [];
  const lines = txt.split(/\r?\n/).filter(Boolean);
  if (lines.length <= 1) return [];
  return lines;
}

async function assertPortFree(port) {
  const lines = await listPortListeners(port);
  if (lines.length > 0) {
    err(`[ERROR] Port ${port} is already in use:`);
    for (const line of lines) err(line);
    process.exit(1);
  }
}

function pipeWithPrefix(proc, prefix) {
  const onData = (chunk) => {
    const s = String(chunk);
    const parts = s.split(/\r?\n/);
    for (const line of parts) {
      if (line.length === 0) continue;
      log(`${prefix} ${line}`);
    }
  };
  proc.stdout.on('data', onData);
  proc.stderr.on('data', onData);
}

function spawnManaged(name, cmd, args, options = {}) {
  const proc = spawn(cmd, args, {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
  pipeWithPrefix(proc, `[${name}]`);
  proc.on('exit', (code, signal) => {
    if (shuttingDown) return;
    err(`[${name}] exited unexpectedly (code=${code}, signal=${signal})`);
    shutdown(1);
  });
  proc.on('error', (e) => {
    if (shuttingDown) return;
    err(`[${name}] failed to start: ${e && e.message ? e.message : String(e)}`);
    shutdown(1);
  });
  return proc;
}

async function waitForHealthz(url, timeoutMs = 20000) {
  const start = Date.now();
  let lastErr = '';
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      const txt = await res.text();
      if (!res.ok) {
        lastErr = `status=${res.status}`;
      } else {
        const json = JSON.parse(txt);
        if (json && json.ok === true) return json;
        lastErr = 'ok!=true';
      }
    } catch (e) {
      lastErr = e && e.message ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`healthz timeout: ${lastErr}`);
}

async function maybeRunRegression(name, relPath) {
  const full = path.resolve(ROOT, relPath);
  if (!fs.existsSync(full)) {
    log(`[SKIP] ${name}: ${relPath} not found`);
    return;
  }
  log(`[RUN] ${name}: node ${relPath}`);
  const p = spawn('node', [relPath], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  pipeWithPrefix(p, `[${name}]`);
  const code = await new Promise((resolve) => p.on('close', resolve));
  if (code === 0) {
    log(`[PASS] ${name}`);
  } else {
    throw new Error(`${name} failed with code=${code}`);
  }
}

function killGroup(proc, sig = 'SIGTERM') {
  if (!proc || proc.killed) return;
  try {
    process.kill(-proc.pid, sig);
  } catch (_) {
    try { proc.kill(sig); } catch (_) {}
  }
}

async function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  killGroup(uiProc, 'SIGTERM');
  killGroup(ragProc, 'SIGTERM');

  await new Promise((r) => setTimeout(r, 700));

  killGroup(uiProc, 'SIGKILL');
  killGroup(ragProc, 'SIGKILL');

  process.exit(exitCode);
}

async function main() {
  process.on('SIGINT', () => {
    log('[INFO] Caught SIGINT, shutting down...');
    shutdown(0);
  });
  process.on('SIGTERM', () => {
    log('[INFO] Caught SIGTERM, shutting down...');
    shutdown(0);
  });

  await assertPortFree(RAG_PORT);
  await assertPortFree(UI_PORT);

  log('[INFO] Starting RAG server...');
  ragProc = spawnManaged('RAG', 'node', ['rag/server/app.js']);

  log('[INFO] Starting UI server...');
  uiProc = spawnManaged('UI', 'npx', ['http-server', 'hotel-chatbot/frontend', '-p', String(UI_PORT), '-a', '127.0.0.1']);

  const healthz = await waitForHealthz(RAG_HEALTHZ, 25000);

  log('[INFO] Ready');
  log(`[INFO] UI: ${UI_URL}`);
  log(`[INFO] RAG healthz: ${RAG_HEALTHZ}`);
  log('[INFO] healthz summary:');
  log(JSON.stringify({
    runtime: healthz.runtime,
    indexPath: healthz.indexPath,
    embedder: { model: healthz.embedder && healthz.embedder.model ? healthz.embedder.model : null },
    started_at: healthz.started_at,
  }, null, 2));

  await maybeRunRegression('REG-E2', 'rag/scripts/regression_event2.mjs');
  await maybeRunRegression('REG-EC', 'hotel-chatbot/frontend/scripts/regression_eventC_ui_integrity.mjs');

  log('[INFO] Dev orchestrator is running. Press Ctrl-C to stop.');
}

main().catch((e) => {
  err(`[FATAL] ${e && e.message ? e.message : String(e)}`);
  shutdown(1);
});
