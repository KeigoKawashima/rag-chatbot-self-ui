import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), override: true });
const { answerQuery } = require('../src/answerer/answerer.js');

const EXPECTED_INDEX = path.resolve(__dirname, '../index/HKN001GNSN.index.json');
const FIXED_ESCALATION_PREFIX = 'お手数をおかけしますが、こちらの窓口より直接お問い合わせください。';

function assert(cond, msg) {
  if (!cond) {
    throw new Error(msg);
  }
}

function count(arr) {
  return Array.isArray(arr) ? arr.length : 0;
}

async function runCase(name, query, options, verify) {
  const result = await answerQuery(query, options);
  verify(result);
  console.log(
    JSON.stringify({
      case: name,
      query,
      decision_type: result.decision_type,
      citations_count: count(result.citations),
      used_chunks_count: count(result.used_chunks),
      debug_indexPath:
        result && result.debug_retrieval ? result.debug_retrieval.indexPath || null : null,
    })
  );
}

async function main() {
  assert(fs.existsSync(EXPECTED_INDEX), `expected index missing: ${EXPECTED_INDEX}`);

  await runCase(
    'A1-indexPath-omitted-checkin',
    'チェックインは何時？',
    { topK: 5, vecThreshold: 0.2, debug: true },
    (r) => {
      assert(r.decision_type === 'answer', 'checkin must be answer');
      assert(count(r.citations) >= 1, 'checkin citations required');
      assert(count(r.used_chunks) >= 1, 'checkin used_chunks required');
      assert(r.debug_retrieval && typeof r.debug_retrieval === 'object', 'debug_retrieval required');
      assert(r.debug_retrieval.indexPath === EXPECTED_INDEX, 'debug indexPath must match resolved index');
    }
  );

  await runCase(
    'A3-pet-vecThreshold-0.2',
    'ペットも連れて行ける？',
    { topK: 5, vecThreshold: 0.2, debug: true },
    (r) => {
      assert(r.decision_type === 'answer', 'pet(0.2) must be answer');
      assert(count(r.citations) >= 1, 'pet(0.2) citations required');
      assert(count(r.used_chunks) >= 1, 'pet(0.2) used_chunks required');
      assert((r.citations || []).includes('HKN001GNSN-014'), 'pet(0.2) must cite HKN001GNSN-014');
    }
  );

  await runCase(
    'A3-pet-vecThreshold-0.0',
    'ペットも連れて行ける？',
    { topK: 5, vecThreshold: 0.0, debug: true },
    (r) => {
      assert(r.decision_type === 'answer', 'pet(0.0) must be answer');
      assert(count(r.citations) >= 1, 'pet(0.0) citations required');
      assert(count(r.used_chunks) >= 1, 'pet(0.0) used_chunks required');
      assert((r.citations || []).includes('HKN001GNSN-014'), 'pet(0.0) must cite HKN001GNSN-014');
    }
  );

  await runCase(
    'B5-id-card-clarification-evidence',
    '身分証は必要？',
    { topK: 5, vecThreshold: 0.2, debug: true },
    (r) => {
      if (r.decision_type === 'clarification') {
        assert(count(r.citations) >= 1, 'id-card clarification must have citations');
        assert(count(r.used_chunks) >= 1, 'id-card clarification must have used_chunks');
      } else {
        assert(r.decision_type === 'answer', 'id-card allowed: answer or clarification');
        assert(count(r.citations) >= 1, 'id-card answer must have citations');
        assert(count(r.used_chunks) >= 1, 'id-card answer must have used_chunks');
      }
    }
  );

  await runCase(
    'B6-escalation-word',
    '問い合わせして',
    { topK: 5, vecThreshold: 0.2, debug: true },
    (r) => {
      if (r.decision_type === 'escalation') {
        assert(String(r.answer || '').startsWith(FIXED_ESCALATION_PREFIX), 'escalation must use fixed escalation message');
      } else {
        assert(r.decision_type === 'answer', 'escalation-word case must be answer or escalation');
        assert(count(r.citations) >= 1, 'answer path must keep citations');
        assert(count(r.used_chunks) >= 1, 'answer path must keep used_chunks');
      }
    }
  );

  console.log('[regression_event2] PASS');
}

main().catch((error) => {
  console.error(`[regression_event2] FAIL: ${error.message}`);
  process.exit(1);
});
