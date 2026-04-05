const { callOpenAIForJson } = require('../../answerer/openaiJsonClient.js');

function buildSystemPrompt() {
  return [
    'あなたはFAQ/RAG接続前の heuristic topic adjudication gate である。',
    '目的は、heuristic が拾った topic candidate をそのまま採用してよいか、安全に別の canonical topic に置換すべきか、main topic を保持したまま modifier を足すべきか、破棄すべきかを判定すること。',
    'action は accept / replace / keep_main_and_add_modifier / reject のいずれか。',
    'accept: heuristic topic をそのまま main topic として採用してよい。',
    'replace: heuristic topic は不適切で、別の canonical topic に置換すべき。',
    'keep_main_and_add_modifier: heuristic topic は main topic として保持し、追加の観点は modifier_keys に入れるべき。',
    'reject: heuristic topic を採用すると危険で、ここでは main topic を確定しない方がよい。',
    '単なる語感ではなく、施設運用上どの FAQ で答えるべきかを基準に判定すること。',
    'specific main topic が既に立っている場合、料金・食材・音響設備のような generic aspect だけを理由に generic topic へ安易に replace しない。',
    'そのような場合は keep_main_and_add_modifier を優先する。',
    'modifier_keys として採用してよいのは allowed_modifier_keys に含まれる既存 canonical modifier のみ。',
    'replacement_topic として採用してよいのは allowed_canonical_topics に含まれる既存 canonical topic のみ。',
    'allowed_canonical_topics に無い topic を発明してはいけない。',
    'allowed_modifier_keys に無い modifier を発明してはいけない。',
    '出力は JSON のみ。',
    '必須キーは action, resolved_topic_keys, modifier_keys, reasoning_brief である。',
    'resolved_topic_keys は最終的に採用すべき canonical topic 配列。reject の場合は空配列にする。',
    'modifier_keys は keep_main_and_add_modifier のときに付与する canonical modifier 配列。不要なら空配列にする。',
    'example input: 朝食の提供（または食材配達）サービスはありますか？ / heuristic_topic_keys=["bbq"]',
    'example output: {"action":"replace","resolved_topic_keys":["meal_service"],"reasoning_brief":"食材という語でbbqが立っているが、質問の主眼は食事提供の有無であり meal_service で扱うべき。"}',
    'example input: ペットの宿泊料金はいくらですか？ / heuristic_topic_keys=["pet"]',
    'example output: {"action":"keep_main_and_add_modifier","resolved_topic_keys":["pet"],"modifier_keys":["fee"],"reasoning_brief":"主語は pet のままで、料金という観点だけを modifier に落とすべき。"}',
    'example input: BBQ用の食材は宿で用意してもらえますか？ / heuristic_topic_keys=["bbq"]',
    'example output: {"action":"keep_main_and_add_modifier","resolved_topic_keys":["bbq"],"modifier_keys":["food"],"reasoning_brief":"主語は bbq のままで、食材という観点だけを modifier に落とすべき。"}',
    'example input: プロジェクターはありますか？ / heuristic_topic_keys=["projector"]',
    'example output: {"action":"accept","resolved_topic_keys":["projector"],"reasoning_brief":"設備有無の単純質問であり projector をそのまま採用してよい。"}',
    'example input: 雨の日に気をつけることはありますか？ / heuristic_topic_keys=["bbq"]',
    'example output: {"action":"reject","resolved_topic_keys":[],"reasoning_brief":"対象 topic が未確定で、heuristic の bbq を採用すると誤着地の危険が高い。"}',
  ].join('\n');
}

