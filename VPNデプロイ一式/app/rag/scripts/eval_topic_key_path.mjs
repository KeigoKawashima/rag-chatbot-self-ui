import fs from 'node:fs';
import path from 'node:path';

const TARGET_URL = process.env.RAG_CHAT_URL || 'https://rag.dreseo.com/chat';
const FACILITY_SLUG = process.env.FACILITY_SLUG || 'noel-hakone-gensen';
const OUT_PATH =
  process.env.OUT_PATH ||
  path.resolve('rag/docs/faq_tier1', `topic_key_eval_${new Date().toISOString().slice(0, 10)}.md`);

const CASES = [
  { id: 'bbq_basic', mode: 'single', query: 'BBQはできますか？', expectedTopic: 'bbq', category: 'in_vocab' },
  {
    id: 'bbq_followup_free',
    mode: 'multi',
    expectedTopic: 'bbq',
    category: 'in_vocab_followup',
    turns: ['BBQはできますか？', '無料？'],
  },
  {
    id: 'bbq_followup_rain',
    mode: 'multi',
    expectedTopic: 'bbq',
    category: 'in_vocab_followup',
    turns: ['BBQはできますか？', '雨の日は？'],
  },
  { id: 'wifi_basic', mode: 'single', query: 'Wi-Fiは使えますか？', expectedTopic: 'wifi', category: 'in_vocab' },
  {
    id: 'wifi_followup_free',
    mode: 'multi',
    expectedTopic: 'wifi',
    category: 'in_vocab_followup',
    turns: ['Wi-Fiは使えますか？', '無料？'],
  },
  { id: 'taxi_basic', mode: 'single', query: 'タクシーは呼べますか？', expectedTopic: 'taxi', category: 'in_vocab' },
  { id: 'cancel_basic', mode: 'single', query: 'キャンセルポリシーを教えてください。', expectedTopic: 'cancel', category: 'in_vocab' },
  { id: 'projector_basic', mode: 'single', query: 'プロジェクターはありますか？', expectedTopic: 'projector', category: 'in_vocab' },
  { id: 'kitchen_basic', mode: 'single', query: 'キッチンの備品を教えてください。', expectedTopic: 'kitchen', category: 'in_vocab' },
  { id: 'bath_basic', mode: 'single', query: 'お風呂は何個ありますか？', expectedTopic: 'bath', category: 'in_vocab' },
  { id: 'pet_basic', mode: 'single', query: 'ペットは何匹まで同伴できますか？', expectedTopic: 'pet', category: 'in_vocab' },
  { id: 'checkin_basic', mode: 'single', query: 'アーリーチェックインはできますか？', expectedTopic: 'checkin', category: 'in_vocab' },
  { id: 'checkout_basic', mode: 'single', query: 'レイトチェックアウトはできますか？', expectedTopic: 'checkout', category: 'in_vocab' },
  { id: 'local_info_basic', mode: 'single', query: 'コンビニは近い？', expectedTopic: 'local_info', category: 'in_vocab' },
  { id: 'winter_basic', mode: 'single', query: '雪の日でも行けますか？', expectedTopic: 'winter_access', category: 'in_vocab' },
  { id: 'smoke_basic', mode: 'single', query: '喫煙できますか？', expectedTopic: 'smoke', category: 'in_vocab' },
  { id: 'noise_basic', mode: 'single', query: '夜に騒いでも大丈夫？', expectedTopic: 'noise', category: 'in_vocab' },
  { id: 'sauna_basic', mode: 'single', query: 'サウナはありますか？', expectedTopic: 'sauna', category: 'in_vocab' },

  // Known current blind spots in topic_keys.json
  { id: 'parking_blindspot', mode: 'single', query: '駐車場は何台？', expectedTopic: '', category: 'blind_spot' },
  { id: 'walking_access_blindspot', mode: 'single', query: '最寄り駅から徒歩圏内ですか？', expectedTopic: '', category: 'blind_spot' },
];

function deriveSettledTopic(debugRetrieval) {
  const debug = debugRetrieval && typeof debugRetrieval === 'object' ? debugRetrieval : {};
  const followup = debug.followup_rewrite && typeof debug.followup_rewrite === 'object' ? debug.followup_rewrite : null;
  const rewriteScope = debug.rewrite_scope && typeof debug.rewrite_scope === 'object' ? debug.rewrite_scope : null;
  const heuristic = Array.isArray(debug.heuristic_topic_keys) ? debug.heuristic_topic_keys.filter(Boolean) : [];
  const subjectAnchor =
    debug.pre_rewrite_machine && typeof debug.pre_rewrite_machine === 'object'
      ? String(debug.pre_rewrite_machine.subject_anchor || '').trim()
      : '';

  const settledTopic =
    String(followup && followup.topic ? followup.topic : '').trim() ||
    String(rewriteScope && rewriteScope.topic ? rewriteScope.topic : '').trim() ||
    (heuristic.length === 1 ? heuristic[0] : '');

  let source = 'none';
  if (followup && followup.topic) source = 'followup_rewrite.topic';
  else if (rewriteScope && rewriteScope.topic) source = 'rewrite_scope.topic';
  else if (heuristic.length === 1) source = 'heuristic_topic_keys[0]';

  return {
    settledTopic,
    source,
    heuristicTopicKeys: heuristic,
    subjectAnchor,
  };
}

