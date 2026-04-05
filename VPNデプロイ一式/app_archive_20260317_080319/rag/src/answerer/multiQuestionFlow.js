function detectInlineSubjectAnchorLabel(text) {
  const t = String(text || '');
  if (!t) return '';
  if (/(プロジェクター|投影)/.test(t)) return 'プロジェクター';
  if (/(Wi[\-‐‑–—]?Fi|wifi)/i.test(t)) return 'Wi-Fi';
  if (/(BBQ|バーベキュー)/i.test(t)) return 'BBQ';
  if (/サウナ/.test(t)) return 'サウナ';
  if (/(駐車場|車|大型車)/.test(t)) return '駐車場';
  if (/(ペット|犬|猫)/.test(t)) return 'ペット同伴';
  return '';
}

function isInterrogativeSpan(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  if (/[？?]$/.test(s)) return true;
  if (/(ですか|ますか|でしょうか|可能ですか|できますか|足りますか|必要ですか|何台|何匹|何人|何名|何合|いくら|どこ|いつ|どれくらい)/.test(s)) {
    return true;
  }
  return false;
}

function hasExplicitSubjectInSpan(text) {
  return Boolean(detectInlineSubjectAnchorLabel(text));
}

function attachAnchorToQuestionSpan(question, anchorLabel) {
  const q = String(question || '').trim();
  const anchor = String(anchorLabel || '').trim();
  if (!q || !anchor) return q;
  if (hasExplicitSubjectInSpan(q)) return q;
  const normalized = q.replace(/^[、,\s]+/, '');
  if (/^(何台|何匹|何人|何名|何合|\d+\s*(台|匹|人|名|合))/.test(normalized)) {
    return `${anchor}は${normalized}`;
  }
  return `${anchor}について、${normalized}`;
}

