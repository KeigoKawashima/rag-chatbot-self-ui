const { retrieve, loadIndex } = require('../retriever/retriever.js');
const { buildSystemPrompt, buildUserPrompt } = require('./prompt.js');
const { NATURAL_LANGUAGE_PROBE_SYSTEM_PROMPT } = require('./probeSystemPrompt.js');
const { createRewritePolicyHelpers } = require('./rewritePolicy.js');
const { detectTopicKeys } = require('./multiQuestionFlow.js');
const {
  shouldBypassFromProbe,
  inferBypassReason,
  buildDomainBypassResult,
} = require('./domainRelevanceGate.js');
const { runConditionalGateProbe } = require('../faq_tier1/probe/runConditionalGateProbe.js');
const { runSemanticNormalizationGate } = require('../faq_tier1/probe/runSemanticNormalizationGate.js');
const { runHeuristicTopicAdjudicationGate } = require('../faq_tier1/probe/runHeuristicTopicAdjudicationGate.js');
const { runFaqDirectAnswerFitGate } = require('../faq_tier1/probe/runFaqDirectAnswerFitGate.js');
const { runAudienceModifierGate } = require('../faq_tier1/probe/runAudienceModifierGate.js');
const { buildExactCatalogMainTopicFallback } = require('../faq_tier1/selector/buildExactCatalogMainTopicFallback.js');
const { runFaqTopicPrecheck } = require('../faq_tier1/bridge/runFaqTopicPrecheck.js');
const { buildSemanticNormalizationCandidates } = require('../faq_tier1/selector/buildSemanticNormalizationCandidates.js');
const { loadFaqCatalog } = require('../faq_tier1/catalog/loadFaqCatalog.js');

