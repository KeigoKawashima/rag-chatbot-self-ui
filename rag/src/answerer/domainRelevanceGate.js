function normalizeText(value) {
  return String(value || '').trim();
}

function shouldBypassFromProbe(probe) {
  const requestMode = normalizeText(probe && probe.request_mode);
  const domainRelevance = normalizeText(probe && probe.domain_relevance);
  if (probe && probe.should_bypass_retrieval_and_escalate === true) return true;
  if (domainRelevance === 'off_domain') return true;
  return [
    'task_execution',
    'general_knowledge',
    'off_domain_consultation',
    'system_internal_logic_question',
  ].includes(requestMode);
}

function inferBypassReason(probe) {
  const explicit = normalizeText(probe && probe.bypass_reason);
  if (explicit && explicit !== 'none') return explicit;
  const requestMode = normalizeText(probe && probe.request_mode);
  if (requestMode === 'task_execution') return 'off_domain_task_execution';
  if (requestMode === 'general_knowledge') return 'off_domain_general_knowledge';
  if (requestMode === 'off_domain_consultation') return 'off_domain_consultation';
  if (requestMode === 'system_internal_logic_question') return 'system_internal_logic_question';
  return 'off_domain_other';
}

function buildBypassAnswer(probe) {
  const reason = inferBypassReason(probe);
  if (reason === 'system_internal_logic_question') {
    return 'このチャットでは施設やご滞在に関するご質問のみ承っており、システム内部の仕様やロジックに関するご案内は行っていません。';
  }
  return 'このチャットでは施設やご滞在に関するご質問のみ承っています。';
}

function buildDomainBypassResult(probe) {
  const bypassReason = inferBypassReason(probe);
  return {
    answer: buildBypassAnswer(probe),
    citations: [],
    used_chunks: [],
    escalation: true,
    escalation_mode: 'full_contact',
    answer_condition_type: 'universal',
    support_strength_type: 'strict',
    support_assessment: 'explicit',
    concrete_support: '',
    decision_type: 'escalation',
    decision_reasons: ['probe_domain_bypass', bypassReason],
    safe_mode: true,
    contact_policy: 'not_needed',
    kpi_summary: {
      accepted_on_first_pass: true,
      accepted_trial_step: 1,
      trial_count: 1,
      fallback_path: 'probe_domain_bypass',
    },
  };
}

module.exports = {
  shouldBypassFromProbe,
  inferBypassReason,
  buildDomainBypassResult,
};
