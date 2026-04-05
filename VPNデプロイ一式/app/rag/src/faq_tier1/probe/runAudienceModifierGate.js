const { callOpenAIForJson } = require('../../answerer/openaiJsonClient.js');

function buildSystemPrompt() {
  return [
    'あなたは FAQ Tier1 前段の modifier normalization gate である。',
    '役割は、ユーザークエリ中の対象者・利用者属性・修飾対象を、main topic とは別に短い canonical modifier へ正規化すること。',
    'main topic は決めない。condition topic も決めない。modifier だけを見る。',
    '特に child/baby/infant/toddler/kid のような対象者修飾があれば、audience_modifiers に child を返してよい。',
    'ベビー/赤ちゃん/乳児/幼児/子供/子ども/キッズ/子供用/子ども用 は同じ family とみなし、canonical は child に寄せてよい。',
    '修飾対象の物や設備が明確なら subject_modifiers に短い日本語名詞句を返してよい。',
    '例: ベビーチェア -> ["ベビーチェア"], ベビー食器 -> ["ベビー食器"], 子供料金 -> ["子供料金"], 11名以上 -> ["11名以上"]',
    'modifier が無ければ空配列にする。',
    '出力は JSON のみ。',
    '必須キーは audience_modifiers, subject_modifiers, reasoning_brief。',
    'audience_modifiers は短い canonical English key の配列。今は child 以外は無理に出さない。',
    'subject_modifiers は短い日本語名詞句の配列。',
    'example input: 赤ちゃんのベビーチェアやベビー食器はありますか？',
    'example output: {"audience_modifiers":["child"],"subject_modifiers":["ベビーチェア","ベビー食器"],"reasoning_brief":"対象者修飾としてchildがあり、対象物としてベビーチェアとベビー食器が明示されている。"}',
    'example input: 幼児は無料ですか？',
    'example output: {"audience_modifiers":["child"],"subject_modifiers":["子供料金"],"reasoning_brief":"対象者修飾としてchildがあり、料金論点が付いている。"}',
    'example input: 11名以上だと追加料金はいくらですか？',
    'example output: {"audience_modifiers":[],"subject_modifiers":["11名以上"],"reasoning_brief":"人数閾値の修飾が明示されている。"}',
    'example input: サウナはありますか？',
    'example output: {"audience_modifiers":[],"subject_modifiers":[],"reasoning_brief":"対象者修飾はない。"}',
  ].join('\n');
}

function buildUserPrompt({ query = '', candidate_subjects = [] }) {
  return [
    `query: ${String(query || '').trim()}`,
    `candidate_subjects: ${JSON.stringify(Array.isArray(candidate_subjects) ? candidate_subjects : [])}`,
    'output_json_schema:',
    '{"audience_modifiers":["child"],"subject_modifiers":["ベビーチェア"],"reasoning_brief":"..."}',
  ].join('\n');
}

function normalizeResult(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const audienceModifiers = Array.isArray(obj.audience_modifiers)
    ? obj.audience_modifiers.map((v) => String(v || '').trim()).filter(Boolean)
    : [];
  const canonicalAudienceModifiers = [
    ...new Set(
      audienceModifiers
        .map((v) => (['child', 'baby', 'kid', 'infant', 'toddler'].includes(v) ? 'child' : v))
        .filter(Boolean)
    ),
  ];
  const subjectModifiers = Array.isArray(obj.subject_modifiers)
    ? [...new Set(obj.subject_modifiers.map((v) => String(v || '').trim()).filter(Boolean))]
    : [];
  return {
    audience_modifiers: canonicalAudienceModifiers,
    subject_modifiers: subjectModifiers,
    reasoning_brief: String(obj.reasoning_brief || '').trim(),
  };
}

function runHeuristic({ query = '' }) {
  const q = String(query || '').trim();
  const audienceModifiers = [];
  if (/(赤ちゃん|ベビー|乳児|幼児|子ども|子供|キッズ|子供用|子ども用)/.test(q)) {
    audienceModifiers.push('child');
  }
  const subjectCandidates = [];
  const patterns = [
    'ベビーチェア',
    'ベビー食器',
    '子供用食器',
    '子ども用食器',
    'ベビーゲート',
    '哺乳瓶の消毒セット',
    '補助便座',
    '踏み台',
    '子供料金',
    '子ども料金',
    '11名以上',
    '11人以上',
  ];
  for (const pattern of patterns) {
    if (q.includes(pattern)) subjectCandidates.push(pattern);
  }
  return {
    audience_modifiers: [...new Set(audienceModifiers)],
    subject_modifiers: [...new Set(subjectCandidates)],
    reasoning_brief:
      audienceModifiers.length > 0 || subjectCandidates.length > 0
        ? 'heuristic_detected_modifier'
        : 'no_modifier',
  };
}

async function runAudienceModifierGate({
  query = '',
  candidate_subjects = [],
  testMode = false,
  callOpenAIForJsonImpl = callOpenAIForJson,
} = {}) {
  const q = String(query || '').trim();
  if (!q) {
    return {
      audience_modifiers: [],
      subject_modifiers: [],
      reasoning_brief: 'empty_query',
      source: 'fallback',
    };
  }

  const heuristic = runHeuristic({ query: q });
  if (testMode || typeof callOpenAIForJsonImpl !== 'function') {
    return {
      ...heuristic,
      source:
        heuristic.audience_modifiers.length > 0 || heuristic.subject_modifiers.length > 0
          ? 'heuristic'
          : 'fallback',
    };
  }

  try {
    const raw = await callOpenAIForJsonImpl({
      systemPrompt: buildSystemPrompt(),
      userPrompt: buildUserPrompt({ query: q, candidate_subjects }),
      maxTokens: 140,
      temperature: 0,
    });
    return {
      ...normalizeResult(raw),
      source: 'llm',
    };
  } catch (_error) {
    return {
      ...heuristic,
      source:
        heuristic.audience_modifiers.length > 0 || heuristic.subject_modifiers.length > 0
          ? 'heuristic_fallback'
          : 'fallback',
    };
  }
}

module.exports = {
  runAudienceModifierGate,
};
