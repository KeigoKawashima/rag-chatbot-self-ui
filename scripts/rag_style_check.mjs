import fs from 'node:fs/promises';
import path from 'node:path';

function parseArgs(argv) {
  const args = argv.slice(2);
  const fileIdx = args.indexOf('--in');
  const debug = args.includes('--debug');

  const inlineQueries = args
    .filter((arg, index) => {
      if (arg === '--in' || arg === '--debug') return false;
      if (fileIdx >= 0 && (index === fileIdx || index === fileIdx + 1)) return false;
      return true;
    })
    .map((value) => value.trim())
    .filter(Boolean);

  return {
    inputPath: fileIdx >= 0 ? args[fileIdx + 1] : '',
    inlineQueries,
    debug,
  };
}

async function loadQueries(inputPath, inlineQueries) {
  if (inlineQueries.length > 0) return inlineQueries;
  if (!inputPath) {
    return [
      '冬季は普通のタイヤでも問題ないですか？',
      '2階の温泉横サウナは使えますか？',
      'Wi-FiのSSIDとパスワードを教えてください。',
      '朝食はありますか？',
      'タクシーの予約はお願いできますか？',
    ];
  }

  const raw = await fs.readFile(path.resolve(inputPath), 'utf8');
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.every((line) => line.startsWith('{'))) {
    return lines
      .map((line) => {
        try {
          const row = JSON.parse(line);
          if (typeof row.query !== 'string') return null;
          return {
            query: row.query.trim(),
            session_id: typeof row.session_id === 'string' ? row.session_id.trim() : '',
            label: typeof row.label === 'string' ? row.label.trim() : '',
          };
        } catch {
          return null;
        }
      })
      .filter((row) => row && row.query);
  }

  return lines.map((query) => ({ query }));
}

async function main() {
  const { inputPath, inlineQueries, debug } = parseArgs(process.argv);
  const endpoint = process.env.RAG_ENDPOINT || 'http://127.0.0.1:8787/chat';
  const queries = await loadQueries(inputPath, inlineQueries);
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const dateDir = now.toISOString().slice(0, 10);
  const outPath =
    process.env.OUT_PATH || path.resolve('scripts/_logs', dateDir, `rag_style_check_${stamp}.jsonl`);

  const lines = [];

  for (const entry of queries) {
    const query = typeof entry === 'string' ? entry : String(entry.query || '');
    const sessionId = entry && typeof entry === 'object' ? String(entry.session_id || '') : '';
    const label = entry && typeof entry === 'object' ? String(entry.label || '') : '';
    const startedAt = new Date().toISOString();
    const payload = {
      query,
      options: {
        debug,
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
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { parse_error: true, raw: text };
    }

    lines.push(
      JSON.stringify({
        timestamp: startedAt,
        label,
        query,
        session_id: sessionId,
        status: response.status,
        response: json,
      })
    );
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${lines.join('\n')}\n`, 'utf8');
  console.log(outPath);
}

main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
