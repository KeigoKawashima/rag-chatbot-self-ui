import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { answerQuery } = require('../src/answerer/answerer.js');
const { scoreOne } = require('../src/eval/scorer.js');

const DEFAULT_IN = path.resolve('rag/eval/queries.jsonl');

function parseArgs(argv) {
  const args = argv.slice(2);
  const inIdx = args.indexOf('--in');
  const outIdx = args.indexOf('--out');
  const failUnderIdx = args.indexOf('--fail-under');

  return {
    inputPath: inIdx >= 0 ? path.resolve(args[inIdx + 1]) : DEFAULT_IN,
    outputPath: outIdx >= 0 ? path.resolve(args[outIdx + 1]) : '',
    failUnder: failUnderIdx >= 0 ? Number(args[failUnderIdx + 1]) : null,
  };
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Input file not found: ${filePath}`);
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        throw new Error(`Invalid JSONL at line ${idx + 1}: ${error.message}`);
      }
    });
}

function summarize(results) {
  const count = results.length;
  if (count === 0) {
    return {
      count: 0,
      avg_score: 0,
      min_score: 0,
      citation_hit_rate: 0,
    };
  }

  const totalScore = results.reduce((acc, r) => acc + (r.score || 0), 0);
  const minScore = results.reduce((acc, r) => Math.min(acc, r.score || 0), Infinity);
  const hitCount = results.filter((r) => (r.breakdown?.citation_hit || 0) === 60).length;

  return {
    count,
    avg_score: Number((totalScore / count).toFixed(2)),
    min_score: Number(minScore.toFixed(2)),
    citation_hit_rate: Number(((hitCount / count) * 100).toFixed(2)),
  };
}

async function runOne(queryCase) {
  let answerResult;
  let runtimeError = null;

  try {
    answerResult = await answerQuery(queryCase.query, { topK: 5 });
  } catch (error) {
    runtimeError = error;
    answerResult = {
      answer: '',
      citations: [],
      used_chunks: [],
    };
  }

  const scored = scoreOne({ queryCase, answerResult });
  if (runtimeError) {
    scored.errors.push(`runtime_error: ${runtimeError.message}`);
  }

  return {
    id: queryCase.id,
    query: queryCase.query,
    score: scored.score,
    breakdown: scored.breakdown,
    citations: answerResult.citations || [],
    used_chunks: answerResult.used_chunks || [],
    errors: scored.errors,
  };
}

async function main() {
  const opts = parseArgs(process.argv);
  const cases = readJsonl(opts.inputPath);

  const results = [];
  for (const queryCase of cases) {
    const row = await runOne(queryCase);
    results.push(row);
    console.log(JSON.stringify(row));
  }

  const summary = summarize(results);
  console.log(JSON.stringify({ summary }, null, 2));

  if (opts.outputPath) {
    fs.mkdirSync(path.dirname(opts.outputPath), { recursive: true });
    fs.writeFileSync(
      opts.outputPath,
      JSON.stringify({ results, summary }, null, 2),
      'utf8',
    );
  }

  if (opts.failUnder !== null) {
    if (summary.avg_score < opts.failUnder || summary.min_score < opts.failUnder) {
      process.exit(1);
    }
  }
}

main().catch((error) => {
  console.error(`[eval] failed: ${error.message}`);
  process.exit(1);
});