function splitMultiQuestion(query) {
  const q = String(query || '').trim();
  if (!q) return [];

  if (/チェックイン/.test(q) && /チェックアウト/.test(q) && /と/.test(q)) {
    return ['チェックインは何時ですか？', 'チェックアウトは何時ですか？'];
  }

  const spans = (q.match(/[^。！？?]+[。！？?]?/g) || [])
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  if (spans.length === 0) return [q];

  const questions = [];
  let inlineAnchor = '';
  for (const span of spans) {
    const detected = detectInlineSubjectAnchorLabel(span);
    if (detected) inlineAnchor = detected;
    if (!isInterrogativeSpan(span)) continue;
    const enriched = attachAnchorToQuestionSpan(span, inlineAnchor);
    questions.push(/[？?]$/.test(enriched) ? enriched : `${enriched}？`);
  }

  if (questions.length > 0) return questions;

  const parts = q
    .split(/[？?。]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return [q];
  return parts.map((p) => (/[？?]$/.test(p) ? p : `${p}？`));
}

function detectTopicKeys(query) {
  const q = String(query || '');
  const topics = new Set();
  if (/Wi[\-‐‑–—]?Fi|wifi/i.test(q)) topics.add('wifi');
  if (/(Zoom|オンライン会議|Web会議)/i.test(q)) topics.add('online_meeting');
  if (/人数変更|人数が.*増える|追加料金|増員|名→\d+名|→/.test(q)) topics.add('guest_count_change');
  if (/身分証|本人確認|宿泊者情報/.test(q)) topics.add('id_card');
  if (/ペット|犬|猫/.test(q)) topics.add('pet');
  if (/アーリー|チェックイン/.test(q)) topics.add('checkin');
  if (/レイト|チェックアウト/.test(q)) topics.add('checkout');
  if (/BBQ|バーベキュー|炭火グリル|炭|薪|ガスボンベ|食材|着火剤|網|トング|コンロ/.test(q)) topics.add('bbq');
  if (/サウナ/.test(q)) topics.add('sauna');
  if (/スーパー|コンビニ|周辺/.test(q)) topics.add('local_info');
  if (/タクシー|配車/.test(q)) topics.add('taxi');
  if (/領収書/.test(q)) topics.add('receipt');
  if (/銀行振込|振込/.test(q)) topics.add('payment');
  if (/キャンセル/.test(q)) topics.add('cancel');
  if (/雪|凍結|スタッドレス|チェーン|タイヤ/.test(q)) topics.add('winter_access');
  if (/プロジェクター/.test(q)) topics.add('projector');
  if (/洗剤|洗濯/.test(q)) topics.add('laundry');
  if (/キッチン|備品|食器/.test(q)) topics.add('kitchen');
  if (/お風呂|浴槽|浴室/.test(q)) topics.add('bath');
  return [...topics];
}

function topicFamilyOf(topic) {
  if (['checkin', 'checkout'].includes(topic)) return 'stay_timing';
  if (['guest_count_change', 'id_card', 'pet'].includes(topic)) return 'guest_policy';
  if (['bbq', 'sauna', 'projector', 'laundry', 'kitchen', 'bath'].includes(topic)) return 'facility_use';
  if (['local_info', 'taxi', 'winter_access'].includes(topic)) return 'local_access';
  if (['receipt', 'payment', 'cancel'].includes(topic)) return 'booking_admin';
  return topic;
}

function areSubQueriesCloselyRelated(subQueries) {
  const topicSets = (Array.isArray(subQueries) ? subQueries : []).map((subQuery) => detectTopicKeys(subQuery));
  if (topicSets.length <= 1) return true;
  if (topicSets.some((topics) => topics.length === 0)) return true;

  const uniqueTopics = new Set(topicSets.flat());
  if (uniqueTopics.size <= 1) return true;

  const uniqueFamilies = new Set(
    [...uniqueTopics].map((topic) => topicFamilyOf(topic))
  );
  return uniqueFamilies.size <= 1;
}

function mergeRetrievalHits(primaryHits, secondaryHits) {
  const merged = [];
  const seen = new Set();
  for (const hit of [...(Array.isArray(primaryHits) ? primaryHits : []), ...(Array.isArray(secondaryHits) ? secondaryHits : [])]) {
    const chunkId = String(hit && hit.chunk_id ? hit.chunk_id : '').trim();
    if (!chunkId || seen.has(chunkId)) continue;
    seen.add(chunkId);
    merged.push(hit);
  }
  return merged;
}

function hitsToEvidenceChunks(hits, recordMap) {
  return (Array.isArray(hits) ? hits : [])
    .map((hit) => {
      const chunkId = String(hit && hit.chunk_id ? hit.chunk_id : '').trim();
      const record = recordMap.get(chunkId);
      if (!record) return null;
      return {
        chunk_id: record.chunk_id,
        source_chunk_id: record.source_chunk_id || '',
        title: record.title || '',
        section: record.section || '',
        text: record.text || '',
      };
    })
    .filter(Boolean);
}

function isGroundedAnswerResult(result) {
  return (
    result &&
    result.decision_type === 'answer' &&
    result.escalation !== true &&
    Array.isArray(result.citations) &&
    result.citations.length > 0 &&
    String(result.answer || '').trim().length > 0
  );
}

function hasSharedCitation(mainA, mainB) {
  const citationsA = new Set(
    (Array.isArray(mainA && mainA.citations) ? mainA.citations : [])
      .map((id) => String(id || '').trim())
      .filter(Boolean)
  );
  const citationsB = (Array.isArray(mainB && mainB.citations) ? mainB.citations : [])
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  return citationsB.some((id) => citationsA.has(id));
}

function shouldMergeCrossCheckedSubAnswers(mainA, mainB, supportAB, supportBA) {
  const ab = Boolean(supportAB && supportAB.can_answer === true);
  const ba = Boolean(supportBA && supportBA.can_answer === true);
  if (!ab && !ba) {
    return { ok: false, reason: 'cross_check_both_failed' };
  }
  if (ab && ba) {
    return { ok: true, reason: 'two_way_cross_supported' };
  }
  if (hasSharedCitation(mainA, mainB)) {
    return { ok: true, reason: 'one_way_cross_supported_with_shared_evidence' };
  }
  return { ok: false, reason: 'one_way_cross_supported_without_shared_evidence' };
}

function buildMultiQuestionSupportCheckSystemPrompt() {
  return [
    'You judge whether a secondary question can also be answered directly from the same evidence used for a primary question.',
    'Use only the provided evidence chunks.',
    'Do not write a user-facing answer.',
    'Return strict JSON only.',
    'Required keys: can_answer (boolean), citations (string[]), reason (string).',
    'Set can_answer=true only if the secondary question can be answered directly and safely from the evidence.',
    'If the evidence is only loosely related, ambiguous, or insufficient, set can_answer=false.',
    'citations must be a subset of the provided evidence chunk_ids.',
    'Keep reason short.',
  ].join('\n');
}

function buildMultiQuestionSupportCheckUserPrompt(primaryQuery, secondaryQuery, evidenceChunks) {
  const formattedChunks = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .map((chunk, idx) =>
      [
        `[#${idx + 1}]`,
        `chunk_id: ${chunk.chunk_id}`,
        `title: ${chunk.title || ''}`,
        `section: ${chunk.section || ''}`,
        `text: ${chunk.text || ''}`,
      ].join('\n')
    )
    .join('\n\n');
  return [
    `primary_query: ${String(primaryQuery || '').trim()}`,
    `secondary_query: ${String(secondaryQuery || '').trim()}`,
    '',
    'evidence_chunks:',
    formattedChunks,
    '',
    'output_json_schema:',
    '{"can_answer":true,"citations":["HKN001GNSN-001"],"reason":"..."}',
  ].join('\n');
}

function buildMultiQuestionMergeSystemPrompt() {
  return [
    'You merge two already-grounded sub-answers into one natural Japanese answer for the original user query.',
    'Primary objective: answer the original query with a conclusion-first sentence.',
    'Then decide whether a supporting layer is needed for user understanding; include it only when it adds distinct value.',
    'Before finalizing, self-check that the final answer satisfies the query conditions and does not contain duplicated meaning.',
    'Treat sub_answer_a and sub_answer_b as pseudo-KB facts that are already verified.',
    'concrete_support_a and concrete_support_b are optional grounded supporting details extracted from the same evidence.',
    'If a concrete_support field is present and relevant, you may use it as the supporting layer.',
    'Do not add any new facts, guesses, or recommendations.',
    'Remove duplication.',
    'Lead with the overall user-facing conclusion first.',
    'Prefer a hierarchical structure: overall conclusion first, then one natural supporting layer.',
    'The supporting layer does not have to be a reason. Choose the most natural type among: reason, detail, breakdown, condition, exception, procedure, comparison, or note.',
    'If one sub-answer explains the reason or condition for the other, integrate them into one conclusion-plus-reason answer.',
    'Avoid symmetric repetition such as "X is possible because..., Y is not possible because..." when both can be summarized first.',
    'Prefer forms like "Xなら可能ですが、Yでは不可です。これは..." over two fully parallel mini-answers.',
    'When the topic is about condition-dependent availability, first summarize the availability by place/condition, then explain the reason once.',
    'If both are parallel facts, compress them into one compare/contrast structure with a single takeaway.',
    'Do not make the supporting layer a paraphrase of the conclusion.',
    'Do not restate the same fact with different wording as if it were a reason.',
    'If both sub-answers only amount to the same meaning stated differently, you may omit the supporting layer instead of forcing an explanation.',
    'semantic_overlap_candidates is machine-detected possible overlap pairs. Use it as a hint only.',
    'If a candidate pair is truly same-meaning, keep only one concise expression.',
    'If a candidate pair has materially different meaning, keep both and do not collapse them.',
    'If merged_contract_json is provided, treat it as a hard contract and ensure all required branches are reflected without duplication.',
    'Return strict JSON only with key: answer.',
  ].join('\n');
}

function buildMultiQuestionMergeUserPrompt(
  originalQuery,
  answerA,
  answerB,
  concreteSupportA,
  concreteSupportB,
  mergedContractJson,
  semanticOverlapCandidates
) {
  return [
    `original_query: ${String(originalQuery || '').trim()}`,
    `sub_answer_a: ${String(answerA || '').trim()}`,
    `sub_answer_b: ${String(answerB || '').trim()}`,
    `concrete_support_a: ${String(concreteSupportA || '').trim() || '(none)'}`,
    `concrete_support_b: ${String(concreteSupportB || '').trim() || '(none)'}`,
    `merged_contract_json: ${mergedContractJson && typeof mergedContractJson === 'object' ? JSON.stringify(mergedContractJson) : 'null'}`,
    `semantic_overlap_candidates: ${Array.isArray(semanticOverlapCandidates) ? JSON.stringify(semanticOverlapCandidates) : '[]'}`,
    '',
    'output_json_schema:',
    '{"answer":"..."}',
  ].join('\n');
}

function buildUnresolvedFocusSystemPrompt() {
  return [
    'You infer the unresolved side of a multi-part question for a partial-answer response.',
    'Given the original query, one answered sub-query/result, and one unresolved sub-query/result, return only the unresolved focus label.',
    'Use concise Japanese noun phrase style, ideally "<focus>の可否" or "<focus>について".',
    'Do not repeat the already answered focus.',
    'Return strict JSON only.',
    'Required keys: missing_focus (string), confidence (string).',
    'confidence must be one of: "high", "medium", "low".',
  ].join('\n');
}

function buildUnresolvedFocusUserPrompt({ originalQuery, answeredSummary, unresolvedSummary }) {
  return [
    `original_query: ${String(originalQuery || '').trim()}`,
    `answered_side: ${String(answeredSummary || '').trim()}`,
    `unresolved_side: ${String(unresolvedSummary || '').trim()}`,
    '',
    'output_json_schema:',
    '{"missing_focus":"...","confidence":"high"}',
  ].join('\n');
}

function createMultiQuestionFlowHelpers({ OPENAI_API_KEY, callOpenAIForJson, sanitizeAnswerText }) {
  async function evaluateSecondaryQuestionSupport({ primaryQuery, secondaryQuery, evidenceChunks, testMode = false }) {
    if (testMode || !OPENAI_API_KEY) {
      return {
        can_answer: areSubQueriesCloselyRelated([primaryQuery, secondaryQuery]),
        citations: [],
        reason: 'heuristic',
      };
    }

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildMultiQuestionSupportCheckSystemPrompt(),
        userPrompt: buildMultiQuestionSupportCheckUserPrompt(primaryQuery, secondaryQuery, evidenceChunks),
        maxTokens: 180,
        temperature: 0,
      });
      const allowed = new Set((Array.isArray(evidenceChunks) ? evidenceChunks : []).map((chunk) => String(chunk.chunk_id || '')));
      const citations = Array.isArray(llmJson && llmJson.citations)
        ? [...new Set(llmJson.citations.map((id) => String(id || '').trim()).filter((id) => allowed.has(id)))]
        : [];
      return {
        can_answer: Boolean(llmJson && llmJson.can_answer === true),
        citations,
        reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
      };
    } catch (_error) {
      return {
        can_answer: false,
        citations: [],
        reason: 'error',
      };
    }
  }

  async function mergeGroundedSubAnswers({
    originalQuery,
    answerA,
    answerB,
    concreteSupportA,
    concreteSupportB,
    mergedContractJson,
    semanticOverlapCandidates,
    testMode = false,
  }) {
    if (testMode || !OPENAI_API_KEY) {
      const merged = [String(answerA || '').trim(), String(answerB || '').trim()].filter(Boolean).join('\n');
      return { answer: merged };
    }

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildMultiQuestionMergeSystemPrompt(),
        userPrompt: buildMultiQuestionMergeUserPrompt(
          originalQuery,
          answerA,
          answerB,
          concreteSupportA,
          concreteSupportB,
          mergedContractJson,
          semanticOverlapCandidates
        ),
        maxTokens: 220,
        temperature: 0,
      });
      return {
        answer: sanitizeAnswerText(String(llmJson && llmJson.answer ? llmJson.answer : '').trim()),
      };
    } catch (_error) {
      return { answer: '' };
    }
  }

  async function inferUnresolvedFocusLabel({ originalQuery, answeredSummary, unresolvedSummary, testMode = false }) {
    if (testMode || !OPENAI_API_KEY) {
      return { missing_focus: '', confidence: 'low' };
    }
    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildUnresolvedFocusSystemPrompt(),
        userPrompt: buildUnresolvedFocusUserPrompt({ originalQuery, answeredSummary, unresolvedSummary }),
        maxTokens: 120,
        temperature: 0,
      });
      const missingFocus = String(llmJson && llmJson.missing_focus ? llmJson.missing_focus : '').trim();
      const confidenceRaw = String(llmJson && llmJson.confidence ? llmJson.confidence : '').trim();
      const confidence = ['high', 'medium', 'low'].includes(confidenceRaw) ? confidenceRaw : 'low';
      return { missing_focus: missingFocus, confidence };
    } catch (_error) {
      return { missing_focus: '', confidence: 'low' };
    }
  }

  return {
    evaluateSecondaryQuestionSupport,
    mergeGroundedSubAnswers,
    inferUnresolvedFocusLabel,
  };
}

module.exports = {
  splitMultiQuestion,
  detectTopicKeys,
  areSubQueriesCloselyRelated,
  mergeRetrievalHits,
  hitsToEvidenceChunks,
  isGroundedAnswerResult,
  shouldMergeCrossCheckedSubAnswers,
  createMultiQuestionFlowHelpers,
};
