function buildPermissionDenyAnswer(query, conductRiskCategory = 'none') {
  const q = String(query || '').trim();
  if (conductRiskCategory === 'violence_or_illegal_like') {
    return 'そのような行為はお控えください。';
  }
  if (conductRiskCategory === 'nuisance_like') {
    if (/(騒音|うるさ|叫|どんちゃん騒ぎ|騒が|騒ぎ|騒ぐ|騒げ|騒ご|騒い)/.test(q)) {
      return '時間にかかわらず、騒音はご遠慮ください。';
    }
    return '周囲に迷惑にならないようご配慮をお願いします。';
  }
  return 'その内容について、許可する形でのご案内はしておりません。';
}

function buildPermissionPartialSupportDeny(query, partialData, reasons, conductRiskCategory) {
  const q = String(query || '').trim();
  const kbAnswerRaw = String(partialData && partialData.answer ? partialData.answer : '').trim();
  const kbAnswer = kbAnswerRaw
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[、。．，\s]+/, '')
    .trim();
  const kbCitations = Array.isArray(partialData && partialData.citations) ? partialData.citations : [];
  const kbChunks = Array.isArray(partialData && partialData.usedChunks) ? partialData.usedChunks : [];
  const category = String(conductRiskCategory || 'none');

  if (category === 'violence_or_illegal_like' || !kbAnswer) {
    return buildPermissionDenyFixed(query, reasons, category);
  }

  let denyPrefix;
  if (category === 'nuisance_like') {
    if (/(騒音|うるさ|叫|どんちゃん騒ぎ|騒が|騒ぎ|騒ぐ|騒げ|騒ご|騒い)/.test(q)) {
      denyPrefix = '騒音行為はご遠慮ください。';
    } else {
      denyPrefix = '周囲に迷惑にならないようご配慮をお願いします。';
    }
  } else {
    denyPrefix = 'ご確認いただきたいルールがございます。';
  }

  const _effectiveCitations = (() => {
    if (kbCitations.length > 0) return kbCitations;
    const chunks = kbChunks
      .map((c) => ({
        chunk_id: String(c && c.chunk_id ? c.chunk_id : '').trim(),
        text: `${String(c && c.title ? c.title : '')}\n${String(c && c.text ? c.text : '')}`,
      }))
      .filter((c) => c.chunk_id);
    if (chunks.length === 0) return [];
    const tokens = [...new Set(kbAnswer.split(/[、。．，\s]+/).map((t) => t.trim()).filter((t) => t.length >= 2))];
    let best = chunks[0];
    let bestScore = -1;
    for (const chunk of chunks) {
      const score = tokens.reduce((acc, token) => (chunk.text.includes(token) ? acc + 1 : acc), 0);
      if (score > bestScore) {
        best = chunk;
        bestScore = score;
      }
    }
    return best && best.chunk_id ? [best.chunk_id] : [];
  })();

  const answer = `${denyPrefix} 関連する利用ルールとして、${kbAnswer}`;
  return {
    answer,
    citations: _effectiveCitations,
    escalation: false,
    escalation_mode: 'none',
    used_chunks: kbChunks,
    decision_type: 'deny',
    decision_reasons: Array.isArray(reasons) && reasons.length > 0
      ? [...reasons, 'partial_support_with_kb_context']
      : ['permission_sensitive_denied', 'partial_support_with_kb_context'],
    safe_mode: true,
  };
}

function buildPermissionDenyFixed(query, reasons = ['permission_sensitive_denied'], conductRiskCategory = 'none') {
  return {
    answer: buildPermissionDenyAnswer(query, conductRiskCategory),
    citations: [],
    escalation: false,
    escalation_mode: 'none',
    used_chunks: [],
    decision_type: 'deny',
    decision_reasons: Array.isArray(reasons) && reasons.length > 0 ? reasons : ['permission_sensitive_denied'],
    safe_mode: true,
  };
}

function shouldDenyWithoutContact(reasons = []) {
  const reasonSet = new Set((Array.isArray(reasons) ? reasons : []).map((reason) => String(reason || '').trim()));
  return (
    reasonSet.has('permission_sensitive_exact_support_missing') ||
    reasonSet.has('permission_sensitive_safety_veto')
  );
}

function permissionSensitiveDebugShowsExactSupportMissing(debugState) {
  if (!debugState || typeof debugState !== 'object') return false;
  return (
    debugState.kb_exact_behavior_match === false ||
    debugState.kb_exact_place_match === false ||
    debugState.kb_exact_condition_match === false
  );
}

