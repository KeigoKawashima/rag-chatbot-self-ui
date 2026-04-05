import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { answerQuery } = require('../src/answerer/answerer.js');

function parseArgs(argv) {
  const args = argv.slice(2);
  const topKIdx = args.indexOf('--top-k');
  const prefetchIdx = args.indexOf('--prefetch');
  const prefetchRuleIdx = args.indexOf('--prefetch-rule');
  const thresholdIdx = args.indexOf('--threshold');
  const indexIdx = args.indexOf('--index');
  const maxTokensIdx = args.indexOf('--max-tokens');

  const consumed = new Set();
  [topKIdx, prefetchIdx, prefetchRuleIdx, thresholdIdx, indexIdx, maxTokensIdx].forEach((i) => {
    if (i >= 0) {
      consumed.add(i);
      consumed.add(i + 1);
    }
  });

  const query = args.filter((_, i) => !consumed.has(i)).join(' ').trim();

  return {
    query,
    topK: topKIdx >= 0 ? Number(args[topKIdx + 1]) : 5,
    prefetchN: prefetchIdx >= 0 ? Number(args[prefetchIdx + 1]) : undefined,
    prefetchNRule: prefetchRuleIdx >= 0 ? Number(args[prefetchRuleIdx + 1]) : undefined,
    vecThreshold: thresholdIdx >= 0 ? Number(args[thresholdIdx + 1]) : undefined,
    indexPath: indexIdx >= 0 ? args[indexIdx + 1] : undefined,
    maxTokens: maxTokensIdx >= 0 ? Number(args[maxTokensIdx + 1]) : 800,
  };
}

async function main() {
  const opts = parseArgs(process.argv);
  if (!opts.query) {
    console.error('Usage: node rag/scripts/answer.mjs "<query>" [--index <path>] [--top-k 5] [--prefetch 20] [--prefetch-rule 20] [--threshold 0.0] [--max-tokens 800]');
    process.exit(1);
  }

  const result = await answerQuery(opts.query, opts);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(`[answer] failed: ${error.message}`);
  process.exit(1);
});
