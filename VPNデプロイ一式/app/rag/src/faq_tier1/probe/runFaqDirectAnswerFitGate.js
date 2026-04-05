const { callOpenAIForJson } = require('../../answerer/openaiJsonClient.js');

function buildSystemPrompt() {
  return [
    'あなたは FAQ selector 後段の direct answer fit gate である。',
    '目的は、選ばれた FAQ がユーザーの実際の質問をその文面のまま直接閉じられるかを判定すること。',
    'topic が近いだけでは足りない。質問の焦点が別なら false にすること。',
    '特に、時間・料金・条件・付属設備・荷物預かり・ペット用品・ベビー用品・清掃要否など、別の論点を base FAQ で雑に閉じてはいけない。',
    '質問の主眼が FAQ の merged_question_scope と answer に十分含まれていれば true にしてよい。',
    'derived FAQ であっても、質問の主眼がその文面に含まれないなら false。',
    '出力は JSON のみ。',
    '必須キーは direct_faq_fit, reasoning_brief である。',
    'direct_faq_fit=false のときは、可能な限り fit_gap_type と missing_focus_noun_phrases も返すこと。',
    'fit_gap_type は "missing_subpart" | "missing_condition" | "scope_mismatch" | "unknown" のいずれかにすること。',
    'missing_focus_noun_phrases は、FAQ文面では閉じていない論点を、日本語の短い名詞句配列で返すこと。',
    '例: ["音響設備"] ["ベビーチェア"] ["夜間でのサウナ利用"]',
    'example input: query=BBQの利用可能時間は何時までですか？ faq_id=bbq merged_scope=[BBQはできますか？]',
    'example output: {"direct_faq_fit":false,"fit_gap_type":"missing_condition","missing_focus_noun_phrases":["利用時間"],"reasoning_brief":"BBQの可否ではなく利用時間を聞いており、bbq FAQ の文面だけでは閉じられない。"}',
    'example input: query=プロジェクターはありますか？ faq_id=projector merged_scope=[プロジェクターはありますか？]',
    'example output: {"direct_faq_fit":true,"reasoning_brief":"質問の主眼がFAQの対象と一致しており、文面で直接答えられる。"}',
  ].join('\n');
}

function buildUserPrompt({
  query = '',
  faq_id = '',
  merged_question_scope = [],
  answer = '',
  match_layer = '',
  condition_topic = '',
  audience_modifiers = [],
  subject_modifiers = [],
}) {
  return [
    `query: ${String(query || '').trim()}`,
    `faq_id: ${String(faq_id || '').trim()}`,
    `match_layer: ${String(match_layer || '').trim()}`,
    `condition_topic: ${String(condition_topic || '').trim()}`,
    `audience_modifiers: ${JSON.stringify(Array.isArray(audience_modifiers) ? audience_modifiers : [])}`,
    `subject_modifiers: ${JSON.stringify(Array.isArray(subject_modifiers) ? subject_modifiers : [])}`,
    `merged_question_scope: ${JSON.stringify(Array.isArray(merged_question_scope) ? merged_question_scope : [])}`,
    `faq_answer: ${String(answer || '').trim()}`,
    'output_json_schema:',
    '{"direct_faq_fit":true,"fit_gap_type":"unknown","missing_focus_noun_phrases":[],"reasoning_brief":"..."}',
  ].join('\n');
}

function normalizeResult(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const fitGapTypeRaw = String(obj.fit_gap_type || '').trim();
  const fitGapType = ['missing_subpart', 'missing_condition', 'scope_mismatch', 'unknown'].includes(fitGapTypeRaw)
    ? fitGapTypeRaw
    : 'unknown';
  const missingFocusNounPhrases = Array.isArray(obj.missing_focus_noun_phrases)
    ? obj.missing_focus_noun_phrases.map((v) => String(v || '').trim()).filter(Boolean)
    : [];
  return {
    direct_faq_fit: Boolean(obj.direct_faq_fit === true),
    fit_gap_type: fitGapType,
    missing_focus_noun_phrases: missingFocusNounPhrases,
    reasoning_brief: String(obj.reasoning_brief || '').trim(),
  };
}