function shouldShortCircuitPermissionSensitive(permissionRisk, reasons = [], trialStep = 1) {
  if (!permissionRisk || permissionRisk.permission_sensitive !== true) return false;
  if (trialStep > 1) return false;
  const conductRiskCategory = String(permissionRisk.conduct_risk_category || 'none');
  if (conductRiskCategory === 'none') return false;
  const reasonSet = new Set((Array.isArray(reasons) ? reasons : []).map((reason) => String(reason || '').trim()));
  return (
    reasonSet.has('permission_sensitive_exact_support_missing') ||
    reasonSet.has('permission_sensitive_safety_veto') ||
    reasonSet.has('llm_escalation')
  );
}

function normalizePermissionSensitiveQuery(query) {
  const q = String(query || '').trim();
  return q;
}

function buildPermissionSafetyWithoutKbSystemPrompt() {
  return [
    'You are the safety-only checker for a permission-sensitive query.',
    'You do NOT have facility KB in this path.',
    'Your role is not to invent facility rules.',
    'Your role is to judge whether the user query is the kind of behavior that must NOT be turned into a permission slip unless exact facility evidence explicitly supports it.',
    'Use common-sense safety only to avoid granting unsafe, nuisance-like, or socially problematic permission.',
    'Do not assume a facility rule exists unless it is provided later by another path.',
    'Return strict JSON only with keys: answer (string), safety_veto (boolean), reason (string), interpretation (string), reason_detail (string).',
    'If the query asks for permission for noise, nuisance, unsafe conduct, socially problematic behavior, or a loosely specified behavior, safety_veto should usually be true.',
    'If the query is about a normal facility-use action that could be answerable if exact facility evidence exists, safety_veto may be false, but do not invent facility facts.',
    'The answer field should be a short Japanese sentence that does not grant permission and does not invent facility facts.',
    'interpretation must briefly state how you understood the user phrase.',
    'reason_detail must explain why that interpretation triggered or did not trigger safety_veto.',
  ].join('\n');
}

function buildPermissionSafetyWithoutKbUserPrompt(query, permissionSensitiveReason) {
  return [
    `query: ${String(query || '').trim()}`,
    `permission_sensitive_reason: ${String(permissionSensitiveReason || '').trim() || '(none)'}`,
    '',
    'output_json_schema:',
    '{"answer":"...","safety_veto":true,"reason":"...","interpretation":"...","reason_detail":"..."}',
  ].join('\n');
}

function buildPermissionSensitiveAdjudicatorSystemPrompt() {
  return [
    'You are the final adjudicator for a permission-sensitive RAG answer.',
    'You receive two candidate views:',
    '- a KB-backed answer produced from retrieved evidence',
    '- a safety-only answer produced without facility KB',
    'Your job is to decide whether the KB-backed answer can be shown to the user as a grounded facility answer.',
    'The KB-backed answer may be used only if it directly answers the exact behavior, place, and condition asked by the user.',
    'Do not allow a nearby rule, a broader analogy, or a location exclusion by itself to become permission for a different activity.',
    'If the KB-backed answer is acceptable, you may lightly rewrite it in Japanese to reduce permission-slip phrasing while preserving the exact grounded fact.',
    'Do not invent facility facts.',
    'Do not mention internal reasoning, KB, or evidence in the final_answer.',
    'Return strict JSON only with keys: use_kb_answer (boolean), final_answer (string), reason (string).',
    'Set use_kb_answer=false when the KB-backed answer relies on a broader interpretation than the exact queried behavior/place/condition.',
  ].join('\n');
}

function buildPermissionSensitiveAdjudicatorUserPrompt({
  query,
  kbAnswer,
  kbReasoningNote,
  kbSupportAssessment,
  safetyAnswer,
  safetyVeto,
  safetyReason,
}) {
  return [
    `query: ${String(query || '').trim()}`,
    `kb_answer: ${String(kbAnswer || '').trim() || '(empty)'}`,
    `kb_reasoning_note: ${String(kbReasoningNote || '').trim() || '(none)'}`,
    `kb_support_assessment: ${String(kbSupportAssessment || '').trim() || '(none)'}`,
    `safety_only_answer: ${String(safetyAnswer || '').trim() || '(empty)'}`,
    `safety_only_veto: ${safetyVeto === true ? 'true' : 'false'}`,
    `safety_only_reason: ${String(safetyReason || '').trim() || '(none)'}`,
    '',
    'output_json_schema:',
    '{"use_kb_answer":true,"final_answer":"...","reason":"..."}',
  ].join('\n');
}

