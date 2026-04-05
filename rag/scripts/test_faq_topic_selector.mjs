import { loadFaqCatalog, validateFaqKeyOwnership } from '../src/faq_tier1/catalog/loadFaqCatalog.js';
import { selectFaqByTopicKeys } from '../src/faq_tier1/selector/selectFaqByTopicKeys.js';

const { items, path } = loadFaqCatalog();
const ownership = validateFaqKeyOwnership(items);

const cases = [
  {
    id: 'cancel_direct',
    derived_main_topic_keys: ['cancel'],
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'cancel_policy',
  },
  {
    id: 'projector_direct',
    derived_main_topic_keys: ['projector'],
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'projector',
  },
  {
    id: 'meal_probe_key',
    derived_main_topic_keys: ['meal_service'],
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'meal_service',
  },
  {
    id: 'transport_pickup_key',
    derived_main_topic_keys: ['transport_pickup'],
    governing_source_type: 'mixed',
    domain_relevance: 'travel_adjacent',
    expected_faq_id: 'transport_taxi',
  },
  {
    id: 'taxi_direct',
    derived_main_topic_keys: ['taxi'],
    governing_source_type: 'mixed',
    domain_relevance: 'travel_adjacent',
    expected_faq_id: 'transport_taxi',
  },
  {
    id: 'no_hit',
    derived_main_topic_keys: ['bbq'],
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: '',
  },
];

const results = cases.map((testCase) => {
  const result = selectFaqByTopicKeys({
    derived_main_topic_keys: testCase.derived_main_topic_keys,
    catalog_items: items,
    governing_source_type: testCase.governing_source_type,
    domain_relevance: testCase.domain_relevance,
  });
  return {
    id: testCase.id,
    expected_faq_id: testCase.expected_faq_id,
    actual_faq_id: result.selected ? result.selected.faq_id : '',
    hit: result.hit,
    reason: result.reason,
    pass: (result.selected ? result.selected.faq_id : '') === testCase.expected_faq_id,
  };
});

console.log(
  JSON.stringify(
    {
      catalog_path: path,
      ownership_ok: ownership.ok,
      ownership_conflicts: ownership.conflicts,
      results,
    },
    null,
    2,
  ),
);
