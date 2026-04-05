function createEntityQueryLayerHelpers({
  classifyRewriteScope,
  buildContextualQueryPlan,
  buildSingleTurnRewritePlan,
  buildClarifyFollowupPlan,
  buildDualHypothesisCandidates,
  isComparisonChoiceQuery,
  enableSearchFirstSimplifiedTier2,
}) {
  async function resolveContextualQueryLayer({
    normalizedQuery,
    permissionSensitiveNormalizedQuery,
    queryCompleteness,
    preRewriteMachineMeta,
    conversationHistory,
    options,
    testMode,
    isSubcall,
    prefetchedRewriteScope,
    permissionSensitive,
    addPhaseTiming,
  }) {
    let contextualQueryPlan = {
      candidates: [permissionSensitiveNormalizedQuery],
      rewrite: null,
      single_turn_rewrite: null,
      rewrite_scope: null,
      clarify_followup: null,
    };

    if (!isSubcall) {
      const rewriteScope = prefetchedRewriteScope
        ? prefetchedRewriteScope
        : await (async () => {
            const startedAt = Date.now();
            const result = await classifyRewriteScope(normalizedQuery, conversationHistory, { testMode });
            addPhaseTiming('rewrite_scope', startedAt);
            return result;
          })();
      const hasHistoryForFollowup = Array.isArray(conversationHistory) && conversationHistory.length > 0;
      if (queryCompleteness && queryCompleteness.needs_context_fill === true) {
        if (!hasHistoryForFollowup) {
          rewriteScope.mode = 'none';
          rewriteScope.reason = 'クエリが不完全文で履歴補完が必要だが会話履歴がないため、補完を行わない。';
        } else if (rewriteScope.mode === 'none') {
          rewriteScope.mode = 'followup';
          rewriteScope.reason = '欠損スロット（主語等）の補完が必要なため follow-up rewrite を行う。';
        }
      }
      if (queryCompleteness && queryCompleteness.is_complete === true && !hasHistoryForFollowup && rewriteScope.mode === 'followup') {
        rewriteScope.mode = 'none';
        rewriteScope.reason = 'クエリ単体で完結しており履歴補完が不要なため follow-up rewrite を行わない。';
      }
      if (rewriteScope.mode === 'followup' && (!Array.isArray(conversationHistory) || conversationHistory.length === 0)) {
        rewriteScope.mode = 'none';
        rewriteScope.reason = '会話履歴がないため follow-up rewrite を行わず、通常検索にフォールバック。';
      }
      if (rewriteScope.mode === 'followup') {
        const followUpPlan = await (async () => {
          const startedAt = Date.now();
          const result = await buildContextualQueryPlan(normalizedQuery, conversationHistory, {
            testMode,
            preRewriteMachineMeta,
          });
          addPhaseTiming('followup_rewrite', startedAt);
          return result;
        })();
        contextualQueryPlan = { ...followUpPlan, single_turn_rewrite: null, rewrite_scope: rewriteScope, clarify_followup: null };
      } else if (rewriteScope.mode === 'single_turn') {
        const singleTurnPlan = await (async () => {
          const startedAt = Date.now();
          const result = await buildSingleTurnRewritePlan(normalizedQuery, {
            testMode,
            preRewriteMachineMeta,
          });
          addPhaseTiming('single_turn_rewrite', startedAt);
          return result;
        })();
        contextualQueryPlan = {
          candidates: singleTurnPlan.candidates,
          rewrite: null,
          single_turn_rewrite: singleTurnPlan.rewrite,
          rewrite_scope: rewriteScope,
          clarify_followup: null,
        };
      } else if (rewriteScope.mode === 'clarify') {
        const clarifyFollowup = await (async () => {
          const startedAt = Date.now();
          const result = await buildClarifyFollowupPlan(normalizedQuery, conversationHistory, { testMode });
          addPhaseTiming('clarify_followup', startedAt);
          return result;
        })();
        contextualQueryPlan = {
          candidates: [permissionSensitiveNormalizedQuery],
          rewrite: null,
          single_turn_rewrite: null,
          rewrite_scope: rewriteScope,
          clarify_followup: clarifyFollowup,
        };
      } else {
        contextualQueryPlan = {
          candidates: [permissionSensitiveNormalizedQuery],
          rewrite: null,
          single_turn_rewrite: null,
          rewrite_scope: rewriteScope,
          clarify_followup: null,
        };
      }
    }

    const contextualQueryCandidates =
      Array.isArray(options && options.__contextual_query_candidates) && options.__contextual_query_candidates.length > 0
        ? options.__contextual_query_candidates
        : Array.isArray(contextualQueryPlan.candidates) && contextualQueryPlan.candidates.length > 0
        ? contextualQueryPlan.candidates
        : [permissionSensitiveNormalizedQuery];
    const dualHypothesisCandidates = !isSubcall
      ? buildDualHypothesisCandidates({
          query: permissionSensitiveNormalizedQuery,
          baseCandidates: contextualQueryCandidates,
          preRewriteMachineMeta,
          queryCompleteness,
          conversationHistory,
        })
      : contextualQueryCandidates;
    const enableSearchFirstBypass =
      enableSearchFirstSimplifiedTier2 &&
      !permissionSensitive &&
      !isComparisonChoiceQuery(permissionSensitiveNormalizedQuery);

    return {
      contextualQueryPlan,
      contextualQueryCandidates,
      dualHypothesisCandidates,
      enableSearchFirstBypass,
    };
  }

  return {
    resolveContextualQueryLayer,
  };
}

module.exports = {
  createEntityQueryLayerHelpers,
};

