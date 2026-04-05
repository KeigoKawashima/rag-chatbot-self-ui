import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), override: true });
const { answerQuery } = require('../src/answerer/answerer.js');

const CASES = [
  'チェックインは何時？',
  'ペットも連れて行ける？',
  '身分証は必要？',
  'タバコは吸える？',
  '駐車場はありますか？',
];

async function main() {
  for (const query of CASES) {
    const result = await answerQuery(query, {
      topK: 5,
      vecThreshold: 0.2,
      indexPath: 'rag/index/HKN001GNSN.index.json',
    });
    const citations = Array.isArray(result.citations) ? result.citations.length : 0;
    const used = Array.isArray(result.used_chunks) ? result.used_chunks.length : 0;
    console.log(JSON.stringify({
      query,
      decision_type: result.decision_type,
      decision_reasons: result.decision_reasons,
      citations_count: citations,
      used_chunks_count: used,
    }));
  }
}

main().catch((error) => {
  console.error(`[decision_cases] failed: ${error.message}`);
  process.exit(1);
});