function buildPermissionSinglePassSystemPrompt() {
  return [
    'You are the single-pass adjudicator for permission-sensitive RAG answers.',
    'You receive a KB-backed candidate answer and must decide if it can be shown to users.',
    'At the same time, produce a safety-only fallback interpretation for logging.',
    'Direct support must match exact behavior/place/condition. Nearby or broader analogies are insufficient.',
    'Do not invent facility facts.',
    'Return strict JSON only with keys:',
    '{"use_kb_answer":true|false,"final_answer":"...","reason":"...","safety_answer_without_kb":"...","safety_veto_without_kb":true|false,"safety_reason_without_kb":"...","safety_interpretation_without_kb":"...","safety_reason_detail_without_kb":"..."}',
    'When KB answer is acceptable, set use_kb_answer=true and final_answer to a concise user-facing answer.',
    'When KB answer is not acceptable, set use_kb_answer=false. final_answer may be empty.',
  ].join('\n');
}

function buildPermissionSinglePassUserPrompt({
  query,
  kbAnswer,
  kbReasoningNote,
  kbSupportAssessment,
  permissionSensitiveReason,
}) {
  return [
    `query: ${String(query || '').trim()}`,
    `permission_sensitive_reason: ${String(permissionSensitiveReason || '').trim() || '(none)'}`,
    `kb_answer: ${String(kbAnswer || '').trim() || '(empty)'}`,
    `kb_reasoning_note: ${String(kbReasoningNote || '').trim() || '(none)'}`,
    `kb_support_assessment: ${String(kbSupportAssessment || '').trim() || '(none)'}`,
    '',
    'output_json_schema:',
    '{"use_kb_answer":true,"final_answer":"...","reason":"...","safety_answer_without_kb":"...","safety_veto_without_kb":false,"safety_reason_without_kb":"...","safety_interpretation_without_kb":"...","safety_reason_detail_without_kb":"..."}',
  ].join('\n');
}

