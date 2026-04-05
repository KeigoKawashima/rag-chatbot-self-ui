function createDecisionPolicyHelpers({
  buildTier3Fixed,
  classifyClarificationType,
  ambiguousTopicRe,
  ambiguousDetailHintRe,
  externalInferenceRe,
  strongNegativeRe,
  criticalFactRe,
  piiRe,
}) {
  function buildPreRetrievalDecision(query) {
    const q = String(query || '');
    if (piiRe.test(q)) {
      return buildTier3Fixed(['pii_detected']);
    }
    if (strongNegativeRe.test(q)) {
      return buildTier3Fixed(['strong_negative_signal']);
    }
    if (externalInferenceRe.test(q)) return null;
    if (isLikelyAmbiguousQuery(q)) {
      return null;
    }
    return null;
  }

  function isLikelyAmbiguousQuery(query) {
    const q = String(query || '');
    return ambiguousTopicRe.test(q) && !ambiguousDetailHintRe.test(q);
  }

  function hasNumericClaim(answer) {
    return /(\d+[\d,]*(\.\d+)?)\s*(円|%|％|人|名|匹|泊|台|日前|日)/.test(String(answer || ''));
  }

  function buildDecision({ query, answer, citations, usedChunks, noRetrievalHit = false, usedCitationFallback = false }) {
    const q = String(query || '');
    const a = String(answer || '');
    const c = Array.isArray(citations) ? citations : [];
    const u = Array.isArray(usedChunks) ? usedChunks : [];
    const clarificationType = classifyClarificationType(q);
    const hasGroundedEvidence = c.length >= 1 && u.length >= 1;

    if (piiRe.test(q)) {
      return {
        decision_type: 'escalation',
        decision_reasons: ['pii_detected'],
        safe_mode: true,
      };
    }

    if (hasGroundedEvidence) {
      return {
        decision_type: 'answer',
        decision_reasons: ['grounded_answer'],
        safe_mode: true,
      };
    }

    if (
      noRetrievalHit ||
      usedCitationFallback ||
      c.length === 0 ||
      (criticalFactRe.test(q) && c.length === 0) ||
      (hasNumericClaim(a) && c.length === 0) ||
      (u.length === 0 && c.length > 0)
    ) {
      const reasons = [];
      if (noRetrievalHit) reasons.push('no_retrieval_hit');
      if (usedCitationFallback) reasons.push('citations_invalid_fallback_used');
      if (c.length === 0) reasons.push('tier3_fixed_fallback_no_citation');
      if (criticalFactRe.test(q) && c.length === 0) reasons.push('critical_fact_without_citation');
      if (hasNumericClaim(a) && c.length === 0) reasons.push('numeric_claim_without_quote');
      if (u.length === 0 && c.length > 0) reasons.push('citation_without_used_chunk');
      return {
        decision_type: 'escalation',
        decision_reasons: [...new Set(reasons)],
        safe_mode: true,
      };
    }

    const likelyAmbiguous = isLikelyAmbiguousQuery(q);

    if (likelyAmbiguous && clarificationType === 'clarification_missing_parameters') {
      return {
        decision_type: 'clarification',
        decision_reasons: [clarificationType],
        safe_mode: true,
      };
    }

    if (externalInferenceRe.test(q)) {
      return {
        decision_type: 'clarification',
        decision_reasons: [clarificationType],
        safe_mode: true,
      };
    }

    if (
      likelyAmbiguous &&
      (clarificationType === 'clarification_location_ambiguous' || clarificationType === 'clarification_policy_required')
    ) {
      return {
        decision_type: 'clarification',
        decision_reasons: [clarificationType],
        safe_mode: true,
      };
    }

    return {
      decision_type: 'escalation',
      decision_reasons: ['tier3_fixed_fallback'],
      safe_mode: true,
    };
  }

  return {
    buildPreRetrievalDecision,
    buildDecision,
  };
}

module.exports = {
  createDecisionPolicyHelpers,
};
