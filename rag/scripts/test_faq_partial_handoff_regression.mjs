import { createIsolatedMainlineFlowHelpers } from '../src/answerer/isolatedMainlineFlow.js';
import path from 'node:path';

function buildConditionalResponse() {
  return {
    reason_or_condition_is_personal_context: false,
    answer_changes_if_reasons_or_conditions_removed: false,
    conditional_confidence: 'high',
    condition_scope: 'none',
    condition_topic: '',
    should_block_base_faq_direct: false,
    reasoning_brief: '通常質問',
  };
}

function buildProbeResponse() {
  return {
    primary_goal: 'プロジェクター・スクリーン・音響設備の有無を確認すること',
    is_yes_no_question: true,
    has_reason_or_condition: false,
    reason_or_condition_is_personal_context: false,
    answer_changes_if_reasons_or_conditions_removed: false,
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    request_mode: 'facility_question',
    should_bypass_retrieval_and_escalate: false,
    bypass_reason: 'none',
    shared_context: '',
    needs_subject_inheritance: false,
    sub_questions: [],
    user_preference: { text: '', if_method_fails_then_what: '', needs_alternative_from_kb: false },
    required_info: [
      { label: 'プロジェクターの有無' },
      { label: 'スクリーンの有無' },
      { label: '音響設備の有無' },
    ],
    reasoning_brief: '通常質問',
  };
}

function buildHeuristicTopicGateResponse() {
  return {
    action: 'accept',
    resolved_topic_keys: ['projector'],
    reasoning_brief: 'projector として採用してよい。',
  };
}

function buildModifierResponse() {
  return {
    audience_modifiers: [],
    subject_modifiers: [],
    reasoning_brief: 'no_modifier',
  };
}

function buildFaqDirectFitGateResponse() {
  return {
    direct_faq_fit: false,
    fit_gap_type: 'missing_subpart',
    missing_focus_noun_phrases: ['音響設備'],
    reasoning_brief: 'プロジェクターとスクリーンはFAQで答えられるが、音響設備はFAQ文面にない。',
  };
}

function buildAnswerResponse() {
  return {
    answer: 'プロジェクターとスクリーンについてご案内します。音響設備についてはこの場では確認できませんでした。',
    citations: [],
    escalation: false,
    escalation_mode: 'partial_answer_with_contact',
    decision_type: 'answer',
    decision_reasons: ['partial_faq_handoff_used'],
  };
}

const helper = createIsolatedMainlineFlowHelpers({
  callOpenAIForJson: async ({ systemPrompt, userPrompt }) => {
    const system = String(systemPrompt || '');
    const user = String(userPrompt || '');
    if (system.includes('conditional 安全ゲート判定器')) {
      return buildConditionalResponse();
    }
    if (system.includes('modifier normalization gate')) {
      return buildModifierResponse();
    }
    if (system.includes('heuristic topic adjudication gate')) {
      return buildHeuristicTopicGateResponse();
    }
    if (system.includes('direct answer fit gate')) {
      return buildFaqDirectFitGateResponse();
    }
    if (user.startsWith('Query: ')) {
      return buildProbeResponse();
    }
    return buildAnswerResponse();
  },
});

const result = await helper.runIsolatedMainlineFlow({
  query: 'プロジェクターやスクリーン、音響設備はありますか？',
  options: {
    debug: true,
    indexPath: path.resolve(process.cwd(), 'rag/index/HKN001GNSN.index.json'),
  },
});

const handoff = result.debug_retrieval?.generation_handoff || {};
const faqTier1 = result.debug_retrieval?.faq_tier1 || {};
const actual = {
  route: String(faqTier1.route || ''),
  selected_faq_id: String((faqTier1.precheck && faqTier1.precheck.selected_faq_id) || ''),
  direct_faq_fit: Boolean(faqTier1.direct_fit_gate && faqTier1.direct_fit_gate.direct_faq_fit === true),
  fit_gap_type: String((faqTier1.direct_fit_gate && faqTier1.direct_fit_gate.fit_gap_type) || ''),
  missing_focus_noun_phrases: Array.isArray(faqTier1.direct_fit_gate?.missing_focus_noun_phrases)
    ? faqTier1.direct_fit_gate.missing_focus_noun_phrases
    : [],
  partial_faq_answer_present: Boolean(String(handoff.partial_faq_answer || '').trim()),
  partial_faq_missing_focus_noun_phrases: Array.isArray(handoff.partial_faq_missing_focus_noun_phrases)
    ? handoff.partial_faq_missing_focus_noun_phrases
    : [],
  unsupported_items: Array.isArray(handoff.unsupported_items)
    ? handoff.unsupported_items.map((item) => item.escalation_label || item.label)
    : [],
};

const pass =
  actual.route === 'miss_or_blocked_to_tier2' &&
  actual.selected_faq_id === 'projector' &&
  actual.direct_faq_fit === false &&
  actual.fit_gap_type === 'missing_subpart' &&
  JSON.stringify(actual.missing_focus_noun_phrases) === JSON.stringify(['音響設備']) &&
  actual.partial_faq_answer_present === true &&
  JSON.stringify(actual.partial_faq_missing_focus_noun_phrases) === JSON.stringify(['音響設備']) &&
  actual.unsupported_items.includes('音響設備');

console.log(
  JSON.stringify(
    {
      pass,
      actual,
      answer: result.answer,
    },
    null,
    2,
  ),
);
