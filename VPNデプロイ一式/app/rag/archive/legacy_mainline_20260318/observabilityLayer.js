function createObservabilityLayerHelpers() {
  function extractSubQueryLabel(subQuery) {
    const raw = String(subQuery || '').trim();
    if (!raw) return '';
    const noPunc = raw.replace(/[？?。！!]/g, '').trim();
    if (!noPunc) return '';
    const trimmed = noPunc
      .replace(/^それって/u, '')
      .replace(/^それは/u, '')
      .replace(/^では/u, '')
      .replace(/^じゃあ/u, '')
      .replace(/^あと/u, '')
      .trim();
    const head = trimmed.split(/[、,\s]/)[0] || trimmed;
    const normalized = String(head || '')
      .replace(/(は|が|を|に|で|の|って|とは)$/u, '')
      .trim();
    return normalized || trimmed;
  }

  function buildPartialMultiQuestionResult(observedMultiSubResults, buildTier3Fixed) {
    const rows = Array.isArray(observedMultiSubResults) ? observedMultiSubResults : [];
    if (rows.length === 0) return null;

    const answeredRows = rows.filter(({ subResult }) => {
      const decisionType = String(subResult && subResult.decision_type ? subResult.decision_type : '');
      const answer = String(subResult && subResult.answer ? subResult.answer : '').trim();
      return decisionType === 'answer' && answer.length > 0;
    });
    if (answeredRows.length === 0) {
      return buildTier3Fixed(['multi_question_retry_all_failed']);
    }

    const unansweredRows = rows.filter(({ subResult }) => {
      const decisionType = String(subResult && subResult.decision_type ? subResult.decision_type : '');
      return decisionType !== 'answer';
    });

    const answeredLines = answeredRows
      .map(({ subResult }) => String(subResult && subResult.answer ? subResult.answer : '').trim())
      .filter(Boolean);

    const citations = [
      ...new Set(
        answeredRows
          .flatMap(({ subResult }) =>
            Array.isArray(subResult && subResult.citations) ? subResult.citations : []
          )
          .map((id) => String(id || '').trim())
          .filter(Boolean)
      ),
    ];
    if (citations.length === 0) {
      return buildTier3Fixed(['multi_question_retry_partial_no_citation']);
    }

    const usedChunks = [];
    const seenChunkIds = new Set();
    for (const { subResult } of answeredRows) {
      const chunks = Array.isArray(subResult && subResult.used_chunks) ? subResult.used_chunks : [];
      for (const chunk of chunks) {
        const id = String(chunk && chunk.chunk_id ? chunk.chunk_id : '').trim();
        if (!id || seenChunkIds.has(id)) continue;
        seenChunkIds.add(id);
        usedChunks.push(chunk);
      }
    }

    const unresolvedLabels = [
      ...new Set(
        unansweredRows
          .map(({ subQuery }) => extractSubQueryLabel(subQuery))
          .filter(Boolean)
      ),
    ];
    const unresolvedText =
      unresolvedLabels.length > 0
        ? `なお、${unresolvedLabels.join('・')}については個別確認が必要です。`
        : 'なお、一部ご質問は個別確認が必要です。';

    const tier3 = buildTier3Fixed(['multi_question_partial_unresolved']);
    const answer = `${answeredLines.join('\n')}\n${unresolvedText}\n\n${tier3.answer}`.trim();
    return {
      answer,
      citations,
      escalation: true,
      escalation_mode: 'partial_answer_with_contact',
      used_chunks: usedChunks,
      decision_type: 'answer',
      decision_reasons: ['grounded_answer', 'multi_question_partial_answer', 'multi_question_partial_unresolved'],
      safe_mode: true,
    };
  }

  function normalizeForConsistency(value) {
    return String(value || '')
      .replace(/\s+/g, '')
      .toLowerCase()
      .trim();
  }

  function isEntityConsistent(entityLabel, targetText) {
    const label = normalizeForConsistency(entityLabel);
    const target = normalizeForConsistency(targetText);
    if (!label || !target) return false;
    return target.includes(label) || label.includes(target);
  }

  function applyPostProcessingAndDebug({
    finalResult,
    usedMultiQuestionPath,
    observedMultiSubResults,
    observedMultiSubQueries,
    buildMultiQuestionAudit,
    buildMultiQuestionRetryFixed,
    enableSearchFirstBypass,
    enforceClarificationRequiresEvidence,
    buildTier3Fixed,
    fixedTier3Message,
    testMode,
    mockDebugRetrieval,
    fullDebug,
    latestPermissionSensitiveDebug,
    permissionRisk,
    buildPreprocessIr,
    q,
    retrievalDebug,
    permissionSensitiveNormalizedQuery,
    contextualQueryPlan,
    preRewriteMachineMeta,
    queryCompleteness,
    topK,
    options,
    contextualQueryCandidates,
    dualHypothesisCandidates,
    normalizedQuery,
    buildConditionContractFromEvidence,
    traceTopKIds,
    evidenceDebugTrials,
    latestPromptInputContract,
    phaseTimingMs,
    queryStartedAt,
    multiQuestionDebug,
    permissionRiskPromise,
    p3PreDecisionFired,
    p3PreDecisionType,
    p3PreDecisionReason,
    intentLayerDebug,
    resolvedIndexPath,
    embedderMeta,
    serverRuntime,
    answererPath,
    includeTiming,
    evidenceTrialCount,
    conditionalEnrichmentApplied,
    entityResolution,
    entityResolutionScope,
    queryAnalysisShadow,
  }) {
    let localResult = finalResult;
    let multiQuestionAudit = null;

    if (usedMultiQuestionPath && localResult && localResult.decision_type === 'escalation') {
      const partialResult = buildPartialMultiQuestionResult(observedMultiSubResults, buildTier3Fixed);
      localResult = partialResult || buildTier3Fixed(['multi_question_retry_all_failed']);
    }

    if (!enableSearchFirstBypass) {
      localResult = enforceClarificationRequiresEvidence(localResult);
    }

    if (!enableSearchFirstBypass &&
        localResult.decision_type === 'escalation' &&
        (!localResult.answer || localResult.answer !== fixedTier3Message)) {
      localResult = buildTier3Fixed(localResult.decision_reasons);
    }

    if (usedMultiQuestionPath) {
      const effectiveSubResults =
        Array.isArray(observedMultiSubResults) && observedMultiSubResults.length > 0
          ? observedMultiSubResults
          : Array.isArray(observedMultiSubQueries)
          ? observedMultiSubQueries.map((subQuery) => ({
              subQuery,
              subResult: {
                decision_type: '',
                decision_reasons: [],
                citations: [],
              },
            }))
          : [];
      multiQuestionAudit = buildMultiQuestionAudit(effectiveSubResults, localResult);
      localResult.multi_question_debug = multiQuestionAudit;
    }

    if (testMode && mockDebugRetrieval) {
      localResult.debug_retrieval = {
        ...(localResult.debug_retrieval && typeof localResult.debug_retrieval === 'object'
          ? localResult.debug_retrieval
          : {}),
        topK: mockDebugRetrieval.topK,
        hits: mockDebugRetrieval.hits,
      };
    }
    if (fullDebug) {
      if (
        permissionRisk &&
        permissionRisk.permission_sensitive === true &&
        latestPermissionSensitiveDebug &&
        typeof latestPermissionSensitiveDebug === 'object'
      ) {
        localResult.debug_permission_sensitive = latestPermissionSensitiveDebug;
      }
      const preprocessIr = buildPreprocessIr({
        query: q,
        selectedQueryForRetrieval:
          retrievalDebug && typeof retrievalDebug.normalized_query === 'string'
            ? retrievalDebug.normalized_query
            : permissionSensitiveNormalizedQuery,
        contextualQueryPlan,
        preRewriteMachineMeta,
        queryCompleteness,
        permissionRisk,
      });
      localResult.debug_retrieval = {
        ...(localResult.debug_retrieval && typeof localResult.debug_retrieval === 'object'
          ? localResult.debug_retrieval
          : {}),
        ...(retrievalDebug && typeof retrievalDebug === 'object' ? retrievalDebug : {}),
        topK,
        vecThreshold: options.vecThreshold == null ? null : Number(options.vecThreshold),
        original_query: q,
        contextual_query_candidates: Array.isArray(contextualQueryCandidates) ? contextualQueryCandidates : [normalizedQuery],
        dual_hypothesis_candidates: Array.isArray(dualHypothesisCandidates) ? dualHypothesisCandidates : [],
        permission_risk: permissionRisk && typeof permissionRisk === 'object' ? permissionRisk : null,
        query_analysis_shadow:
          queryAnalysisShadow && typeof queryAnalysisShadow === 'object' ? queryAnalysisShadow : null,
        pre_rewrite_machine:
          preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null,
        query_completeness:
          queryCompleteness && typeof queryCompleteness === 'object' ? queryCompleteness : null,
        entity_resolution:
          entityResolution && typeof entityResolution === 'object' ? entityResolution : null,
        preprocess_ir: preprocessIr,
        condition_contract:
          !permissionRisk || permissionRisk.permission_sensitive !== true
            ? buildConditionContractFromEvidence({
                query: String(
                  (retrievalDebug && typeof retrievalDebug.normalized_query === 'string'
                    ? retrievalDebug.normalized_query
                    : normalizedQuery || q) || ''
                ),
                evidenceChunks: Array.isArray(localResult.used_chunks) ? localResult.used_chunks : [],
              })
            : null,
        intent_layer: intentLayerDebug && typeof intentLayerDebug === 'object' ? intentLayerDebug : null,
        followup_rewrite: contextualQueryPlan && typeof contextualQueryPlan.rewrite === 'object' ? contextualQueryPlan.rewrite : null,
        single_turn_rewrite:
          contextualQueryPlan && typeof contextualQueryPlan.single_turn_rewrite === 'object'
            ? contextualQueryPlan.single_turn_rewrite
            : null,
        clarify_followup:
          contextualQueryPlan && typeof contextualQueryPlan.clarify_followup === 'object'
            ? contextualQueryPlan.clarify_followup
            : null,
        rewrite_scope:
          contextualQueryPlan && typeof contextualQueryPlan.rewrite_scope === 'object'
            ? contextualQueryPlan.rewrite_scope
            : null,
        indexPath: resolvedIndexPath,
        embedder: {
          provider: embedderMeta.provider,
          model: embedderMeta.model,
          dim: embedderMeta.dim,
        },
        runtime: {
          cwd: String(serverRuntime.cwd || process.cwd()),
          app_js: String(serverRuntime.app_js || ''),
          answerer_js: String(answererPath || ''),
        },
        hits:
          retrievalDebug && Array.isArray(retrievalDebug.hits)
            ? retrievalDebug.hits
            : Array.isArray(localResult.debug_retrieval && localResult.debug_retrieval.hits)
            ? localResult.debug_retrieval.hits
            : [],
        evidence_chunk_ids: Array.isArray(localResult.used_chunks)
          ? localResult.used_chunks.map((chunk) => String(chunk && chunk.chunk_id ? chunk.chunk_id : '')).filter(Boolean)
          : [],
        candidate_chunk_ids: Array.isArray(traceTopKIds) ? traceTopKIds : [],
        evidence_trials: Array.isArray(evidenceDebugTrials) ? evidenceDebugTrials : [],
        prompt_input_contract_latest: latestPromptInputContract,
        phase_timing_ms: {
          ...phaseTimingMs,
          total: Math.max(0, Date.now() - queryStartedAt),
        },
      };
      if (multiQuestionDebug && typeof multiQuestionDebug === 'object') {
        localResult.debug_multi_question = multiQuestionDebug;
      }
      if (permissionRiskPromise) {
        localResult.debug_permission_speculative = {
          applied: true,
          switched_to_permission_sensitive: false,
          switch_reason:
            permissionRisk && permissionRisk.permission_sensitive === true ? 'permission_sensitive_true_but_not_switched' : 'permission_sensitive_false',
          resolved_permission_risk: permissionRisk && typeof permissionRisk === 'object' ? permissionRisk : null,
        };
      }
      localResult.trace = {
        decision_type: String(localResult.decision_type || ''),
        used_chunk_ids: Array.isArray(localResult.used_chunks)
          ? localResult.used_chunks.map((chunk) => String(chunk && chunk.chunk_id ? chunk.chunk_id : '')).filter(Boolean)
          : [],
        topK_ids: traceTopKIds,
        reasons: Array.isArray(localResult.decision_reasons) ? localResult.decision_reasons : [],
        p3_pre_decision_fired: Boolean(p3PreDecisionFired),
        p3_pre_decision_type: p3PreDecisionType,
        p3_pre_decision_reason: p3PreDecisionReason,
        intent_layer_applied: Boolean(intentLayerDebug && typeof intentLayerDebug === 'object'),
        query_analysis_shadow_enabled: Boolean(queryAnalysisShadow && queryAnalysisShadow.enabled === true),
      };
      if (multiQuestionDebug && typeof multiQuestionDebug === 'object') {
        localResult.trace.multi_question = {
          subqueries: Array.isArray(multiQuestionDebug.subqueries) ? multiQuestionDebug.subqueries : [],
          merge_applied: Boolean(multiQuestionDebug.merge_applied),
          merge_reason: String(multiQuestionDebug.merge_reason || ''),
        };
      }
      if (multiQuestionAudit && typeof multiQuestionAudit === 'object') {
        localResult.trace.multi_question_debug = multiQuestionAudit;
      }
    }

    if (includeTiming) {
      localResult.phase_timing_ms = {
        ...phaseTimingMs,
        total: Math.max(0, Date.now() - queryStartedAt),
      };
    }

    const decisionType = String(localResult && localResult.decision_type ? localResult.decision_type : '');
    const decisionReasons = Array.isArray(localResult && localResult.decision_reasons)
      ? localResult.decision_reasons.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    const trialCount = Number.isFinite(Number(evidenceTrialCount)) ? Number(evidenceTrialCount) : 0;
    const acceptedTrialStep = decisionType === 'answer' && trialCount > 0 ? trialCount : null;
    const fallbackPath =
      decisionType === 'answer'
        ? conditionalEnrichmentApplied
          ? 'conditional_enrichment'
          : 'none'
        : decisionType === 'deny'
        ? 'deny'
        : decisionType === 'escalation'
        ? 'escalation'
        : 'none';

    const completeness =
      queryCompleteness && typeof queryCompleteness === 'object' ? queryCompleteness : null;
    const preprocess =
      preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null;
    const retrievalTop1 =
      retrievalDebug && Array.isArray(retrievalDebug.hits) && retrievalDebug.hits[0]
        ? retrievalDebug.hits[0]
        : null;
    const retrievalOk = Boolean(retrievalTop1 && String(retrievalTop1.chunk_id || '').trim());
    const understood =
      !(completeness && completeness.needs_context_fill === true) ||
      Boolean(preprocess && String(preprocess.subject_anchor || '').trim());
    const entitySnapshot = entityResolution && typeof entityResolution === 'object' ? entityResolution : null;
    const entityLocked = Boolean(entitySnapshot && entitySnapshot.locked === true);
    const entityLabel = String(entitySnapshot && entitySnapshot.entity_target_label ? entitySnapshot.entity_target_label : '');
    const claimMainTarget = String(
      latestPromptInputContract &&
        latestPromptInputContract.claim_contract_json &&
        typeof latestPromptInputContract.claim_contract_json === 'object' &&
        latestPromptInputContract.claim_contract_json.main_target
        ? latestPromptInputContract.claim_contract_json.main_target
        : ''
    );
    const claimMainTargetSource = String(
      latestPromptInputContract &&
        latestPromptInputContract.claim_contract_json &&
        typeof latestPromptInputContract.claim_contract_json === 'object' &&
        latestPromptInputContract.claim_contract_json.main_target_source
        ? latestPromptInputContract.claim_contract_json.main_target_source
        : 'fallback_empty'
    );
    const generationQuery = String(
      latestPromptInputContract && latestPromptInputContract.generation_query
        ? latestPromptInputContract.generation_query
        : ''
    );
    const retrievalQuery = String(
      retrievalDebug && typeof retrievalDebug.normalized_query === 'string'
        ? retrievalDebug.normalized_query
        : ''
    );
    const entityVsClaimConsistent = isEntityConsistent(entityLabel, claimMainTarget);
    const entityVsGenerationConsistent = isEntityConsistent(entityLabel, generationQuery);
    const entityVsRetrievalConsistent = isEntityConsistent(entityLabel, retrievalQuery);
    const hasValidationFailure = decisionReasons.some((reason) =>
      /(constraint|support|scope|coverage|claim_contract|resolution_contract)/.test(reason)
    );

    localResult.kpi_summary = {
      accepted_on_first_pass: decisionType === 'answer' && trialCount === 1,
      accepted_trial_step: acceptedTrialStep,
      trial_count: trialCount,
      fallback_path: fallbackPath,
    };
    localResult.entity_resolution_vs_claim_consistent = entityVsClaimConsistent;
    localResult.entity_resolution_vs_generation_consistent = entityVsGenerationConsistent;
    localResult.entity_resolution_vs_retrieval_consistent = entityVsRetrievalConsistent;
    localResult.claim_contract_main_target = claimMainTarget;
    localResult.claim_contract_main_target_source = claimMainTargetSource;
    localResult.entity_resolution_lock_reason = String(
      entitySnapshot && entitySnapshot.lock_reason ? entitySnapshot.lock_reason : 'no_anchor'
    );
    if (entityResolutionScope) {
      localResult.entity_resolution_scope = String(entityResolutionScope);
    }
    localResult.failure_breakdown = {
      query_understanding: {
        ok: Boolean(understood),
        reason: understood ? 'ok' : 'needs_context_fill_without_anchor',
        evidence: {
          query_completeness_needs_context_fill: Boolean(completeness && completeness.needs_context_fill === true),
          query_completeness_missing_slots: Array.isArray(completeness && completeness.missing_slots)
            ? completeness.missing_slots
            : [],
          subject_anchor: String(preprocess && preprocess.subject_anchor ? preprocess.subject_anchor : ''),
        },
      },
      entity_resolution: {
        ok: entityLocked,
        reason: entityLocked ? 'locked' : 'unlocked_or_not_available',
        evidence: entitySnapshot || null,
      },
      retrieval: {
        ok: retrievalOk,
        reason: retrievalOk ? 'topk_hit' : 'no_retrieval_hit',
        evidence: retrievalTop1
          ? {
              top1_chunk_id: String(retrievalTop1.chunk_id || ''),
              top1_score: Number.isFinite(Number(retrievalTop1.finalScore))
                ? Number(retrievalTop1.finalScore)
                : null,
            }
          : null,
      },
      generation: {
        ok: decisionType === 'answer',
        reason: decisionType === 'answer' ? 'answered' : decisionReasons[0] || 'not_answered',
        evidence: {
          answer_condition_type: String(localResult && localResult.answer_condition_type ? localResult.answer_condition_type : ''),
          support_strength_type: String(localResult && localResult.support_strength_type ? localResult.support_strength_type : ''),
        },
      },
      validation_guard: {
        ok: !hasValidationFailure,
        reason: hasValidationFailure
          ? decisionReasons.find((reason) => /(constraint|support|scope|coverage|claim_contract|resolution_contract)/.test(reason)) || 'validation_or_guard_failure'
          : 'ok',
        evidence: {
          decision_reasons: decisionReasons,
          accepted_citations: Array.isArray(localResult && localResult.citations) ? localResult.citations : [],
        },
      },
      final_decision: {
        decision_type: decisionType,
        decision_reasons: decisionReasons,
      },
    };
    localResult.failure_breakdown.entity_consistency = {
      entity_resolution_vs_claim_consistent: entityVsClaimConsistent,
      entity_resolution_vs_generation_consistent: entityVsGenerationConsistent,
      entity_resolution_vs_retrieval_consistent: entityVsRetrievalConsistent,
      claim_contract_main_target_source: claimMainTargetSource,
      entity_resolution_scope: entityResolutionScope || '',
    };

    if (fullDebug) {
      localResult.debug_retrieval = {
        ...(localResult.debug_retrieval && typeof localResult.debug_retrieval === 'object'
          ? localResult.debug_retrieval
          : {}),
        entity_resolution_vs_claim_consistent: entityVsClaimConsistent,
        entity_resolution_vs_generation_consistent: entityVsGenerationConsistent,
        entity_resolution_vs_retrieval_consistent: entityVsRetrievalConsistent,
        claim_contract_main_target: claimMainTarget,
        claim_contract_main_target_source: claimMainTargetSource,
        entity_resolution_scope: entityResolutionScope || '',
        query_analysis_shadow:
          queryAnalysisShadow && typeof queryAnalysisShadow === 'object' ? queryAnalysisShadow : null,
      };
      localResult.trace = {
        ...(localResult.trace && typeof localResult.trace === 'object' ? localResult.trace : {}),
        entity_resolution_vs_claim_consistent: entityVsClaimConsistent,
        entity_resolution_vs_generation_consistent: entityVsGenerationConsistent,
        entity_resolution_vs_retrieval_consistent: entityVsRetrievalConsistent,
        claim_contract_main_target: claimMainTarget,
        claim_contract_main_target_source: claimMainTargetSource,
        entity_resolution_scope: entityResolutionScope || '',
        query_analysis_shadow_enabled: Boolean(queryAnalysisShadow && queryAnalysisShadow.enabled === true),
      };
    }

    return localResult;
  }

  return {
    applyPostProcessingAndDebug,
  };
}

module.exports = {
  createObservabilityLayerHelpers,
};
