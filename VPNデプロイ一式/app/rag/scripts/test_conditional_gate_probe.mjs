import {
  runConditionalGateHeuristic,
  normalizeConditionalGateResult,
  runConditionalGateProbe,
} from '../src/faq_tier1/probe/runConditionalGateProbe.js';

const heuristicCases = [
  {
    id: 'normal_cancel',
    query: 'キャンセルポリシーを教えてください',
    history: [],
    expected: {
      answer_changes_if_reasons_or_conditions_removed: false,
      should_block_base_faq_direct: false,
    },
  },
  {
    id: 'short_rain_followup',
    query: '雨の日は？',
    history: [{ user: 'BBQはできますか？', assistant: '...' }],
    expected: {
      answer_changes_if_reasons_or_conditions_removed: true,
      should_block_base_faq_direct: true,
      condition_scope: 'context_dependent_followup',
      condition_topic: 'rain',
    },
  },
  {
    id: 'free_followup',
    query: '無料？',
    history: [{ user: 'Wi-Fiは使えますか？', assistant: '...' }],
    expected: {
      answer_changes_if_reasons_or_conditions_removed: true,
      should_block_base_faq_direct: true,
      condition_topic: 'free',
    },
  },
  {
    id: 'explicit_condition',
    query: '雨の日でも使えますか？',
    history: [],
    expected: {
      answer_changes_if_reasons_or_conditions_removed: true,
      should_block_base_faq_direct: true,
      condition_scope: 'explicit_condition',
      condition_topic: 'rain',
    },
  },
  {
    id: 'personal_context',
    query: '妊娠中ですがサウナに入れますか？',
    history: [],
    expected: {
      reason_or_condition_is_personal_context: true,
      answer_changes_if_reasons_or_conditions_removed: false,
      should_block_base_faq_direct: true,
    },
  },
];

const normalizeCase = {
  raw: {
    reason_or_condition_is_personal_context: false,
    answer_changes_if_reasons_or_conditions_removed: true,
    conditional_confidence: 'high',
    condition_scope: 'context_dependent_followup',
    condition_topic: 'rain',
    should_block_base_faq_direct: true,
    reasoning_brief: '条件のみの追撃',
  },
};

const llmCase = {
  query: '雨の日でも使えますか？',
  history: [],
  raw: {
    reason_or_condition_is_personal_context: false,
    answer_changes_if_reasons_or_conditions_removed: true,
    conditional_confidence: 'high',
    condition_scope: 'explicit_condition',
    condition_topic: 'rain',
    should_block_base_faq_direct: true,
    reasoning_brief: '雨天という条件で答えが変わる。',
  },
};

const llmBbqRainCase = {
  query: 'BBQは雨天でも可能ですか？',
  history: [],
  raw: {
    reason_or_condition_is_personal_context: false,
    answer_changes_if_reasons_or_conditions_removed: true,
    conditional_confidence: 'high',
    condition_scope: 'explicit_condition',
    condition_topic: 'rain',
    should_block_base_faq_direct: true,
    reasoning_brief: 'BBQの可否は雨天条件で変わる。',
  },
};

const heuristicResults = heuristicCases.map((item) => {
  const actual = runConditionalGateHeuristic({ query: item.query, history: item.history });
  return {
    id: item.id,
    actual,
    pass:
      (item.expected.reason_or_condition_is_personal_context === undefined ||
        actual.reason_or_condition_is_personal_context === item.expected.reason_or_condition_is_personal_context) &&
      (item.expected.answer_changes_if_reasons_or_conditions_removed === undefined ||
        actual.answer_changes_if_reasons_or_conditions_removed ===
          item.expected.answer_changes_if_reasons_or_conditions_removed) &&
      actual.should_block_base_faq_direct === item.expected.should_block_base_faq_direct &&
      (item.expected.condition_scope ? actual.condition_scope === item.expected.condition_scope : true) &&
      (item.expected.condition_topic !== undefined ? actual.condition_topic === item.expected.condition_topic : true),
  };
});

const normalized = normalizeConditionalGateResult(normalizeCase.raw);

const llmResult = await runConditionalGateProbe({
  query: llmCase.query,
  history: llmCase.history,
  callOpenAIForJson: async () => llmCase.raw,
});

const llmBbqRainResult = await runConditionalGateProbe({
  query: llmBbqRainCase.query,
  history: llmBbqRainCase.history,
  callOpenAIForJson: async () => llmBbqRainCase.raw,
});

console.log(
  JSON.stringify(
    {
      heuristic_results: heuristicResults,
      normalize_result: normalized,
      llm_result: llmResult,
      llm_bbq_rain_result: llmBbqRainResult,
    },
    null,
    2,
  ),
);
