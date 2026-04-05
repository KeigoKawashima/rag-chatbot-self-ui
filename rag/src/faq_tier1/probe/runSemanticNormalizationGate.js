const { callOpenAIForJson } = require('../../answerer/openaiJsonClient.js');

function buildSystemPrompt() {
  return [
    'あなたはFAQ/RAG接続前の semantic normalization gate である。',
    '目的は、ユーザークエリを canonical topic keyword に置換しても、施設運用上の事実レイヤーと適用ルールが変わらないかを判定すること。',
    'semantic_normalization_safe=true にする条件は、読み替え後も施設側が参照すべきルール、判断基準、必要条件、回答の骨子が実質的に同じであること。',
    '単なる言い換え類似ではなく、operational equivalence を判定すること。',
    '意味が痩せる、条件が消える、別の問いになる、適用ルールが変わる、許可/免責/条件分岐の意味が失われる場合は semantic_normalization_safe=false とする。',
    '個人的事情が含まれていても、その事情を施設運用上の canonical topic へ安全に読み替えられるなら true にしてよい。',
    'ユーザー事情の表現が消えても、施設側で適用するルール束が同じなら true にしてよい。',
    '出力は JSON のみ。',
    '必須キーは semantic_normalization_safe, normalized_topic_candidate, reasoning_brief である。',
    'normalized_topic_candidate は候補がなければ空文字にする。',
    'example input: サプライズで事前入室して飾り付けしたいのですが可能でしょうか？',
    'example output: {"semantic_normalization_safe":true,"normalized_topic_candidate":"checkin_early","reasoning_brief":"施設運用上は先行入室希望としてアーリーチェックイン条件と同じルール束で処理され、判断基準と回答骨子が変わらない。"}',
    'example input: 雨の日に気をつけることはありますか？',
    'example output: {"semantic_normalization_safe":false,"normalized_topic_candidate":"","reasoning_brief":"対象トピックが未確定で、単に雨天条件だけを canonical topic に置換すると適用ルールが定まらない。"}',
  ].join('\n');
}

function buildUserPrompt({ query, candidateSubjects = [], canonicalCandidates = [] }) {
  return [
    `query: ${String(query || '').trim()}`,
    `candidate_subjects: ${JSON.stringify(Array.isArray(candidateSubjects) ? candidateSubjects : [])}`,
    `canonical_topic_candidates: ${JSON.stringify(Array.isArray(canonicalCandidates) ? canonicalCandidates : [])}`,
    'output_json_schema:',
    '{"semantic_normalization_safe":true,"normalized_topic_candidate":"checkin_early","reasoning_brief":"..."}',
  ].join('\n');
}

function normalizeGateResult(json) {
  return {
    semantic_normalization_safe: Boolean(json && json.semantic_normalization_safe === true),
    normalized_topic_candidate: String(json && json.normalized_topic_candidate ? json.normalized_topic_candidate : '').trim(),
    reasoning_brief: String(json && json.reasoning_brief ? json.reasoning_brief : '').trim(),
  };
}

async function runSemanticNormalizationGate({
  query = '',
  candidate_subjects = [],
  canonical_topic_candidates = [],
  testMode = false,
  callOpenAIForJsonImpl = callOpenAIForJson,
} = {}) {
  const q = String(query || '').trim();
  if (!q) {
    return {
      semantic_normalization_safe: false,
      normalized_topic_candidate: '',
      reasoning_brief: 'empty_query',
      source: 'fallback',
    };
  }

  if (testMode || typeof callOpenAIForJsonImpl !== 'function') {
    return {
      semantic_normalization_safe: false,
      normalized_topic_candidate: '',
      reasoning_brief: 'llm_unavailable',
      source: 'fallback',
    };
  }

  try {
    const llmJson = await callOpenAIForJsonImpl({
      systemPrompt: buildSystemPrompt(),
      userPrompt: buildUserPrompt({
        query: q,
        candidateSubjects: candidate_subjects,
        canonicalCandidates: canonical_topic_candidates,
      }),
      maxTokens: 160,
      temperature: 0,
    });
    return {
      ...normalizeGateResult(llmJson),
      source: 'llm',
    };
  } catch (_error) {
    return {
      semantic_normalization_safe: false,
      normalized_topic_candidate: '',
      reasoning_brief: 'llm_error',
      source: 'fallback',
    };
  }
}

module.exports = {
  runSemanticNormalizationGate,
};