function normalizeChildAudiencePrefix(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const normalized = raw
    .replace(/(赤ちゃん用|赤ちゃん|ベビー用|ベビー|子ども用|子供用|子ども|子供|幼児用|幼児|乳児用|乳児|キッズ用|キッズ)/g, '')
    .replace(/^[のをはがにと]+/g, '')
    .replace(/[のをはがにと]+$/g, '')
    .trim();
  return normalized.length >= 2 ? normalized : raw;
}

function applyModifierCoverageOverride({
  normalized,
  query = '',
  merged_question_scope = [],
  answer = '',
  subject_modifiers = [],
}) {
  const base = normalized && typeof normalized === 'object' ? normalized : normalizeResult({});
  if (base.direct_faq_fit !== true) return base;
  const modifiers = Array.isArray(subject_modifiers)
    ? subject_modifiers.map((v) => String(v || '').trim()).filter(Boolean)
    : [];
  if (modifiers.length < 2) return base;
  const queryText = String(query || '').trim();
  const faqText = [
    ...(Array.isArray(merged_question_scope) ? merged_question_scope : []),
    String(answer || '').trim(),
  ]
    .filter(Boolean)
    .join('\n');
  const normalizedFaqText = normalizeChildAudiencePrefix(faqText);
  const uncovered = modifiers.filter((modifier) => {
    if (!queryText.includes(modifier)) return false;
    if (faqText.includes(modifier)) return false;
    const normalizedModifier = normalizeChildAudiencePrefix(modifier);
    return !normalizedFaqText.includes(normalizedModifier);
  });
  if (uncovered.length === 0) return base;
  return {
    direct_faq_fit: false,
    fit_gap_type: 'missing_subpart',
    missing_focus_noun_phrases: uncovered,
    reasoning_brief: `modifier_coverage_gap:${uncovered.join('・')}`,
  };
}

function buildFallbackResult({
  directFaqFit = false,
  fitGapType = 'unknown',
  missingFocusNounPhrases = [],
  reasoningBrief = '',
  source = 'fallback',
} = {}) {
  return {
    direct_faq_fit: Boolean(directFaqFit === true),
    fit_gap_type: ['missing_subpart', 'missing_condition', 'scope_mismatch', 'unknown'].includes(String(fitGapType || '').trim())
      ? String(fitGapType || '').trim()
      : 'unknown',
    missing_focus_noun_phrases: Array.isArray(missingFocusNounPhrases)
      ? missingFocusNounPhrases.map((v) => String(v || '').trim()).filter(Boolean)
      : [],
    reasoning_brief: String(reasoningBrief || '').trim(),
    source: String(source || 'fallback').trim() || 'fallback',
  };
}

async function runFaqDirectAnswerFitGate({
  query = '',
  faq_id = '',
  merged_question_scope = [],
  answer = '',
  match_layer = '',
  condition_topic = '',
  audience_modifiers = [],
  subject_modifiers = [],
  testMode = false,
  callOpenAIForJsonImpl = callOpenAIForJson,
} = {}) {
  if (!String(query || '').trim() || !String(faq_id || '').trim()) {
    return buildFallbackResult({
      directFaqFit: false,
      fitGapType: 'unknown',
      reasoningBrief: 'missing_query_or_faq',
      source: 'fallback',
    });
  }
  if (testMode || typeof callOpenAIForJsonImpl !== 'function') {
    return buildFallbackResult({
      directFaqFit: false,
      fitGapType: 'unknown',
      reasoningBrief: 'llm_unavailable',
      source: 'fallback',
    });
  }
  try {
    const raw = await callOpenAIForJsonImpl({
      systemPrompt: buildSystemPrompt(),
      userPrompt: buildUserPrompt({
        query,
        faq_id,
        merged_question_scope,
        answer,
        match_layer,
        condition_topic,
        audience_modifiers,
        subject_modifiers,
      }),
      maxTokens: 180,
      temperature: 0,
    });
    return {
      ...applyModifierCoverageOverride({
        normalized: normalizeResult(raw),
        query,
        merged_question_scope,
        answer,
        subject_modifiers,
      }),
      source: 'llm',
    };
  } catch (_error) {
    return buildFallbackResult({
      directFaqFit: false,
      fitGapType: 'unknown',
      reasoningBrief: 'llm_error',
      source: 'fallback',
    });
  }
}

module.exports = {
  runFaqDirectAnswerFitGate,
};