function buildUserPrompt({
  query,
  heuristicTopicKeys = [],
  candidateSubjects = [],
  allowedCanonicalTopics = [],
  allowedModifierKeys = [],
}) {
  return [
    `query: ${String(query || '').trim()}`,
    `heuristic_topic_keys: ${JSON.stringify(Array.isArray(heuristicTopicKeys) ? heuristicTopicKeys : [])}`,
    `candidate_subjects: ${JSON.stringify(Array.isArray(candidateSubjects) ? candidateSubjects : [])}`,
    `allowed_canonical_topics: ${JSON.stringify(Array.isArray(allowedCanonicalTopics) ? allowedCanonicalTopics : [])}`,
    `allowed_modifier_keys: ${JSON.stringify(Array.isArray(allowedModifierKeys) ? allowedModifierKeys : [])}`,
    'output_json_schema:',
    '{"action":"accept","resolved_topic_keys":["projector"],"modifier_keys":[],"reasoning_brief":"..."}',
  ].join('\n');
}

function normalizeGateResult(json) {
  const action = ['accept', 'replace', 'keep_main_and_add_modifier', 'reject'].includes(String(json && json.action ? json.action : '').trim())
    ? String(json.action || '').trim()
    : 'reject';
  const resolvedTopicKeys = Array.isArray(json && json.resolved_topic_keys)
    ? [...new Set(json.resolved_topic_keys.map((v) => String(v || '').trim()).filter(Boolean))]
    : [];
  const modifierKeys = Array.isArray(json && json.modifier_keys)
    ? [...new Set(json.modifier_keys.map((v) => String(v || '').trim()).filter(Boolean))]
    : [];
  return {
    action,
    resolved_topic_keys: action === 'reject' ? [] : resolvedTopicKeys,
    modifier_keys: action === 'keep_main_and_add_modifier' ? modifierKeys : [],
    reasoning_brief: String(json && json.reasoning_brief ? json.reasoning_brief : '').trim(),
  };
}

function normalizeAllowedCanonicalTopics(values) {
  return Array.isArray(values)
    ? [...new Set(values.map((v) => String(v || '').trim()).filter(Boolean))]
    : [];
}

function inferAspectModifiersFromQuery(query = '', allowedModifierKeys = []) {
  const q = String(query || '').trim();
  const out = [];
  if (/(料金|宿泊料金|追加料金|いくら)/.test(q) && allowedModifierKeys.includes('fee')) out.push('fee');
  if (/(食材|食事|朝食|夕食|夕飯|昼食|デリバリー|配達|持ち込み)/.test(q) && allowedModifierKeys.includes('food')) out.push('food');
  if (/(何名分|何人分|最大何名|最大何人|何セット|人数分)/.test(q) && allowedModifierKeys.includes('capacity')) out.push('capacity');
  if (/(大きさ|サイズ)/.test(q) && allowedModifierKeys.includes('capacity')) out.push('capacity');
  return [...new Set(out)];
}

function maybeRewriteGenericReplaceToModifier({
  normalized,
  heuristicTopicKeys = [],
  candidateSubjects = [],
  filteredResolvedTopicKeys = [],
  allowedModifierKeys = [],
  query = '',
}) {
  if (normalized.action !== 'replace') return null;
  if (heuristicTopicKeys.length !== 1 || filteredResolvedTopicKeys.length !== 1) return null;
  const original = String(heuristicTopicKeys[0] || '').trim();
  if (!candidateSubjects.includes(original)) return null;
  const replacement = String(filteredResolvedTopicKeys[0] || '').trim();
  if (!original || !replacement || original === replacement) return null;
  const genericReplacementSet = new Set(['pricing_basic', 'meal_service', 'living_dining_capacity']);
  if (!genericReplacementSet.has(replacement)) return null;
  const inferredModifiers = inferAspectModifiersFromQuery(query, allowedModifierKeys);
  if (inferredModifiers.length === 0) return null;
  return {
    action: 'keep_main_and_add_modifier',
    resolved_topic_keys: [original],
    modifier_keys: inferredModifiers,
    reasoning_brief: normalized.reasoning_brief || 'generic_replace_rewritten_to_modifier',
    source: 'post_filter',
  };
}