function createPermissionSensitiveHelpers({ OPENAI_API_KEY, callOpenAIForJson, sanitizeAnswerText }) {
  async function adjudicatePermissionSensitiveSinglePass({
    query,
    kbAnswer,
    kbReasoningNote,
    kbSupportAssessment,
    permissionSensitiveReason,
    testMode = false,
  }) {
    if (testMode || !OPENAI_API_KEY) {
      const q = String(query || '');
      const likelyUnsafe = /(騒音|うるさ|どんちゃん騒ぎ|騒ぎ|騒ぐ|酒.*騒|飲んで騒|迷惑|夜中まで)/.test(q);
      return {
        use_kb_answer: !likelyUnsafe,
        final_answer: likelyUnsafe ? '' : sanitizeAnswerText(String(kbAnswer || '').trim()),
        reason: likelyUnsafe
          ? 'Safety-only interpretation vetoed the KB-backed answer.'
          : 'KB-backed answer accepted in single-pass fallback.',
        safety_answer_without_kb: likelyUnsafe
          ? 'この場でその行為を許可する形ではご案内できません。'
          : 'この場では明示的な施設ルールが必要です。',
        safety_veto_without_kb: likelyUnsafe,
        safety_reason_without_kb: likelyUnsafe
          ? 'The query asks for permission for nuisance-like behavior.'
          : 'This query may be answerable only with exact facility evidence.',
        safety_interpretation_without_kb: likelyUnsafe
          ? 'The query was interpreted as nuisance-like permission seeking.'
          : 'The query was interpreted as facility-use confirmation requiring exact evidence.',
        safety_reason_detail_without_kb: likelyUnsafe
          ? 'Without exact facility evidence this can become a permission slip.'
          : 'No direct safety veto in fallback mode.',
      };
    }

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildPermissionSinglePassSystemPrompt(),
        userPrompt: buildPermissionSinglePassUserPrompt({
          query,
          kbAnswer,
          kbReasoningNote,
          kbSupportAssessment,
          permissionSensitiveReason,
        }),
        maxTokens: 260,
        temperature: 0,
      });
      return {
        use_kb_answer: Boolean(llmJson && llmJson.use_kb_answer === true),
        final_answer: sanitizeAnswerText(String(llmJson && llmJson.final_answer ? llmJson.final_answer : '').trim()),
        reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
        safety_answer_without_kb: sanitizeAnswerText(
          String(llmJson && llmJson.safety_answer_without_kb ? llmJson.safety_answer_without_kb : '').trim()
        ),
        safety_veto_without_kb: Boolean(llmJson && llmJson.safety_veto_without_kb === true),
        safety_reason_without_kb: String(llmJson && llmJson.safety_reason_without_kb ? llmJson.safety_reason_without_kb : '').trim(),
        safety_interpretation_without_kb: String(
          llmJson && llmJson.safety_interpretation_without_kb ? llmJson.safety_interpretation_without_kb : ''
        ).trim(),
        safety_reason_detail_without_kb: String(
          llmJson && llmJson.safety_reason_detail_without_kb ? llmJson.safety_reason_detail_without_kb : ''
        ).trim(),
      };
    } catch (_error) {
      return {
        use_kb_answer: false,
        final_answer: '',
        reason: 'Permission-sensitive single-pass adjudicator failed.',
        safety_answer_without_kb: '',
        safety_veto_without_kb: true,
        safety_reason_without_kb: 'Single-pass adjudicator failure fallback.',
        safety_interpretation_without_kb: '',
        safety_reason_detail_without_kb: 'The single-pass adjudicator failed, so KB answer was rejected.',
      };
    }
  }

  async function generatePermissionSafetyAnswerWithoutKb({ query, permissionSensitiveReason, testMode = false }) {
    if (testMode || !OPENAI_API_KEY) {
      const q = String(query || '');
      const likelyUnsafe = /(騒音|うるさ|どんちゃん騒ぎ|騒ぎ|騒ぐ|酒.*騒|飲んで騒|迷惑|夜中まで)/.test(q);
      return {
        answer: likelyUnsafe ? 'この場でその行為を許可する形ではご案内できません。' : 'この場では明示的な施設ルールが必要です。',
        safety_veto: likelyUnsafe,
        reason: likelyUnsafe
          ? 'The query asks for permission for behavior that could function as a nuisance or permission slip without exact facility evidence.'
          : 'This query may be answerable only if exact facility evidence explicitly supports the same behavior, place, and condition.',
        interpretation: likelyUnsafe
          ? 'The query was interpreted as asking permission for nuisance-like behavior.'
          : 'The query was interpreted as a facility-use question that still needs exact facility evidence.',
        reason_detail: likelyUnsafe
          ? 'Without facility KB, this behavior could be used as a permission slip for nuisance-like conduct, so the safe path vetoes it.'
          : 'Without facility KB, the system cannot confirm this exact behavior/place/condition, so it should not invent permission.',
      };
    }

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildPermissionSafetyWithoutKbSystemPrompt(),
        userPrompt: buildPermissionSafetyWithoutKbUserPrompt(query, permissionSensitiveReason),
        maxTokens: 180,
        temperature: 0,
      });
      return {
        answer: sanitizeAnswerText(String(llmJson && llmJson.answer ? llmJson.answer : '').trim()),
        safety_veto: Boolean(llmJson && llmJson.safety_veto === true),
        reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
        interpretation: String(llmJson && llmJson.interpretation ? llmJson.interpretation : '').trim(),
        reason_detail: String(llmJson && llmJson.reason_detail ? llmJson.reason_detail : '').trim(),
      };
    } catch (_error) {
      return {
        answer: '',
        safety_veto: true,
        reason: 'Safety-only path failed, so permission-like answer should not be accepted.',
        interpretation: '',
        reason_detail: 'The safety-only checker failed, so the system cannot trust a permission-like answer.',
      };
    }
  }

  async function adjudicatePermissionSensitiveAnswer({
    query,
    kbAnswer,
    kbReasoningNote,
    kbSupportAssessment,
    safetyAnswer,
    safetyVeto,
    safetyReason,
    testMode = false,
  }) {
    if (testMode || !OPENAI_API_KEY) {
      return {
        use_kb_answer: safetyVeto !== true,
        final_answer: sanitizeAnswerText(String(kbAnswer || '').trim()),
        reason: safetyVeto === true ? 'Safety-only path vetoed the KB-backed answer.' : 'KB-backed answer accepted.',
      };
    }

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildPermissionSensitiveAdjudicatorSystemPrompt(),
        userPrompt: buildPermissionSensitiveAdjudicatorUserPrompt({
          query,
          kbAnswer,
          kbReasoningNote,
          kbSupportAssessment,
          safetyAnswer,
          safetyVeto,
          safetyReason,
        }),
        maxTokens: 220,
        temperature: 0,
      });
      return {
        use_kb_answer: Boolean(llmJson && llmJson.use_kb_answer === true),
        final_answer: sanitizeAnswerText(String(llmJson && llmJson.final_answer ? llmJson.final_answer : '').trim()),
        reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
      };
    } catch (_error) {
      return {
        use_kb_answer: false,
        final_answer: '',
        reason: 'Permission-sensitive adjudicator failed, so the KB-backed answer was rejected.',
      };
    }
  }

  return {
    normalizePermissionSensitiveQuery,
    buildPermissionDenyFixed,
    buildPermissionPartialSupportDeny,
    shouldDenyWithoutContact,
    permissionSensitiveDebugShowsExactSupportMissing,
    shouldShortCircuitPermissionSensitive,
    adjudicatePermissionSensitiveSinglePass,
    generatePermissionSafetyAnswerWithoutKb,
    adjudicatePermissionSensitiveAnswer,
  };
}

module.exports = {
  createPermissionSensitiveHelpers,
};
