function createPermissionDecisionLayerHelpers({
  classifyPermissionRisk,
  normalizePermissionSensitiveQuery,
  enablePermissionSpeculative,
  permissionClassifierMode,
}) {
  async function resolvePermissionRiskLayer({
    normalizedQuery,
    conversationHistory,
    preRewriteMachineMeta,
    options,
    testMode,
    isSubcall,
    isPermissionSeekingUserQuery,
    isMultiQuestion,
    classifyRewriteScope,
    addPhaseTiming,
  }) {
    const shouldParallelizePreChecks =
      !isSubcall &&
      !isPermissionSeekingUserQuery(normalizedQuery) &&
      !isMultiQuestion(normalizedQuery);
    const hasForcedPermissionRisk =
      options && options.__forced_permission_risk && typeof options.__forced_permission_risk === 'object';
    const speculativePermissionEnabled =
      enablePermissionSpeculative &&
      !isSubcall &&
      !(options && options.__disable_permission_speculative) &&
      !hasForcedPermissionRisk;

    let prefetchedRewriteScope = null;
    let permissionRisk = hasForcedPermissionRisk
      ? options.__forced_permission_risk
      : { permission_sensitive: false, reason: '' };
    let permissionRiskPromise = null;
    const buildPermissionRiskPromise = () =>
      (async () => {
        const startedAt = Date.now();
        const result = await classifyPermissionRisk(normalizedQuery, conversationHistory, {
          testMode,
          mode: permissionClassifierMode,
          classifierContext: {
            inferred_subject_anchor: String(preRewriteMachineMeta && preRewriteMachineMeta.subject_anchor ? preRewriteMachineMeta.subject_anchor : ''),
            inferred_subject_reason: String(preRewriteMachineMeta && preRewriteMachineMeta.reason ? preRewriteMachineMeta.reason : ''),
            inferred_subject_confidence:
              preRewriteMachineMeta && Number.isFinite(Number(preRewriteMachineMeta.confidence))
                ? Number(preRewriteMachineMeta.confidence)
                : null,
            last_turn:
              Array.isArray(conversationHistory) && conversationHistory.length > 0
                ? conversationHistory[conversationHistory.length - 1]
                : null,
          },
        });
        addPhaseTiming('permission_risk', startedAt);
        return result;
      })();

    if (!isSubcall && !hasForcedPermissionRisk) {
      if (speculativePermissionEnabled) {
        permissionRiskPromise = buildPermissionRiskPromise();
        if (shouldParallelizePreChecks) {
          const rewriteScopePromise = (async () => {
            const startedAt = Date.now();
            const result = await classifyRewriteScope(normalizedQuery, conversationHistory, { testMode });
            addPhaseTiming('rewrite_scope', startedAt);
            return result;
          })();
          prefetchedRewriteScope = await rewriteScopePromise;
        }
      } else if (shouldParallelizePreChecks) {
        const permissionPromise = (async () => {
          const startedAt = Date.now();
          const result = await classifyPermissionRisk(normalizedQuery, conversationHistory, {
            testMode,
            mode: permissionClassifierMode,
            classifierContext: {
              inferred_subject_anchor: String(preRewriteMachineMeta && preRewriteMachineMeta.subject_anchor ? preRewriteMachineMeta.subject_anchor : ''),
              inferred_subject_reason: String(preRewriteMachineMeta && preRewriteMachineMeta.reason ? preRewriteMachineMeta.reason : ''),
              inferred_subject_confidence:
                preRewriteMachineMeta && Number.isFinite(Number(preRewriteMachineMeta.confidence))
                  ? Number(preRewriteMachineMeta.confidence)
                  : null,
              last_turn:
                Array.isArray(conversationHistory) && conversationHistory.length > 0
                  ? conversationHistory[conversationHistory.length - 1]
                  : null,
            },
          });
          addPhaseTiming('permission_risk', startedAt);
          return result;
        })();
        const rewriteScopePromise = (async () => {
          const startedAt = Date.now();
          const result = await classifyRewriteScope(normalizedQuery, conversationHistory, { testMode });
          addPhaseTiming('rewrite_scope', startedAt);
          return result;
        })();
        [permissionRisk, prefetchedRewriteScope] = await Promise.all([permissionPromise, rewriteScopePromise]);
      } else {
        permissionRisk = await (async () => {
          const startedAt = Date.now();
          const result = await classifyPermissionRisk(normalizedQuery, conversationHistory, {
            testMode,
            mode: permissionClassifierMode,
            classifierContext: {
              inferred_subject_anchor: String(preRewriteMachineMeta && preRewriteMachineMeta.subject_anchor ? preRewriteMachineMeta.subject_anchor : ''),
              inferred_subject_reason: String(preRewriteMachineMeta && preRewriteMachineMeta.reason ? preRewriteMachineMeta.reason : ''),
              inferred_subject_confidence:
                preRewriteMachineMeta && Number.isFinite(Number(preRewriteMachineMeta.confidence))
                  ? Number(preRewriteMachineMeta.confidence)
                  : null,
              last_turn:
                Array.isArray(conversationHistory) && conversationHistory.length > 0
                  ? conversationHistory[conversationHistory.length - 1]
                  : null,
            },
          });
          addPhaseTiming('permission_risk', startedAt);
          return result;
        })();
      }
    }

    const permissionSensitiveNormalizedQuery =
      permissionRisk && permissionRisk.permission_sensitive === true
        ? normalizePermissionSensitiveQuery(normalizedQuery)
        : normalizedQuery;

    return {
      shouldParallelizePreChecks,
      hasForcedPermissionRisk,
      speculativePermissionEnabled,
      prefetchedRewriteScope,
      permissionRisk,
      permissionRiskPromise,
      permissionSensitiveNormalizedQuery,
    };
  }

  async function applySpeculativePermissionReroute({
    permissionRiskPromise,
    permissionRisk,
    finalResult,
    q,
    options,
    answerQuery,
    fullDebug,
    respond,
  }) {
    if (!permissionRiskPromise) {
      return { handled: false, permissionRisk, finalResult };
    }

    let resolvedPermissionRisk = null;
    try {
      resolvedPermissionRisk = await permissionRiskPromise;
    } catch (_error) {
      resolvedPermissionRisk = permissionRisk;
    }
    if (resolvedPermissionRisk && typeof resolvedPermissionRisk === 'object') {
      permissionRisk = resolvedPermissionRisk;
    }

    const shouldSwitchToPermissionSensitive =
      permissionRisk &&
      permissionRisk.permission_sensitive === true;
    if (!shouldSwitchToPermissionSensitive) {
      return { handled: false, permissionRisk, finalResult };
    }

    const discardedDecisionReasons = Array.isArray(finalResult && finalResult.decision_reasons)
      ? finalResult.decision_reasons.map((v) => String(v || ''))
      : [];
    const hasProhibitionGroundedAnswer =
      String(finalResult && finalResult.decision_type ? finalResult.decision_type : '') === 'answer' &&
      discardedDecisionReasons.includes('prohibition_evidence_first') &&
      discardedDecisionReasons.includes('grounded_answer');
    if (hasProhibitionGroundedAnswer) {
      if (fullDebug && finalResult && typeof finalResult === 'object') {
        finalResult.debug_permission_speculative = {
          applied: true,
          switched_to_permission_sensitive: false,
          switch_reason: 'prohibition_grounded_answer_preserved',
          resolved_permission_risk: permissionRisk,
        };
      }
      return { handled: false, permissionRisk, finalResult };
    }

    const discardedResult = finalResult;
    finalResult = await answerQuery(q, {
      ...options,
      __forced_permission_risk: permissionRisk,
      __disable_permission_speculative: true,
      __internal_reroute: true,
    });
    if (fullDebug && finalResult && typeof finalResult === 'object') {
      finalResult.debug_permission_speculative = {
        applied: true,
        switched_to_permission_sensitive: true,
        switch_reason: 'permission_sensitive_true',
        discarded_decision_type: String(discardedResult && discardedResult.decision_type ? discardedResult.decision_type : ''),
        discarded_decision_reasons:
          Array.isArray(discardedResult && discardedResult.decision_reasons) ? discardedResult.decision_reasons : [],
        resolved_permission_risk: permissionRisk,
      };
    }

    return { handled: true, permissionRisk, finalResult, response: respond(finalResult) };
  }

  return {
    resolvePermissionRiskLayer,
    applySpeculativePermissionReroute,
  };
}

module.exports = {
  createPermissionDecisionLayerHelpers,
};