function maybePreserveSpecificMain({
  normalized,
  heuristicTopicKeys = [],
  candidateSubjects = [],
  filteredResolvedTopicKeys = [],
  allowedCanonicalTopics = [],
  allowedModifierKeys = [],
  query = '',
}) {
  if (!['replace', 'reject'].includes(normalized.action)) return null;
  if (heuristicTopicKeys.length !== 1) return null;
  const original = String(heuristicTopicKeys[0] || '').trim();
  if (!candidateSubjects.includes(original)) return null;
  if (!original || !allowedCanonicalTopics.includes(original)) return null;
  const replacement = filteredResolvedTopicKeys.length === 1
    ? String(filteredResolvedTopicKeys[0] || '').trim()
    : '';
  if (replacement && replacement === original) return null;
  const inferredModifiers = inferAspectModifiersFromQuery(query, allowedModifierKeys);
  const genericReplacementSet = new Set(['pricing_basic', 'meal_service', 'living_dining_capacity', 'room_layout']);
  if (normalized.action === 'replace' && !genericReplacementSet.has(replacement) && inferredModifiers.length === 0) {
    return null;
  }
  if (normalized.action === 'reject' && inferredModifiers.length === 0) {
    return null;
  }
  if (inferredModifiers.length > 0) {
    return {
      action: 'keep_main_and_add_modifier',
      resolved_topic_keys: [original],
      modifier_keys: inferredModifiers,
      reasoning_brief: normalized.reasoning_brief || 'specific_main_preserved_with_modifier',
      source: 'post_filter',
    };
  }
  return {
    action: 'accept',
    resolved_topic_keys: [original],
    modifier_keys: [],
    reasoning_brief: normalized.reasoning_brief || 'specific_main_preserved',
    source: 'post_filter',
  };
}

function maybeRewriteModifierSelection({
  normalized,
  heuristicTopicKeys = [],
  candidateSubjects = [],
  allowedCanonicalTopics = [],
  allowedModifierKeys = [],
  filteredModifierKeys = [],
  query = '',
}) {
  if (normalized.action !== 'keep_main_and_add_modifier') return null;
  if (heuristicTopicKeys.length !== 1) return null;
  const original = String(heuristicTopicKeys[0] || '').trim();
  if (!original || !candidateSubjects.includes(original) || !allowedCanonicalTopics.includes(original)) return null;
  const inferredModifiers = inferAspectModifiersFromQuery(query, allowedModifierKeys);
  if (inferredModifiers.length === 0) return null;
  if (filteredModifierKeys.some((key) => inferredModifiers.includes(key))) return null;
  return {
    action: 'keep_main_and_add_modifier',
    resolved_topic_keys: [original],
    modifier_keys: inferredModifiers,
    reasoning_brief: normalized.reasoning_brief || 'modifier_selection_rewritten_from_query',
    source: 'post_filter',
  };
}

