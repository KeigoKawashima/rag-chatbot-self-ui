function buildTier3Fixed(reasons = ['tier3_fixed_fallback']) {
  return {
    answer: 'この場では確認できません。',
    citations: [],
    escalation: true,
    escalation_mode: 'full_contact',
    used_chunks: [],
    decision_type: 'escalation',
    decision_reasons: Array.isArray(reasons) && reasons.length > 0 ? reasons : ['tier3_fixed_fallback'],
    safe_mode: true,
  };
}

module.exports = {
  buildTier3Fixed,
};
