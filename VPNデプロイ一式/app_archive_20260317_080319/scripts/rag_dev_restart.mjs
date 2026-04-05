import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const RUNTIME_DIR = path.resolve(ROOT, 'scripts/_runtime');
const LOG_DIR = path.resolve(ROOT, 'scripts/_logs');
const RAG_PORT = Number(process.env.RAG_PORT || 8787);
const UI_PORT = Number(process.env.UI_PORT || 8000);
const HOST = process.env.HOST || '127.0.0.1';

async function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const proc = spawn(cmd, args, {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...opts,
    });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    proc.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    proc.on('close', (code) => resolve({ code, stdout, stderr }));
    proc.on('error', (error) =>
      resolve({
        code: 1,
        stdout: '',
        stderr: error && error.message ? error.message : String(error),
      })
    );
  });
}

async function getListeningPids(port) {
  const result = await run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']);
  if (result.code !== 0) return [];
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

async function killPort(port) {
  const pids = await getListeningPids(port);
  for (const pid of pids) {
    await run('kill', [pid]);
  }
  return pids;
}

async function writePidFile(name, pid) {
  await fs.mkdir(RUNTIME_DIR, { recursive: true });
  const filePath = path.join(RUNTIME_DIR, `${name}.pid`);
  await fs.writeFile(filePath, `${pid}\n`, 'utf8');
  return filePath;
}

function spawnDetached(command, args, options = {}) {
  const proc = spawn(command, args, {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore'],
    ...options,
  });
  proc.unref();
  return proc;
}

async function waitForHealth(url, timeoutMs = 15000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return true;
      }
    } catch (_) {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}

async function main() {
  await fs.mkdir(LOG_DIR, { recursive: true });

  const killedRag = await killPort(RAG_PORT);
  const killedUi = await killPort(UI_PORT);

  const ragLogPath = path.resolve(LOG_DIR, 'rag_dev_server.log');
  const uiLogPath = path.resolve(LOG_DIR, 'ui_dev_server.log');
  const ragStdout = await fs.open(ragLogPath, 'a');
  const ragStderr = await fs.open(ragLogPath, 'a');
  const uiStdout = await fs.open(uiLogPath, 'a');
  const uiStderr = await fs.open(uiLogPath, 'a');

  const ragProc = spawnDetached('node', ['rag/server/app.js'], {
    env: {
      ...process.env,
      PORT: String(RAG_PORT),
      HOST,
    },
    stdio: ['ignore', ragStdout.fd, ragStderr.fd],
  });

  const uiProc = spawnDetached('python3', ['-m', 'http.server', String(UI_PORT), '--bind', HOST], {
    cwd: path.resolve(ROOT, 'hotel-chatbot/frontend'),
    stdio: ['ignore', uiStdout.fd, uiStderr.fd],
  });

  await ragStdout.close();
  await ragStderr.close();
  await uiStdout.close();
  await uiStderr.close();

  const ragHealthy = await waitForHealth(`http://${HOST}:${RAG_PORT}/healthz`);
  const uiHealthy = await waitForHealth(`http://${HOST}:${UI_PORT}`);

  const ragPidFile = await writePidFile('rag', ragProc.pid);
  const uiPidFile = await writePidFile('ui', uiProc.pid);

  console.log(
    JSON.stringify(
      {
        ok: ragHealthy && uiHealthy,
        rag: {
          url: `http://${HOST}:${RAG_PORT}`,
          pid: ragProc.pid,
          pid_file: ragPidFile,
          log: ragLogPath,
          killed_previous_pids: killedRag,
          healthy: ragHealthy,
        },
        ui: {
          url: `http://${HOST}:${UI_PORT}`,
          pid: uiProc.pid,
          pid_file: uiPidFile,
          log: uiLogPath,
          killed_previous_pids: killedUi,
          healthy: uiHealthy,
        },
      },
      null,
      2
    )
  );

  if (!ragHealthy || !uiHealthy) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