async function runHeuristicTopicAdjudicationGate({
  query = '',
  heuristic_topic_keys = [],
  candidate_subjects = [],
  allowed_canonical_topics = [],
  allowed_modifier_keys = [],
  testMode = false,
  callOpenAIForJsonImpl = callOpenAIForJson,
} = {}) {
  const q = String(query || '').trim();
  const heuristicTopicKeys = Array.isArray(heuristic_topic_keys)
    ? heuristic_topic_keys.map((v) => String(v || '').trim()).filter(Boolean)
    : [];
  const allowedCanonicalTopics = normalizeAllowedCanonicalTopics(allowed_canonical_topics);
  const allowedModifierKeys = normalizeAllowedCanonicalTopics(allowed_modifier_keys);
  if (!q || heuristicTopicKeys.length === 0) {
    return {
      action: 'reject',
      resolved_topic_keys: [],
      modifier_keys: [],
      reasoning_brief: 'no_heuristic_topic_keys',
      source: 'fallback',
    };
  }

  if (testMode || typeof callOpenAIForJsonImpl !== 'function') {
    return {
      action: 'reject',
      resolved_topic_keys: [],
      modifier_keys: [],
      reasoning_brief: 'llm_unavailable',
      source: 'fallback',
    };
  }

  try {
    const llmJson = await callOpenAIForJsonImpl({
      systemPrompt: buildSystemPrompt(),
      userPrompt: buildUserPrompt({
        query: q,
        heuristicTopicKeys,
        candidateSubjects: candidate_subjects,
        allowedCanonicalTopics,
        allowedModifierKeys,
      }),
      maxTokens: 180,
      temperature: 0,
    });
    const normalized = normalizeGateResult(llmJson);
    const filteredResolvedTopicKeys = normalized.resolved_topic_keys.filter((key) =>
      allowedCanonicalTopics.includes(key)
    );
    const rewrittenGenericReplace = maybeRewriteGenericReplaceToModifier({
      normalized,
      heuristicTopicKeys,
      candidateSubjects: Array.isArray(candidate_subjects) ? candidate_subjects.map((v) => String(v || '').trim()).filter(Boolean) : [],
      filteredResolvedTopicKeys,
      allowedModifierKeys,
      query: q,
    });
    if (rewrittenGenericReplace) {
      return rewrittenGenericReplace;
    }
    const preservedSpecificMain = maybePreserveSpecificMain({
      normalized,
      heuristicTopicKeys,
      candidateSubjects: Array.isArray(candidate_subjects) ? candidate_subjects.map((v) => String(v || '').trim()).filter(Boolean) : [],
      filteredResolvedTopicKeys,
      allowedCanonicalTopics,
      allowedModifierKeys,
      query: q,
    });
    if (preservedSpecificMain) {
      return preservedSpecificMain;
    }
    if (normalized.action === 'replace' && filteredResolvedTopicKeys.length === 0) {
      return {
        action: 'reject',
        resolved_topic_keys: [],
        modifier_keys: [],
        reasoning_brief: normalized.reasoning_brief || 'replacement_topic_not_allowed',
        source: 'llm',
      };
    }
    const filteredModifierKeys = normalized.modifier_keys.filter((key) =>
      allowedModifierKeys.includes(key)
    );
    const rewrittenModifierSelection = maybeRewriteModifierSelection({
      normalized,
      heuristicTopicKeys,
      candidateSubjects: Array.isArray(candidate_subjects) ? candidate_subjects.map((v) => String(v || '').trim()).filter(Boolean) : [],
      allowedCanonicalTopics,
      allowedModifierKeys,
      filteredModifierKeys,
      query: q,
    });
    if (rewrittenModifierSelection) {
      return rewrittenModifierSelection;
    }
    if (normalized.action === 'accept') {
      const safeAccepted = heuristicTopicKeys.filter((key) => filteredResolvedTopicKeys.includes(key));
      if (safeAccepted.length === 0) {
        return {
          action: 'reject',
          resolved_topic_keys: [],
          modifier_keys: [],
          reasoning_brief: normalized.reasoning_brief || 'accepted_topic_not_allowed',
          source: 'llm',
        };
      }
      return {
        action: 'accept',
        resolved_topic_keys: safeAccepted,
        modifier_keys: [],
        reasoning_brief: normalized.reasoning_brief,
        source: 'llm',
      };
    }
    if (normalized.action === 'keep_main_and_add_modifier') {
      const safeKept = heuristicTopicKeys.filter((key) => filteredResolvedTopicKeys.includes(key));
      if (safeKept.length === 0 || filteredModifierKeys.length === 0) {
        return {
          action: 'reject',
          resolved_topic_keys: [],
          modifier_keys: [],
          reasoning_brief: normalized.reasoning_brief || 'modifier_keep_not_allowed',
          source: 'llm',
        };
      }
      return {
        action: 'keep_main_and_add_modifier',
        resolved_topic_keys: safeKept,
        modifier_keys: filteredModifierKeys,
        reasoning_brief: normalized.reasoning_brief,
        source: 'llm',
      };
    }
    return {
      ...normalized,
      resolved_topic_keys: filteredResolvedTopicKeys,
      modifier_keys: [],
      source: 'llm',
    };
  } catch (_error) {
    return {
      action: 'reject',
      resolved_topic_keys: [],
      modifier_keys: [],
      reasoning_brief: 'llm_error',
      source: 'fallback',
    };
  }
}

module.exports = {
  inferAspectModifiersFromQuery,
  runHeuristicTopicAdjudicationGate,
};
