import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { retrieve } = require('../src/retriever/retriever.js');

function parseArgs(argv) {
  const args = argv.slice(2);
  const topKIdx = args.indexOf('--top-k');
  const prefetchIdx = args.indexOf('--prefetch');
  const thresholdIdx = args.indexOf('--threshold');
  const indexIdx = args.indexOf('--index');

  const topK = topKIdx >= 0 ? Number(args[topKIdx + 1]) : 5;
  const prefetchN = prefetchIdx >= 0 ? Number(args[prefetchIdx + 1]) : 20;
  const vecThreshold = thresholdIdx >= 0 ? Number(args[thresholdIdx + 1]) : undefined;
  const indexPath = indexIdx >= 0 ? args[indexIdx + 1] : undefined;

  const consumed = new Set();
  [topKIdx, prefetchIdx, thresholdIdx, indexIdx].forEach((i) => {
    if (i >= 0) {
      consumed.add(i);
      consumed.add(i + 1);
    }
  });

  const queryParts = args.filter((_, i) => !consumed.has(i));
  return {
    query: queryParts.join(' ').trim(),
    topK,
    prefetchN,
    vecThreshold,
    indexPath,
  };
}

async function main() {
  const { query, topK, prefetchN, vecThreshold, indexPath } = parseArgs(process.argv);

  if (!query) {
    console.error('Usage: node rag/scripts/query.mjs <query> [--top-k 5] [--prefetch 20] [--threshold 0.2] [--index <path>]');
    process.exit(1);
  }

  const results = await retrieve(query, {
    topK,
    prefetchN,
    vecThreshold,
    indexPath,
  });

  if (results.length === 0) {
    console.log('[]');
    console.log('[query] no hit above vec threshold');
    return;
  }

  const output = results.map((r) => ({
    chunk_id: r.chunk_id,
    source_chunk_id: r.source_chunk_id,
    title: r.title,
    section: r.section,
    vecScore: r.vecScore,
    ruleScore: r.ruleScore,
    finalScore: r.finalScore,
    text_preview: r.text_preview,
    reasons: r.reasons,
  }));

  console.log(JSON.stringify(output, null, 2));
}

main().catch((error) => {
  console.error(`[query] failed: ${error.message}`);
  process.exit(1);
});