async function postQuery(query, sessionId = '') {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(TARGET_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        query,
        facilitySlug: FACILITY_SLUG,
        options: sessionId ? { conversation_meta: { session_id: sessionId } } : {},
      }),
    });
    const json = await res.json();
    return json;
  } finally {
    clearTimeout(timeout);
  }
}

function judge(caseDef, settled) {
  if (caseDef.category === 'blind_spot') {
    return settled.settledTopic ? 'unexpected_hit' : 'expected_no_key';
  }
  return settled.settledTopic === caseDef.expectedTopic ? 'match' : 'mismatch';
}

async function runCase(caseDef) {
  const sessionId = `topic-eval-${caseDef.id}-${Date.now()}`;
  const responses = [];

  try {
    if (caseDef.mode === 'single') {
      responses.push(await postQuery(caseDef.query));
    } else {
      for (const q of caseDef.turns) {
        // eslint-disable-next-line no-await-in-loop
        responses.push(await postQuery(q, sessionId));
      }
    }
  } catch (error) {
    responses.push({ error: String(error && error.message ? error.message : error) });
  }

  const last = responses[responses.length - 1] || {};
  const debug = last.debug_retrieval || {};
  const settled = deriveSettledTopic(debug);
  return {
    ...caseDef,
    responses,
    finalQuery: caseDef.mode === 'single' ? caseDef.query : caseDef.turns[caseDef.turns.length - 1],
    normalizedQuery: String(debug.normalized_query || '').trim(),
    decisionType: String(last.decision_type || (last.error ? 'error' : '')),
    usedChunkIds: Array.isArray(last.used_chunks)
      ? last.used_chunks.map((c) => String(c && c.chunk_id ? c.chunk_id : '').trim()).filter(Boolean)
      : [],
    error: String(last.error || '').trim(),
    settled,
    result: judge(caseDef, settled),
  };
}

function buildMarkdown(results) {
  const inVocab = results.filter((r) => r.category !== 'blind_spot');
  const blind = results.filter((r) => r.category === 'blind_spot');
  const matchCount = inVocab.filter((r) => r.result === 'match').length;
  const mismatchCount = inVocab.filter((r) => r.result === 'mismatch').length;
  const blindExpected = blind.filter((r) => r.result === 'expected_no_key').length;
  const blindUnexpected = blind.filter((r) => r.result === 'unexpected_hit').length;

  const lines = [];
  lines.push('# Topic Key Eval');
  lines.push('');
  lines.push(`- target: \`${TARGET_URL}\``);
  lines.push(`- facility: \`${FACILITY_SLUG}\``);
  lines.push(`- in-vocab cases: **${inVocab.length}**`);
  lines.push(`- in-vocab match: **${matchCount}**`);
  lines.push(`- in-vocab mismatch: **${mismatchCount}**`);
  lines.push(`- blind spot cases: **${blind.length}**`);
  lines.push(`- blind spot expected_no_key: **${blindExpected}**`);
  lines.push(`- blind spot unexpected_hit: **${blindUnexpected}**`);
  lines.push('');
  lines.push('## Results');
  lines.push('');
  lines.push('| id | category | final query | expected | settled | source | heuristic | subject_anchor | decision | chunks | result |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of results) {
    lines.push(
      `| ${r.id} | ${r.category} | ${r.finalQuery.replace(/\|/g, '\\|')} | ${r.expectedTopic || '(none)'} | ${r.settled.settledTopic || '(none)'} | ${r.settled.source} | ${(r.settled.heuristicTopicKeys || []).join(', ') || '(none)'} | ${r.settled.subjectAnchor || '(none)'} | ${r.decisionType || '(none)'} | ${(r.usedChunkIds || []).join(', ') || '(none)'} | ${r.result} |`
    );
  }
  lines.push('');
  lines.push('## Mismatches');
  lines.push('');
  const mismatches = results.filter((r) => r.result === 'mismatch' || r.result === 'unexpected_hit');
  if (mismatches.length === 0) {
    lines.push('- none');
  } else {
    for (const r of mismatches) {
      lines.push(`- \`${r.id}\`: expected=\`${r.expectedTopic || '(none)'}\`, settled=\`${r.settled.settledTopic || '(none)'}\`, normalized=\`${r.normalizedQuery || ''}\`${r.error ? `, error=\`${r.error}\`` : ''}`);
    }
  }
  lines.push('');
  lines.push('## Notes');
  lines.push('');
  lines.push('- settled topic precedence: `followup_rewrite.topic > rewrite_scope.topic > heuristic_topic_keys[0]`');
  lines.push('- blind spot means current `topic_keys.json` does not define a stable key for that class; no-key is not counted as mismatch there.');
  return `${lines.join('\n')}\n`;
}

const results = [];
for (const caseDef of CASES) {
  // eslint-disable-next-line no-await-in-loop
  const result = await runCase(caseDef);
  results.push(result);
}

fs.writeFileSync(OUT_PATH, buildMarkdown(results), 'utf8');
console.log(JSON.stringify({ out_path: OUT_PATH, total: results.length }, null, 2));
