const { resolveIndexPath } = require('../retriever/retriever.js');
const { createGuardLaneHelpers } = require('./guardLane.js');
const { createIsolatedMainlineFlowHelpers } = require('./isolatedMainlineFlow.js');
const { createIsolatedResultFinalizerHelpers } = require('./isolatedResultFinalizer.js');
const { sanitizeAnswerText } = require('./mainlineAnswerFormatting.js');
const { buildTier3Fixed } = require('./mainlineFallbacks.js');
const { callOpenAIForJson } = require('./openaiJsonClient.js');

const { applyGuardLane } = createGuardLaneHelpers({
  callOpenAIForJson,
  sanitizeAnswerText,
});

const { runIsolatedMainlineFlow } = createIsolatedMainlineFlowHelpers({
  callOpenAIForJson,
});

const { finalizeIsolatedResult } = createIsolatedResultFinalizerHelpers({
  buildTier3Fixed,
  sanitizeAnswerText,
});

async function answerQuery(query, options = {}) {
  const queryStartedAt = Date.now();
  const q = String(query || '').trim();
  if (!q) {
    throw new Error('query is required');
  }

  const fullDebug = options && options.debug === true;
  const resolvedIndexPath = resolveIndexPath(options.indexPath);
  const facilityContext =
    options.facility_context && typeof options.facility_context === 'object' ? options.facility_context : {};
  const conversationMeta =
    options.conversation_meta && typeof options.conversation_meta === 'object' ? options.conversation_meta : {};
  const incomingStreak = Number(conversationMeta.clarification_streak || 0);
  const isSubcall = Boolean(options.__subcall || options.__internal_reroute);

  const isolatedResult = await runIsolatedMainlineFlow({
    query: q,
    options: {
      ...options,
      indexPath: resolvedIndexPath,
    },
    addPhaseTiming: () => {},
  });

  let finalResult = isolatedResult && typeof isolatedResult === 'object' ? { ...isolatedResult } : {};
  if (typeof finalResult.answer === 'string' && String(finalResult.answer).trim()) {
    const guardLaneStartedAt = Date.now();
    const guardLane = await applyGuardLane({
      query: q,
      answer: finalResult.answer,
      evidenceChunks: Array.isArray(finalResult.used_chunks) ? finalResult.used_chunks : [],
    });
    if (String(guardLane && guardLane.answer ? guardLane.answer : '').trim()) {
      finalResult.answer = String(guardLane.answer || '').trim();
    }
    finalResult.phase_timing_ms = {
      ...(finalResult.phase_timing_ms && typeof finalResult.phase_timing_ms === 'object'
        ? finalResult.phase_timing_ms
        : {}),
      guard_lane: Math.max(0, Date.now() - guardLaneStartedAt),
      total_mainline_ms: Math.max(0, Date.now() - queryStartedAt),
    };
    if (fullDebug) {
      finalResult.debug_guard_lane = guardLane;
    }
  } else {
    finalResult.phase_timing_ms = {
      ...(finalResult.phase_timing_ms && typeof finalResult.phase_timing_ms === 'object'
        ? finalResult.phase_timing_ms
        : {}),
      guard_lane: 0,
      total_mainline_ms: Math.max(0, Date.now() - queryStartedAt),
    };
  }

  finalResult = finalizeIsolatedResult(finalResult, {
    supportEmail: String(facilityContext.support_email || '').trim(),
    incomingStreak,
    isSubcall,
  });

  finalResult.debug_retrieval = {
    ...(finalResult.debug_retrieval && typeof finalResult.debug_retrieval === 'object'
      ? finalResult.debug_retrieval
      : {}),
    flow_version: 'v3_1_faq_tier1_multichance_mainline',
    mainline_mode: 'isolated_v3_1_mainline',
    index_path: resolvedIndexPath,
  };

  if (fullDebug && finalResult && finalResult.debug_guard_lane && typeof finalResult.debug_guard_lane === 'object') {
    finalResult.debug_guard_lane.finalized_answer = String(finalResult.answer || '').trim();
  }

  return finalResult;
}

module.exports = {
  answerQuery,
};
