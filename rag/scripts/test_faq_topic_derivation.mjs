import { deriveMainTopicKeys } from '../src/faq_tier1/selector/deriveMainTopicKeys.js';

const cases = [
  {
    id: 'bbq_followup_free',
    debug_retrieval: {
      followup_rewrite: { topic: 'BBQ' },
      pre_rewrite_machine: { subject_anchor: '' },
      heuristic_topic_keys: [],
    },
    expected: ['bbq'],
  },
  {
    id: 'bbq_followup_rain',
    debug_retrieval: {
      followup_rewrite: { topic: 'bbq' },
      pre_rewrite_machine: { subject_anchor: 'bbq' },
      heuristic_topic_keys: ['bbq'],
    },
    expected: ['bbq'],
  },
  {
    id: 'wifi_followup_free',
    debug_retrieval: {
      followup_rewrite: { topic: 'Wi-Fi' },
      pre_rewrite_machine: { subject_anchor: 'wifi' },
      heuristic_topic_keys: [],
    },
    expected: ['wifi'],
  },
  {
    id: 'taxi_direct',
    debug_retrieval: {
      followup_rewrite: null,
      pre_rewrite_machine: { subject_anchor: '' },
      heuristic_topic_keys: ['taxi'],
    },
    expected: ['taxi'],
  },
  {
    id: 'cancel_direct',
    debug_retrieval: {
      followup_rewrite: null,
      pre_rewrite_machine: { subject_anchor: '' },
      heuristic_topic_keys: ['cancel'],
    },
    expected: ['cancel'],
  },
];

const results = cases.map((item) => {
  const derived = deriveMainTopicKeys(item.debug_retrieval);
  return {
    id: item.id,
    expected: item.expected,
    actual: derived.canonical_main_topic_keys,
    pass: JSON.stringify(derived.canonical_main_topic_keys) === JSON.stringify(item.expected),
  };
});

console.log(JSON.stringify({ results }, null, 2));