function createIsolatedMainlineFlowHelpers({ callOpenAIForJson }) {
  const rewritePolicyHelpers = createRewritePolicyHelpers({
    OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
    callOpenAIForJson,
    detectTopicKeys,
    isMultiQuestion,
  });

  function isMultiQuestion(query) {
    const q = String(query || '').trim();
    if (!q) return false;
    if (/チェックイン/.test(q) && /チェックアウト/.test(q)) return true;
    const questionMarks = (q.match(/[？?]/g) || []).length;
    if (questionMarks >= 2) return true;
    const segments = q
      .split(/[？?。]/)
      .map((s) => s.trim())
      .filter(Boolean);
    return segments.length >= 2;
  }

  function minimalProbeShape(raw) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const pref = obj.user_preference && typeof obj.user_preference === 'object' ? obj.user_preference : {};
    const required = Array.isArray(obj.required_info) ? obj.required_info : [];
    const governingSourceType = ['general_norm', 'facility_rule', 'external_fact', 'mixed'].includes(
      String(obj.governing_source_type || '').trim(),
    )
      ? String(obj.governing_source_type || '').trim()
      : '';
    const domainRelevance = ['facility_core', 'travel_adjacent', 'off_domain'].includes(
      String(obj.domain_relevance || '').trim(),
    )
      ? String(obj.domain_relevance || '').trim()
      : '';
    const requestMode = [
      'facility_question',
      'recommendation_request',
      'task_execution',
      'general_knowledge',
      'off_domain_consultation',
      'system_internal_logic_question',
    ].includes(String(obj.request_mode || '').trim())
      ? String(obj.request_mode || '').trim()
      : '';
    const bypassReason = [
      'none',
      'off_domain_task_execution',
      'off_domain_general_knowledge',
      'off_domain_consultation',
      'system_internal_logic_question',
    ].includes(String(obj.bypass_reason || '').trim())
      ? String(obj.bypass_reason || '').trim()
      : 'none';
    const subQuestions = Array.isArray(obj.sub_questions)
      ? obj.sub_questions
        .map((item) => ({
          label: String(item && item.label ? item.label : '').trim(),
          query: String(item && item.query ? item.query : '').trim(),
        }))
        .filter((item) => item.label && item.query)
        .slice(0, 6)
      : [];
    return {
      primary_goal: String(obj.primary_goal || '').trim(),
      is_yes_no_question: Boolean(obj.is_yes_no_question),
      has_reason_or_condition: Boolean(obj.has_reason_or_condition),
      reason_or_condition_is_personal_context: Boolean(obj.reason_or_condition_is_personal_context),
      answer_changes_if_reasons_or_conditions_removed: Boolean(obj.answer_changes_if_reasons_or_conditions_removed),
      governing_source_type: governingSourceType,
      domain_relevance: domainRelevance,
      request_mode: requestMode,
      should_bypass_retrieval_and_escalate: Boolean(obj.should_bypass_retrieval_and_escalate),
      bypass_reason: bypassReason,
      shared_context: String(obj.shared_context || '').trim(),
      needs_subject_inheritance: Boolean(obj.needs_subject_inheritance),
      sub_questions: subQuestions,
      user_preference: {
        text: String(pref.text || '').trim(),
        failed_then_what: String(pref.if_method_fails_then_what || '').trim(),
        needs_alternative_from_kb: Boolean(pref.needs_alternative_from_kb),
      },
      required_info: required
        .map((item) => ({
          label: String(item && item.label ? item.label : '').trim(),
        }))
        .filter((item) => item.label),
    };
  }

  function deriveRetrievalIntent(query, probe) {
    const requiredLabels = Array.isArray(probe.required_info)
      ? probe.required_info.map((item) => item.label).filter(Boolean)
      : [];
    const pref = probe.user_preference || {};
    const answerDeterminingConditions = [];
    const answerIrrelevantContext = [];

    if (probe.answer_changes_if_reasons_or_conditions_removed) {
      if (probe.reason_or_condition_is_personal_context) {
        if (pref.text) answerIrrelevantContext.push(pref.text);
      } else if (pref.text) {
        answerDeterminingConditions.push(pref.text);
      }
    } else if (probe.reason_or_condition_is_personal_context && pref.text) {
      answerIrrelevantContext.push(pref.text);
    }

    const queryCore = requiredLabels[0] || probe.primary_goal || String(query || '').trim();
    const requiredCheckpoints = [...requiredLabels];

    const rewriteParts = [queryCore];
    if (requiredCheckpoints.length > 1) rewriteParts.push(requiredCheckpoints.slice(1).join(' / '));
    if (answerDeterminingConditions.length > 0) {
      rewriteParts.push(`条件:${answerDeterminingConditions.join(' / ')}`);
    }
    if (probe.governing_source_type) rewriteParts.push(`種別:${probe.governing_source_type}`);

    return {
      query_core: queryCore,
      answer_determining_conditions: answerDeterminingConditions,
      answer_irrelevant_context: answerIrrelevantContext,
      required_checkpoints: requiredCheckpoints,
      source_scope: probe.governing_source_type || '',
      rewrite_query: rewriteParts.filter(Boolean).join(' | '),
    };
  }

  function deriveSubQuestionRetrievalIntents(probe) {
    const subQuestions = Array.isArray(probe && probe.sub_questions) ? probe.sub_questions : [];
    if (subQuestions.length <= 1) return [];
    return subQuestions.map((item) => {
      const subProbe = {
        ...probe,
        primary_goal: item.label || item.query,
        required_info: [{ label: item.label || item.query }],
      };
      const intent = deriveRetrievalIntent(item.query, subProbe);
      return {
        label: item.label,
        query: item.query,
        retrieval_intent: intent,
      };
    });
  }

  function buildUserGoalShim(probe) {
    return {
      primary_need: probe.is_yes_no_question ? 'availability_check' : 'practical_planning',
      summary_ja: String(probe.primary_goal || '').trim(),
      answer_expectation: probe.is_yes_no_question ? 'yes_no_with_detail' : '',
    };
  }

  function buildIntentPromptHints(probe, retrievalIntent) {
    const hints = [];
    if (probe.primary_goal) hints.push(`primary_goal: ${probe.primary_goal}`);
    if (probe.user_preference && probe.user_preference.text) {
      hints.push(`user_preference: ${probe.user_preference.text}`);
    }
    if (retrievalIntent.required_checkpoints.length > 0) {
      hints.push(`required_checkpoints: ${retrievalIntent.required_checkpoints.join(' / ')}`);
    }
    if (
      probe.user_preference &&
      probe.user_preference.needs_alternative_from_kb &&
      !probe.reason_or_condition_is_personal_context &&
      probe.answer_changes_if_reasons_or_conditions_removed
    ) {
      hints.push('If the preferred option is unavailable, include facility-supported alternatives when grounded in evidence.');
    }
    if (probe.reason_or_condition_is_personal_context && !probe.answer_changes_if_reasons_or_conditions_removed) {
      hints.push('Do not treat personal context as an answer-changing facility condition.');
    }
    return hints;
  }

  function buildGenerationHandoff(query, probe, retrievalIntent, evidenceChunks, faqPartialContext = null) {
    const supportedPoints = [...(retrievalIntent.required_checkpoints || [])];
    const unsupportedRequestedPoints = [];
    const unsupportedItems = [];
    const inferenceBans = [
      'Do not use internal-source wording such as 記載 or 明記 in the final answer.',
      'Do not treat unsupported requested details as available, allowed, or confirmed.',
    ];
    const queryText = String(query || '');
    const evidenceText = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
      .map((chunk) => String((chunk && chunk.text) || ''))
      .join('\n');

    function addUnsupportedItem(label, escalationLabel = '') {
      const normalizedLabel = String(label || '').trim();
      const normalizedEscalationLabel = String(escalationLabel || normalizedLabel).trim();
      if (!normalizedLabel) return;
      unsupportedRequestedPoints.push(normalizedLabel);
      unsupportedItems.push({
        label: normalizedLabel,
        escalation_label: normalizedEscalationLabel || normalizedLabel,
      });
    }

    if (/床暖房/.test(queryText)) {
      const hasFloorHeatingEvidence = (evidenceChunks || []).some((chunk) =>
        String((chunk && chunk.text) || '').includes('床暖房'),
      );
      if (!hasFloorHeatingEvidence) addUnsupportedItem('床暖房の有無', '床暖房');
    }

    if (/(おすすめ|お勧め|ランチスポット|飲食店|レストラン|カフェ)/.test(queryText)) {
      const hasDiningEvidence = /(ランチ|飲食店|レストラン|カフェ|食事)/.test(evidenceText);
      if (!hasDiningEvidence) {
        supportedPoints.length = 0;
        addUnsupportedItem('おすすめの飲食店・ランチスポット情報', 'おすすめのランチスポット');
        inferenceBans.push(
          'Do not substitute convenience stores, supermarkets, or generic nearby facilities for requested restaurant or lunch recommendations.',
        );
        inferenceBans.push(
          'If recommendation evidence is absent, state that the requested recommendation is not confirmed rather than padding the answer with nearby non-restaurant facilities.',
        );
        inferenceBans.push(
          'When the requested recommendation itself is unsupported, do not list nearby convenience stores or shops as a partial answer.',
        );
      }
    }

    if (/飲酒/.test(queryText) && !/飲酒/.test(evidenceText)) {
      addUnsupportedItem('飲酒自体の可否', '飲酒の可否');
      inferenceBans.push('Do not infer drinking permission or prohibition unless drinking itself is explicitly addressed in evidence.');
    }

    if (/(騒音|騒ぐ)/.test(queryText) && !/騒音/.test(evidenceText)) {
      addUnsupportedItem('騒音を出してよいかどうか', '騒音の可否');
      inferenceBans.push(
        'Do not answer that noise is allowed merely because the evidence only mentions time-based restrictions on different activities.',
      );
    }

    if (/(騒音|騒ぐ)/.test(queryText)) {
      inferenceBans.push('Do not convert absence of an explicit prohibition into permission.');
      inferenceBans.push(
        'Do not treat restrictions on BBQ, sauna, or other different activities as direct permission for noise or nuisance behavior.',
      );
    }

    if (/鍵/.test(queryText) && /紛失/.test(queryText)) {
      supportedPoints.push('連絡先');
    }

    const partialFaq =
      faqPartialContext && typeof faqPartialContext === 'object'
        ? {
            faq_id: String(faqPartialContext.faq_id || '').trim(),
            answer: String(faqPartialContext.answer || '').trim(),
            merged_question_scope: Array.isArray(faqPartialContext.merged_question_scope)
              ? faqPartialContext.merged_question_scope.map((v) => String(v || '').trim()).filter(Boolean)
              : [],
            fit_gap_type: String(faqPartialContext.fit_gap_type || '').trim(),
            missing_focus_noun_phrases: Array.isArray(faqPartialContext.missing_focus_noun_phrases)
              ? faqPartialContext.missing_focus_noun_phrases.map((v) => String(v || '').trim()).filter(Boolean)
              : [],
          }
        : null;

    if (partialFaq && partialFaq.answer) {
      for (const phrase of partialFaq.missing_focus_noun_phrases) {
        addUnsupportedItem(`${phrase}の詳細`, phrase);
      }
      inferenceBans.push(
        'If generation_handoff_json.partial_faq_answer is present, you may use it only for the portion it directly covers. Do not extend it to unsupported requested items.',
      );
      if (partialFaq.missing_focus_noun_phrases.length > 0) {
        inferenceBans.push(
          'When partial_faq_answer exists together with missing_focus_noun_phrases, keep those missing items explicitly unconfirmed unless directly supported by evidence.',
        );
      }
    }

    return {
      question_scope: retrievalIntent.query_core || probe.primary_goal || queryText,
      supported_points: [...new Set(supportedPoints.filter(Boolean))],
      unsupported_items: unsupportedItems.filter(
        (item, idx, arr) => arr.findIndex((v) => v.label === item.label) === idx,
      ),
      unsupported_requested_points: [...new Set(unsupportedRequestedPoints.filter(Boolean))],
      irrelevant_context: [...new Set((retrievalIntent.answer_irrelevant_context || []).filter(Boolean))],
      inference_bans: [...new Set(inferenceBans.filter(Boolean))],
      partial_faq_answer: partialFaq && partialFaq.answer ? partialFaq.answer : '',
      partial_faq_scope: partialFaq ? partialFaq.merged_question_scope : [],
      partial_faq_id: partialFaq ? partialFaq.faq_id : '',
      partial_faq_fit_gap_type: partialFaq ? partialFaq.fit_gap_type : '',
      partial_faq_missing_focus_noun_phrases: partialFaq ? partialFaq.missing_focus_noun_phrases : [],
    };
  }

  function mergeSubQuestionHits(subQuestionHits) {
    const merged = [];
    const seen = new Set();
    for (const entry of Array.isArray(subQuestionHits) ? subQuestionHits : []) {
      for (const hit of Array.isArray(entry && entry.hits) ? entry.hits : []) {
        const chunkId = String(hit && hit.chunk_id ? hit.chunk_id : '').trim();
        if (!chunkId || seen.has(chunkId)) continue;
        seen.add(chunkId);
        merged.push(hit);
      }
    }
    return merged;
  }

  function mergeRetrievalIntent(baseIntent, subQuestionIntents) {
    const base = baseIntent && typeof baseIntent === 'object' ? baseIntent : {};
    const items = Array.isArray(subQuestionIntents) ? subQuestionIntents : [];
    if (items.length === 0) return base;
    const queryCore = base.query_core || items.map((item) => item.label).filter(Boolean).join(' / ');
    const requiredCheckpoints = [
      ...(Array.isArray(base.required_checkpoints) ? base.required_checkpoints : []),
      ...items.map((item) => item.label).filter(Boolean),
    ];
    const rewriteParts = items
      .map((item) => String(item && item.retrieval_intent && item.retrieval_intent.rewrite_query ? item.retrieval_intent.rewrite_query : '').trim())
      .filter(Boolean);
    return {
      ...base,
      query_core: queryCore,
      required_checkpoints: [...new Set(requiredCheckpoints)],
      rewrite_query: rewriteParts.length > 0 ? rewriteParts.join(' || ') : base.rewrite_query,
      sub_questions: items.map((item) => ({
        label: item.label,
        query: item.query,
        rewrite_query: item.retrieval_intent && item.retrieval_intent.rewrite_query
          ? item.retrieval_intent.rewrite_query
          : '',
      })),
    };
  }

  function buildEvidenceChunks(hits, indexPath) {
    const index = loadIndex(indexPath);
    const recordMap = new Map(index.records.map((r) => [r.chunk_id, r]));
    return (Array.isArray(hits) ? hits : [])
      .map((hit) => {
        const record = recordMap.get(hit.chunk_id);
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

  async function measureAsync(fn) {
    const startedAt = Date.now();
    const value = await fn();
    return { value, ms: Date.now() - startedAt };
  }

  async function buildRetrievalNormalization(query, history = []) {
    const normalizedHistory = (Array.isArray(history) ? history : [])
      .map((turn) => ({
        user: String((turn && turn.user) || '').trim(),
        assistant: String((turn && turn.assistant) || '').trim(),
      }))
      .filter((turn) => turn.user || turn.assistant);
    const heuristicTopicKeys = detectTopicKeys(query);

    const preRewriteStartedAt = Date.now();
    const preRewriteMachineMeta = rewritePolicyHelpers.inferPreRewriteMachineMeta(query, normalizedHistory);
    const preRewriteMachineMs = Date.now() - preRewriteStartedAt;

    const completenessStartedAt = Date.now();
    const queryCompleteness = await rewritePolicyHelpers.inferQueryCompleteness(
      query,
      normalizedHistory,
      preRewriteMachineMeta,
    );
    const queryCompletenessMs = Date.now() - completenessStartedAt;

    const rewriteScopeStartedAt = Date.now();
    const rewriteScope = await rewritePolicyHelpers.classifyRewriteScope(query, normalizedHistory);
    const rewriteScopeMs = Date.now() - rewriteScopeStartedAt;

    let normalizedQuery = String(query || '').trim();
    let rewritePlan = null;
    let clarifyPlan = null;

    if (rewriteScope.mode === 'followup') {
      const rewriteStartedAt = Date.now();
      rewritePlan = await rewritePolicyHelpers.buildContextualQueryPlan(query, normalizedHistory, {
        preRewriteMachineMeta,
      });
      rewritePlan.__timing_ms = Date.now() - rewriteStartedAt;
      normalizedQuery = String((rewritePlan.candidates && rewritePlan.candidates[0]) || normalizedQuery).trim();
    } else if (rewriteScope.mode === 'single_turn') {
      const rewriteStartedAt = Date.now();
      rewritePlan = await rewritePolicyHelpers.buildSingleTurnRewritePlan(query, { preRewriteMachineMeta });
      rewritePlan.__timing_ms = Date.now() - rewriteStartedAt;
      normalizedQuery = String((rewritePlan.candidates && rewritePlan.candidates[0]) || normalizedQuery).trim();
    } else if (rewriteScope.mode === 'clarify') {
      const clarifyStartedAt = Date.now();
      clarifyPlan = await rewritePolicyHelpers.buildClarifyFollowupPlan(query, normalizedHistory);
      if (clarifyPlan && Array.isArray(clarifyPlan.choices) && clarifyPlan.choices[0] && clarifyPlan.choices[0].query) {
        normalizedQuery = String(clarifyPlan.choices[0].query).trim();
      }
      if (clarifyPlan) clarifyPlan.__timing_ms = Date.now() - clarifyStartedAt;
    }

    return {
      normalized_query: normalizedQuery,
      heuristic_topic_keys: heuristicTopicKeys,
      pre_rewrite_machine: preRewriteMachineMeta,
      query_completeness: queryCompleteness,
      rewrite_scope: rewriteScope,
      followup_rewrite: rewritePlan && rewritePlan.rewrite ? rewritePlan.rewrite : null,
      rewrite_candidates: rewritePlan && Array.isArray(rewritePlan.candidates) ? rewritePlan.candidates : [],
      clarify_followup: clarifyPlan,
      phase_timing_ms: {
        pre_rewrite_machine_ms: preRewriteMachineMs,
        query_completeness_ms: queryCompletenessMs,
        rewrite_scope_ms: rewriteScopeMs,
        rewrite_plan_ms: rewritePlan && Number.isFinite(rewritePlan.__timing_ms) ? rewritePlan.__timing_ms : 0,
        clarify_plan_ms: clarifyPlan && Number.isFinite(clarifyPlan.__timing_ms) ? clarifyPlan.__timing_ms : 0,
        total_ms:
          preRewriteMachineMs +
          queryCompletenessMs +
          rewriteScopeMs +
          (rewritePlan && Number.isFinite(rewritePlan.__timing_ms) ? rewritePlan.__timing_ms : 0) +
          (clarifyPlan && Number.isFinite(clarifyPlan.__timing_ms) ? clarifyPlan.__timing_ms : 0),
      },
    };
  }

  async function generateFreeformAnswer({
    query,
    evidenceChunks,
    probe,
    retrievalIntent,
    debugReasoning,
    faqPartialContext = null,
  }) {
    const permissionSensitive = false;
    const systemPrompt = buildSystemPrompt({ permissionSensitive });
    const shim = buildUserGoalShim(probe);
    const generationHandoff = buildGenerationHandoff(query, probe, retrievalIntent, evidenceChunks, faqPartialContext);
    const userPrompt = buildUserPrompt(query, evidenceChunks, {
      permissionSensitive,
      permissionSensitiveReason: '',
      debugReasoning: debugReasoning === true,
      userGoalPrimaryNeed: shim.primary_need,
      userGoalSummaryJa: shim.summary_ja,
      userGoalAnswerExpectation: shim.answer_expectation,
      intentHintLines: buildIntentPromptHints(probe, retrievalIntent),
      generationHandoffJson: generationHandoff,
      conditionContractJson: null,
      coverageContractJson: null,
      coverageRetry: null,
      claimContractJson: null,
      resolutionContractJson: null,
      equipmentModeContractJson: null,
      itemCategoryResolutionJson: null,
      prohibitionContractJson: null,
    });
    const rawJson = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 900,
      model: process.env.ANSWER_MODEL || process.env.OPENAI_MODEL || 'gpt-4.1-mini',
    });
    return {
      raw_json: rawJson,
      generation_handoff: generationHandoff,
    };
  }

  function inferDecisionType(rawJson, answer, citations) {
    if (rawJson && typeof rawJson.decision_type === 'string' && rawJson.decision_type.trim()) {
      return rawJson.decision_type.trim();
    }
    if (rawJson && rawJson.escalation === true) {
      return 'escalation';
    }
    return 'answer';
  }

  function inferDecisionReasons(rawJson, decisionType) {
    if (rawJson && Array.isArray(rawJson.decision_reasons) && rawJson.decision_reasons.length > 0) {
      return rawJson.decision_reasons;
    }
    if (decisionType === 'answer') return ['isolated_flow_answer'];
    if (decisionType === 'clarification') return ['isolated_flow_clarification'];
    return ['isolated_flow_escalation'];
  }

  function shouldAllowFaqTier1({ probe, conditionalGate, faqPrecheck, faqDirectFitGate }) {
    if (!faqPrecheck || faqPrecheck.hit !== true) return false;
    if (!conditionalGate) return false;
    if (!faqDirectFitGate || faqDirectFitGate.direct_faq_fit !== true) return false;
    if (conditionalGate.should_block_base_faq_direct === true) {
      const derivedHit = String(faqPrecheck.match_layer || '').trim() === 'derived';
      if (!derivedHit) return false;
      if (conditionalGate.reason_or_condition_is_personal_context === true) return false;
    }
    if (!probe || typeof probe !== 'object') return true;
    if (probe.should_bypass_retrieval_and_escalate) return false;
    if (probe.domain_relevance === 'off_domain') return false;
    if (probe.request_mode && probe.request_mode !== 'facility_question') return false;
    if (probe.answer_changes_if_reasons_or_conditions_removed) return false;
    return true;
  }

  function shouldAttemptSemanticNormalizationGate(normalizationDebug) {
    const debug = normalizationDebug && typeof normalizationDebug === 'object' ? normalizationDebug : {};
    const pre = debug.pre_rewrite_machine && typeof debug.pre_rewrite_machine === 'object' ? debug.pre_rewrite_machine : {};
    const candidateSubjects = Array.isArray(pre.candidate_subjects) ? pre.candidate_subjects.filter(Boolean) : [];
    const subjectAnchor = String(pre.subject_anchor || '').trim();
    const heuristicKeys = Array.isArray(debug.heuristic_topic_keys) ? debug.heuristic_topic_keys.filter(Boolean) : [];
    const followupTopic = String(debug.followup_rewrite && debug.followup_rewrite.topic ? debug.followup_rewrite.topic : '').trim();
    return candidateSubjects.length > 0 && !subjectAnchor && heuristicKeys.length === 0 && !followupTopic;
  }

  function shouldAttemptHeuristicTopicAdjudicationGate(normalizationDebug) {
    const debug = normalizationDebug && typeof normalizationDebug === 'object' ? normalizationDebug : {};
    const heuristicKeys = Array.isArray(debug.heuristic_topic_keys) ? debug.heuristic_topic_keys.filter(Boolean) : [];
    return heuristicKeys.length > 0;
  }

  function buildFaqTier1Result({
    normalizedQuery,
    normalizationDebug,
    normalizationMs,
    semanticGateA,
    semanticGateAMs,
    heuristicTopicGateB,
    heuristicTopicGateBMs,
    modifierGateC,
    modifierGateCMs,
    rawConditionalGate,
    normalizedConditionalGate,
    conditionalGate,
    conditionalGateMs,
    faqPrecheck,
    faqPrecheckMs,
    faqDirectFitGate,
    faqDirectFitGateMs,
    options,
  }) {
    const answer = String((faqPrecheck && faqPrecheck.selected_answer) || '').trim();
    const result = {
      answer,
      citations: [],
      used_chunks: [],
      escalation: false,
      escalation_mode: 'none',
      answer_condition_type: '',
      support_strength_type: 'fixed_answer',
      support_assessment: 'faq_tier1',
      concrete_support: '',
      decision_type: 'answer',
      decision_reasons: ['faq_tier1_selector_1_hit'],
      safe_mode: true,
      kpi_summary: {
        accepted_on_first_pass: true,
        accepted_trial_step: 1,
        trial_count: 1,
        fallback_path: 'faq_tier1_selector_1',
      },
      debug_retrieval: {
        normalized_query: normalizedQuery,
        hits: [],
        heuristic_topic_keys: normalizationDebug.heuristic_topic_keys || [],
        pre_rewrite_machine: normalizationDebug.pre_rewrite_machine || null,
        query_completeness: normalizationDebug.query_completeness || null,
        rewrite_scope: normalizationDebug.rewrite_scope || null,
        followup_rewrite: normalizationDebug.followup_rewrite || null,
        clarify_followup: normalizationDebug.clarify_followup || null,
        retrieval_intent: null,
        retrieval_sub_questions: [],
        isolated_probe: null,
        faq_tier1: {
          semantic_gate_a: semanticGateA || null,
          heuristic_topic_gate_b: heuristicTopicGateB || null,
          modifier_gate_c: modifierGateC || null,
          conditional_gate: conditionalGate || null,
          conditional_gate_candidates: {
            raw: rawConditionalGate || null,
            normalized: normalizedConditionalGate || null,
          },
          precheck: faqPrecheck || null,
          direct_fit_gate: faqDirectFitGate || null,
          route: 'selector_1',
        },
        domain_gate: {
          bypassed: false,
          bypass_reason: 'none',
        },
      },
      phase_timing_ms: {
        parallel_normalization_and_probe_ms: Math.max(normalizationMs, conditionalGateMs),
        retrieval_normalization_ms: normalizationMs,
        retrieval_normalization_detail_ms: normalizationDebug.phase_timing_ms || null,
        natural_language_probe_ms: 0,
        faq_semantic_gate_a_ms: semanticGateAMs,
        faq_heuristic_topic_gate_b_ms: heuristicTopicGateBMs,
        faq_modifier_gate_c_ms: modifierGateCMs,
        faq_conditional_gate_ms: conditionalGateMs,
        faq_precheck_ms: faqPrecheckMs,
        faq_direct_fit_gate_ms: faqDirectFitGateMs,
        retrieval_ms: 0,
        answer_generation_ms: 0,
      },
    };

    if (options && options.debug === true) {
      result.debug_isolated_mainline = {
        probe_raw: null,
        answer_raw_json: {
          answer,
          citations: [],
          escalation: false,
          source: 'faq_tier1_selector_1',
        },
      };
    }

    return result;
  }

  async function runIsolatedMainlineFlow({ query, options = {}, addPhaseTiming = () => {} }) {
    const systemPrompt = NATURAL_LANGUAGE_PROBE_SYSTEM_PROMPT;
    const conversationMeta =
      options.conversation_meta && typeof options.conversation_meta === 'object' ? options.conversation_meta : {};
    const history = Array.isArray(conversationMeta.history) ? conversationMeta.history : [];

    const earlyStageStartedAt = Date.now();
    const [
      { value: normalizationDebug, ms: normalizationMs },
      { value: rawConditionalGate, ms: rawConditionalGateMs },
    ] = await Promise.all([
      measureAsync(() => buildRetrievalNormalization(query, history)),
      measureAsync(() =>
        runConditionalGateProbe({
          query,
          history,
          callOpenAIForJson,
          model: process.env.ANSWER_MODEL || process.env.OPENAI_MODEL || 'gpt-4.1-mini',
        })
      ),
    ]);
    addPhaseTiming('pre_rewrite_machine', earlyStageStartedAt);
    addPhaseTiming('query_completeness', earlyStageStartedAt);
    addPhaseTiming('rewrite_scope', earlyStageStartedAt);
    addPhaseTiming('faq_conditional_gate', earlyStageStartedAt);
    const normalizedQuery = String(normalizationDebug && normalizationDebug.normalized_query ? normalizationDebug.normalized_query : '').trim() || String(query || '').trim();
    const semanticGateStartedAt = Date.now();
    let semanticGateA = null;
    let semanticGateAMs = 0;
    let heuristicTopicGateB = null;
    let heuristicTopicGateBMs = 0;
    let faqPrecheckOverrideKeys = null;
    let faqPrecheckOverrideSource = '';
    let heuristicTopicGateBModifierKeys = [];
    let normalizedConditionalGate = null;
    let normalizedConditionalGateMs = 0;
    let faqDirectFitGate = null;
    let faqDirectFitGateMs = 0;
    let modifierGateC = null;
    let modifierGateCMs = 0;
    const candidateSubjects =
      normalizationDebug &&
      normalizationDebug.pre_rewrite_machine &&
      Array.isArray(normalizationDebug.pre_rewrite_machine.candidate_subjects)
        ? normalizationDebug.pre_rewrite_machine.candidate_subjects
        : [];
    const allowedCanonicalTopics = loadFaqCatalog().items
      .filter((item) => String(item && item.conditional_mode ? item.conditional_mode : '').trim() === 'normal')
      .flatMap((item) => (Array.isArray(item.query_topic_keys) ? item.query_topic_keys : []))
      .map((key) => String(key || '').trim())
      .filter(Boolean);
    if (shouldAttemptHeuristicTopicAdjudicationGate(normalizationDebug)) {
      const measuredHeuristicTopicGate = await measureAsync(() =>
        runHeuristicTopicAdjudicationGate({
          query,
          heuristic_topic_keys: normalizationDebug.heuristic_topic_keys || [],
          candidate_subjects: candidateSubjects,
          allowed_canonical_topics: allowedCanonicalTopics,
          allowed_modifier_keys: ['child', 'eleven_plus', 'large_dog', 'non_dog_pet', 'tattoo', 'commercial', 'per_person', 'per_night', 'fee', 'food', 'capacity'],
          callOpenAIForJsonImpl: callOpenAIForJson,
        }),
      );
      heuristicTopicGateB = measuredHeuristicTopicGate.value;
      heuristicTopicGateBMs = measuredHeuristicTopicGate.ms;
      heuristicTopicGateBModifierKeys =
        heuristicTopicGateB && Array.isArray(heuristicTopicGateB.modifier_keys)
          ? [...new Set(heuristicTopicGateB.modifier_keys.map((v) => String(v || '').trim()).filter(Boolean))]
          : [];
      if (
        heuristicTopicGateB &&
        ['accept', 'replace', 'keep_main_and_add_modifier'].includes(String(heuristicTopicGateB.action || '').trim()) &&
        Array.isArray(heuristicTopicGateB.resolved_topic_keys) &&
        heuristicTopicGateB.resolved_topic_keys.length > 0
      ) {
        faqPrecheckOverrideKeys = [...heuristicTopicGateB.resolved_topic_keys];
        faqPrecheckOverrideSource = 'heuristic_topic_gate_b';
        normalizationDebug.promoted_main_topic_keys = faqPrecheckOverrideKeys;
        normalizationDebug.main_topic_promotion = {
          source: faqPrecheckOverrideSource,
          heuristic_topic_keys: normalizationDebug.heuristic_topic_keys || [],
          candidate_subjects: candidateSubjects,
          promoted_keys: faqPrecheckOverrideKeys,
          promoted_modifier_keys: heuristicTopicGateBModifierKeys,
        };
      } else if (heuristicTopicGateB && String(heuristicTopicGateB.action || '').trim() === 'reject') {
        const exactCatalogFallbackKeys = buildExactCatalogMainTopicFallback({
          heuristicTopicKeys: normalizationDebug.heuristic_topic_keys || [],
          allowedCanonicalTopics,
        });
        faqPrecheckOverrideKeys = exactCatalogFallbackKeys;
        faqPrecheckOverrideSource = exactCatalogFallbackKeys.length > 0
          ? 'heuristic_exact_catalog_fallback'
          : 'heuristic_topic_gate_b_reject';
        normalizationDebug.promoted_main_topic_keys = faqPrecheckOverrideKeys;
        normalizationDebug.main_topic_promotion = {
          source: faqPrecheckOverrideSource,
          heuristic_topic_keys: normalizationDebug.heuristic_topic_keys || [],
          candidate_subjects: candidateSubjects,
          promoted_keys: exactCatalogFallbackKeys,
        };
      }
    }
    if (shouldAttemptSemanticNormalizationGate(normalizationDebug)) {
      const canonicalTopicCandidates = buildSemanticNormalizationCandidates(candidateSubjects);
      const measuredSemanticGate = await measureAsync(() =>
        runSemanticNormalizationGate({
          query,
          candidate_subjects: candidateSubjects,
          canonical_topic_candidates: canonicalTopicCandidates,
          callOpenAIForJsonImpl: callOpenAIForJson,
        }),
      );
      semanticGateA = measuredSemanticGate.value;
      semanticGateAMs = measuredSemanticGate.ms;
      if (
        semanticGateA &&
        semanticGateA.semantic_normalization_safe === true &&
        String(semanticGateA.normalized_topic_candidate || '').trim() &&
        (!faqPrecheckOverrideKeys || faqPrecheckOverrideSource === 'heuristic_topic_gate_b_reject')
      ) {
        const promotedTopic = String(semanticGateA.normalized_topic_candidate || '').trim();
        faqPrecheckOverrideKeys = [promotedTopic];
        faqPrecheckOverrideSource = 'semantic_gate_a';
        normalizationDebug.promoted_main_topic_keys = faqPrecheckOverrideKeys;
        normalizationDebug.main_topic_promotion = {
          source: faqPrecheckOverrideSource,
          candidate_subjects: candidateSubjects,
          promoted_keys: faqPrecheckOverrideKeys,
        };
      }
    }
    addPhaseTiming('faq_semantic_gate', semanticGateStartedAt);
    const modifierGateStartedAt = Date.now();
    const measuredModifierGate = await measureAsync(() =>
      runAudienceModifierGate({
        query,
        candidate_subjects: candidateSubjects,
        callOpenAIForJsonImpl: callOpenAIForJson,
      }),
    );
    modifierGateC = measuredModifierGate.value;
    modifierGateCMs = measuredModifierGate.ms;
    addPhaseTiming('faq_modifier_gate', modifierGateStartedAt);
    const conditionalGate = rawConditionalGate;
    const conditionalGateMs = rawConditionalGateMs;
    const faqModifierKeys = [
      ...heuristicTopicGateBModifierKeys,
      ...(Array.isArray(modifierGateC && modifierGateC.audience_modifiers) ? modifierGateC.audience_modifiers : []),
      ...(Array.isArray(modifierGateC && modifierGateC.subject_modifiers) ? modifierGateC.subject_modifiers : []),
    ];
    const faqPrecheckStartedAt = Date.now();
    const faqPrecheck = runFaqTopicPrecheck({
      debug_retrieval: normalizationDebug,
      governing_source_type: '',
      domain_relevance: '',
      catalog_path: options.faq_catalog_path || '',
      override_main_topic_keys: faqPrecheckOverrideKeys,
      override_main_topic_source: faqPrecheckOverrideSource,
      condition_topic: conditionalGate && conditionalGate.condition_topic ? conditionalGate.condition_topic : '',
      modifier_keys: faqModifierKeys,
    });
    const faqPrecheckMs = Date.now() - faqPrecheckStartedAt;
    addPhaseTiming('faq_precheck', faqPrecheckStartedAt);
    if (faqPrecheck && faqPrecheck.hit === true) {
      const measuredFaqDirectFitGate = await measureAsync(() =>
        runFaqDirectAnswerFitGate({
          query,
          faq_id: faqPrecheck.selected_faq_id,
          merged_question_scope:
            Array.isArray(faqPrecheck.selected_record && faqPrecheck.selected_record.merged_question_scope)
              ? faqPrecheck.selected_record.merged_question_scope
              : [],
          answer: faqPrecheck.selected_answer,
          match_layer: faqPrecheck.match_layer,
          condition_topic: faqPrecheck.condition_topic,
          audience_modifiers:
            Array.isArray(modifierGateC && modifierGateC.audience_modifiers) ? modifierGateC.audience_modifiers : [],
          subject_modifiers:
            Array.isArray(modifierGateC && modifierGateC.subject_modifiers) ? modifierGateC.subject_modifiers : [],
          callOpenAIForJsonImpl: callOpenAIForJson,
        }),
      );
      faqDirectFitGate = measuredFaqDirectFitGate.value;
      faqDirectFitGateMs = measuredFaqDirectFitGate.ms;
    }

    const faqPartialContext =
      faqPrecheck &&
      faqPrecheck.hit === true &&
      faqDirectFitGate &&
      faqDirectFitGate.direct_faq_fit === false &&
      String(faqPrecheck.selected_answer || '').trim()
        ? {
            faq_id: String(faqPrecheck.selected_faq_id || '').trim(),
            answer: String(faqPrecheck.selected_answer || '').trim(),
            merged_question_scope:
              Array.isArray(faqPrecheck.selected_record && faqPrecheck.selected_record.merged_question_scope)
                ? faqPrecheck.selected_record.merged_question_scope
                : [],
            fit_gap_type: String(faqDirectFitGate.fit_gap_type || '').trim(),
            missing_focus_noun_phrases: Array.isArray(faqDirectFitGate.missing_focus_noun_phrases)
              ? faqDirectFitGate.missing_focus_noun_phrases
              : [],
          }
        : null;

    if (!options.disable_faq_tier1_selector_1 && shouldAllowFaqTier1({ probe: null, conditionalGate, faqPrecheck, faqDirectFitGate })) {
      return buildFaqTier1Result({
        normalizedQuery,
        normalizationDebug,
        normalizationMs,
        semanticGateA,
        semanticGateAMs,
        heuristicTopicGateB,
        heuristicTopicGateBMs,
        modifierGateC,
        modifierGateCMs,
        rawConditionalGate,
        normalizedConditionalGate,
        conditionalGate,
        conditionalGateMs,
        faqPrecheck,
        faqPrecheckMs,
        faqDirectFitGate,
        faqDirectFitGateMs,
        options,
      });
    }

    const probeStartedAt = Date.now();
    const { value: probeRaw, ms: probeMs } = await measureAsync(() =>
      callOpenAIForJson({ systemPrompt, userPrompt: `Query: ${query}` })
    );
    addPhaseTiming('natural_language_probe', probeStartedAt);
    const probe = minimalProbeShape(probeRaw);
    const retrievalIntent = deriveRetrievalIntent(normalizedQuery, probe);
    const subQuestionIntents = deriveSubQuestionRetrievalIntents(probe);
    const domainBypass = shouldBypassFromProbe(probe);

    if (domainBypass) {
      const bypassResult = buildDomainBypassResult(probe);
      const result = {
        ...bypassResult,
        debug_retrieval: {
          normalized_query: normalizedQuery,
          hits: [],
          heuristic_topic_keys: normalizationDebug.heuristic_topic_keys || [],
          pre_rewrite_machine: normalizationDebug.pre_rewrite_machine || null,
          query_completeness: normalizationDebug.query_completeness || null,
          rewrite_scope: normalizationDebug.rewrite_scope || null,
          followup_rewrite: normalizationDebug.followup_rewrite || null,
          clarify_followup: normalizationDebug.clarify_followup || null,
          retrieval_intent: retrievalIntent,
          retrieval_sub_questions: subQuestionIntents,
          isolated_probe: probe,
          faq_tier1: {
            semantic_gate_a: semanticGateA || null,
            heuristic_topic_gate_b: heuristicTopicGateB || null,
            modifier_gate_c: modifierGateC || null,
            conditional_gate: conditionalGate || null,
          conditional_gate_candidates: {
            raw: rawConditionalGate || null,
            normalized: normalizedConditionalGate || null,
          },
          precheck: faqPrecheck || null,
          direct_fit_gate: faqDirectFitGate || null,
          route: 'bypassed_to_domain_gate',
        },
          domain_gate: {
            bypassed: true,
            bypass_reason: inferBypassReason(probe),
          },
        },
        phase_timing_ms: {
          parallel_normalization_and_probe_ms: Math.max(normalizationMs, conditionalGateMs),
          retrieval_normalization_ms: normalizationMs,
          retrieval_normalization_detail_ms: normalizationDebug.phase_timing_ms || null,
          natural_language_probe_ms: probeMs,
          faq_semantic_gate_a_ms: semanticGateAMs,
          faq_heuristic_topic_gate_b_ms: heuristicTopicGateBMs,
          faq_modifier_gate_c_ms: modifierGateCMs,
          faq_conditional_gate_ms: conditionalGateMs,
          faq_precheck_ms: faqPrecheckMs,
          faq_direct_fit_gate_ms: faqDirectFitGateMs,
          retrieval_ms: 0,
          answer_generation_ms: 0,
        },
      };
      if (options && options.debug === true) {
        result.debug_isolated_mainline = {
          probe_raw: probeRaw,
          answer_raw_json: {
            answer: bypassResult.answer,
            citations: [],
            escalation: true,
            escalation_mode: 'full_contact',
            reasoning_note: `Bypassed before retrieval due to ${inferBypassReason(probe)}.`,
            support_assessment: 'explicit',
          },
        };
      }
      return result;
    }

    const retrievalStartedAt = Date.now();
    let hits;
    let retrievalSubQuestions = [];
    if (subQuestionIntents.length > 1) {
      retrievalSubQuestions = await Promise.all(
        subQuestionIntents.map(async (item) => {
          const subHits = await retrieve(item.retrieval_intent.rewrite_query, {
            topK: Number(options.topK || 5),
            prefetchN: options.prefetchN,
            prefetchNRule: options.prefetchNRule,
            vecThreshold: options.vecThreshold,
            indexPath: options.indexPath,
            snippetLength: options.snippetLength,
          });
          return {
            label: item.label,
            query: item.query,
            retrieval_intent: item.retrieval_intent,
            hits: subHits,
          };
        }),
      );
      hits = mergeSubQuestionHits(retrievalSubQuestions);
    } else {
      hits = await retrieve(retrievalIntent.rewrite_query, {
        topK: Number(options.topK || 5),
        prefetchN: options.prefetchN,
        prefetchNRule: options.prefetchNRule,
        vecThreshold: options.vecThreshold,
        indexPath: options.indexPath,
        snippetLength: options.snippetLength,
      });
    }
    addPhaseTiming('retrieval', retrievalStartedAt);
    const evidenceChunks = buildEvidenceChunks(hits, options.indexPath);
    const mergedRetrievalIntent = mergeRetrievalIntent(retrievalIntent, subQuestionIntents);

    const generationStartedAt = Date.now();
    const generationOutput = await generateFreeformAnswer({
      query: normalizedQuery,
      evidenceChunks,
      probe,
      retrievalIntent: mergedRetrievalIntent,
      debugReasoning: options && options.debug === true,
      faqPartialContext,
    });
    addPhaseTiming('answer_generation', generationStartedAt);
    const rawJson =
      generationOutput && generationOutput.raw_json && typeof generationOutput.raw_json === 'object'
        ? generationOutput.raw_json
        : {};
    const generationHandoff =
      generationOutput && generationOutput.generation_handoff && typeof generationOutput.generation_handoff === 'object'
        ? generationOutput.generation_handoff
        : null;

    const citations = Array.isArray(rawJson && rawJson.citations)
      ? [...new Set(rawJson.citations.map((v) => String(v || '').trim()).filter(Boolean))]
      : [];
    const usedChunks = citations.length > 0
      ? evidenceChunks.filter((chunk) => citations.includes(String(chunk.chunk_id || '').trim()))
      : evidenceChunks;
    const answer = String((rawJson && rawJson.answer) || '').trim();
    const decisionType = inferDecisionType(rawJson, answer, citations);
    const decisionReasons = inferDecisionReasons(rawJson, decisionType);

    const result = {
      answer,
      citations,
      used_chunks: usedChunks,
      escalation: Boolean(rawJson && rawJson.escalation === true),
      escalation_mode: String((rawJson && rawJson.escalation_mode) || 'none'),
      answer_condition_type: String((rawJson && rawJson.answer_condition_type) || ''),
      support_strength_type: String((rawJson && rawJson.support_strength_type) || ''),
      support_assessment: String((rawJson && rawJson.support_assessment) || ''),
      concrete_support: String((rawJson && rawJson.concrete_support) || ''),
      decision_type: decisionType,
      decision_reasons: decisionReasons,
      safe_mode: true,
      kpi_summary: {
        accepted_on_first_pass: true,
        accepted_trial_step: 1,
        trial_count: 1,
        fallback_path: 'isolated_mainline',
      },
      debug_retrieval: {
        normalized_query: normalizedQuery,
        hits,
        heuristic_topic_keys: normalizationDebug.heuristic_topic_keys || [],
        pre_rewrite_machine: normalizationDebug.pre_rewrite_machine || null,
        query_completeness: normalizationDebug.query_completeness || null,
        rewrite_scope: normalizationDebug.rewrite_scope || null,
        followup_rewrite: normalizationDebug.followup_rewrite || null,
        clarify_followup: normalizationDebug.clarify_followup || null,
        retrieval_intent: mergedRetrievalIntent,
        retrieval_sub_questions: retrievalSubQuestions,
        isolated_probe: probe,
        generation_handoff: generationHandoff,
        faq_tier1: {
          semantic_gate_a: semanticGateA || null,
          heuristic_topic_gate_b: heuristicTopicGateB || null,
          modifier_gate_c: modifierGateC || null,
          conditional_gate: conditionalGate || null,
          conditional_gate_candidates: {
            raw: rawConditionalGate || null,
            normalized: normalizedConditionalGate || null,
          },
          precheck: faqPrecheck || null,
          direct_fit_gate: faqDirectFitGate || null,
          route: 'miss_or_blocked_to_tier2',
        },
        domain_gate: {
          bypassed: false,
          bypass_reason: 'none',
        },
      },
      phase_timing_ms: {
        parallel_normalization_and_probe_ms: Math.max(normalizationMs, probeMs, conditionalGateMs),
        retrieval_normalization_ms: normalizationMs,
        retrieval_normalization_detail_ms: normalizationDebug.phase_timing_ms || null,
        natural_language_probe_ms: probeMs,
        faq_semantic_gate_a_ms: semanticGateAMs,
        faq_heuristic_topic_gate_b_ms: heuristicTopicGateBMs,
        faq_modifier_gate_c_ms: modifierGateCMs,
        faq_conditional_gate_ms: conditionalGateMs,
        faq_precheck_ms: faqPrecheckMs,
        faq_direct_fit_gate_ms: faqDirectFitGateMs,
      },
    };

    if (options && options.debug === true) {
      result.debug_isolated_mainline = {
        probe_raw: probeRaw,
        answer_raw_json: rawJson,
      };
    }

    return result;
  }

  return {
    runIsolatedMainlineFlow,
  };
}

module.exports = {
  createIsolatedMainlineFlowHelpers,
};
