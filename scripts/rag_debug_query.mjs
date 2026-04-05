import fs from 'node:fs/promises';
import path from 'node:path';

function parseArgs(argv) {
  const args = argv.slice(2);
  const sessionIdx = args.indexOf('--session');
  const query = args
    .filter((arg, index) => {
      if (arg === '--save' || arg === '--no-debug' || arg === '--timing-only' || arg === '--session') return false;
      if (sessionIdx >= 0 && index === sessionIdx + 1) return false;
      return !arg.startsWith('--');
    })
    .join(' ')
    .trim();
  const save = args.includes('--save');
  const noDebug = args.includes('--no-debug');
  const timingOnly = args.includes('--timing-only');
  return {
    query,
    save,
    debug: !noDebug,
    timingOnly,
    sessionId: sessionIdx >= 0 ? String(args[sessionIdx + 1] || '').trim() : '',
  };
}

async function main() {
  const { query, save, debug, timingOnly, sessionId } = parseArgs(process.argv);
  if (!query) {
    console.error('Usage: node scripts/rag_debug_query.mjs "<query>" [--save] [--no-debug] [--timing-only] [--session <id>]');
    process.exit(1);
  }

  const endpoint = process.env.RAG_ENDPOINT || 'http://127.0.0.1:8787/chat';
  const payload = {
    query,
    options: {
      debug: timingOnly ? false : debug,
      profile_mode: timingOnly ? 'timing_only' : 'none',
    },
  };
  if (sessionId) {
    payload.options.conversation_meta = { session_id: sessionId };
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { parse_error: true, raw: text };
  }

  if (save) {
    const now = new Date();
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    const dateDir = now.toISOString().slice(0, 10);
    const outPath = path.resolve('scripts/_logs', dateDir, `rag_debug_query_${stamp}.json`);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(
      outPath,
      `${JSON.stringify({ endpoint, payload, status: response.status, response: json }, null, 2)}\n`,
      'utf8'
    );
    console.error(outPath);
  }

  console.log(JSON.stringify(json, null, 2));
}

main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
