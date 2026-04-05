import { runFaqTopicPrecheck } from '../src/faq_tier1/bridge/runFaqTopicPrecheck.js';

const cases = [
  {
    id: 'bbq_rain_backward_compat',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['bbq'],
        pre_rewrite_machine: { subject_anchor: 'bbq' },
        followup_rewrite: { topic: 'bbq' },
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: 'rain',
      modifier_keys: [],
    },
    expected: ['bbq_rain'],
  },
  {
    id: 'pet_large_dog',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['pet'],
        pre_rewrite_machine: { subject_anchor: '' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: '',
      modifier_keys: ['大型犬'],
    },
    expected: ['pet_large_dog'],
  },
  {
    id: 'pricing_child_free',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['pricing_basic'],
        pre_rewrite_machine: { subject_anchor: '' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: 'free',
      modifier_keys: ['child'],
    },
    expected: ['pricing_basic_child', 'pricing_basic_child_free', 'pricing_basic_free'],
  },
  {
    id: 'bath_tattoo',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['bath'],
        pre_rewrite_machine: { subject_anchor: '' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: '',
      modifier_keys: ['タトゥー'],
    },
    expected: ['bath_tattoo'],
  },
  {
    id: 'null_main_child_free',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: [],
        pre_rewrite_machine: { subject_anchor: '' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: 'free',
      modifier_keys: ['child'],
    },
    expected: ['child_free'],
  },
  {
    id: 'pricing_child_no_condition',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['pricing_basic'],
        pre_rewrite_machine: { subject_anchor: '' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: '',
      modifier_keys: ['child'],
    },
    expected: ['pricing_basic_child'],
  },
  {
    id: 'guest_count_change_eleven_plus',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['guest_count_change'],
        pre_rewrite_machine: { subject_anchor: '' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: '',
      modifier_keys: ['11名以上'],
    },
    expected: ['guest_count_change_eleven_plus'],
  },
  {
    id: 'pet_fee',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['pet'],
        pre_rewrite_machine: { subject_anchor: '' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: '',
      modifier_keys: ['fee'],
    },
    expected: ['pet_fee'],
  },
  {
    id: 'bbq_food',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['bbq'],
        pre_rewrite_machine: { subject_anchor: 'bbq' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: '',
      modifier_keys: ['food'],
    },
    expected: ['bbq_food'],
  },
  {
    id: 'kitchen_capacity',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['kitchen'],
        pre_rewrite_machine: { subject_anchor: 'kitchen' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: '',
      modifier_keys: ['capacity'],
    },
    expected: ['kitchen_capacity'],
  },
  {
    id: 'checkin_checkout_combined_main',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['checkin', 'checkout'],
        pre_rewrite_machine: { subject_anchor: '' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: '',
      modifier_keys: [],
    },
    expected: ['checkin_checkout'],
  },
  {
    id: 'checkin_early_checkout_late_combined_main',
    params: {
      debug_retrieval: {
        heuristic_topic_keys: ['checkin_early', 'checkout_late'],
        pre_rewrite_machine: { subject_anchor: '' },
        followup_rewrite: null,
      },
      governing_source_type: 'facility_rule',
      domain_relevance: 'facility_core',
      condition_topic: '',
      modifier_keys: [],
    },
    expected: ['checkin_early_checkout_late'],
  },
];

const results = cases.map((item) => {
  const result = runFaqTopicPrecheck(item.params);
  const actual = Array.isArray(result.derived_topic_keys) ? result.derived_topic_keys : [];
  const pass = JSON.stringify(actual) === JSON.stringify(item.expected);
  return {
    id: item.id,
    expected: item.expected,
    actual,
    pass,
  };
});

console.log(JSON.stringify({ results }, null, 2));
