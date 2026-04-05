import { runFaqTopicPrecheck } from '../src/faq_tier1/bridge/runFaqTopicPrecheck.js';

const cases = [
  {
    id: 'checkin_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['checkin'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'checkin',
  },
  {
    id: 'checkin_early_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['checkin_early'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'checkin_early',
  },
  {
    id: 'checkout_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['checkout'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'checkout',
  },
  {
    id: 'checkout_late_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['checkout_late'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'checkout_late',
  },
  {
    id: 'checkin_checkout_combined_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['checkin', 'checkout'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'checkin_checkout',
  },
  {
    id: 'checkin_early_checkout_late_combined_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['checkin_early', 'checkout_late'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'checkin_early_checkout_late',
  },
  {
    id: 'receipt_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['receipt'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'receipt',
  },
  {
    id: 'wifi_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['wifi'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'wifi',
  },
  {
    id: 'kitchen_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['kitchen'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'kitchen',
  },
  {
    id: 'id_card_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['id_card'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'id_card_requirement',
  },
  {
    id: 'smoke_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['smoke'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'smoking_rule',
  },
  {
    id: 'laundry_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['laundry'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'laundry',
  },
  {
    id: 'cancel_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['cancel'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'cancel_policy',
  },
  {
    id: 'date_change_policy_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['date_change_policy'],
      pre_rewrite_machine: { subject_anchor: 'date_change_policy' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'date_change_policy',
  },
  {
    id: 'emergency_contact_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['emergency_contact'],
      pre_rewrite_machine: { subject_anchor: 'emergency_contact' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'emergency_contact',
  },
  {
    id: 'whole_building_private_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['一棟貸切'],
      pre_rewrite_machine: { subject_anchor: 'whole_building_private' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'whole_building_private',
  },
  {
    id: 'projector_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['projector'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'projector',
  },
  {
    id: 'air_conditioning_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['エアコン・暖房器具'],
      pre_rewrite_machine: { subject_anchor: 'air_conditioning' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'air_conditioning',
  },
  {
    id: 'air_conditioning_raw_noun_modifiers_do_not_block_base',
    debug_retrieval: {
      heuristic_topic_keys: ['エアコン・暖房器具'],
      pre_rewrite_machine: { subject_anchor: 'air_conditioning' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    modifier_keys: ['エアコン', '暖房器具'],
    expected_faq_id: 'air_conditioning',
  },
  {
    id: 'whiteboard_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['ホワイトボード・マーカー'],
      pre_rewrite_machine: { subject_anchor: 'whiteboard' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'whiteboard',
  },
  {
    id: 'conference_equipment_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['conference_equipment'],
      pre_rewrite_machine: { subject_anchor: 'conference_equipment' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'conference_equipment',
  },
  {
    id: 'training_use_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['training_use'],
      pre_rewrite_machine: { subject_anchor: 'training_use' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'training_use',
  },
  {
    id: 'sleepwear_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['パジャマ・浴衣の用意'],
      pre_rewrite_machine: { subject_anchor: 'sleepwear' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'sleepwear',
  },
  {
    id: 'bbq_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['bbq'],
      pre_rewrite_machine: { subject_anchor: 'bbq' },
      followup_rewrite: { topic: 'bbq' },
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'bbq',
  },
  {
    id: 'bbq_rain_derived',
    debug_retrieval: {
      heuristic_topic_keys: ['bbq'],
      pre_rewrite_machine: { subject_anchor: 'bbq' },
      followup_rewrite: { topic: 'bbq' },
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    condition_topic: 'rain',
    expected_faq_id: 'bbq_rain',
  },
  {
    id: 'jet_bath_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['jet_bath'],
      pre_rewrite_machine: { subject_anchor: 'jet_bath' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'jet_bath',
  },
  {
    id: 'bath_effects_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['bath_effects'],
      pre_rewrite_machine: { subject_anchor: 'bath_effects' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'bath_effects',
  },
  {
    id: 'bath_private_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['bath_private'],
      pre_rewrite_machine: { subject_anchor: 'bath_private' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'bath_private',
  },
  {
    id: 'sauna_capacity_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['sauna_capacity'],
      pre_rewrite_machine: { subject_anchor: 'sauna_capacity' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'sauna_capacity',
  },
  {
    id: 'sauna_fee_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['sauna_fee'],
      pre_rewrite_machine: { subject_anchor: 'sauna_fee' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'sauna_fee',
  },
  {
    id: 'child_pricing_derived',
    debug_retrieval: {
      heuristic_topic_keys: ['pricing_basic'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    condition_topic: '',
    modifier_keys: ['child'],
    expected_faq_id: 'child_pricing',
  },
  {
    id: 'child_free_derived',
    debug_retrieval: {
      heuristic_topic_keys: ['pricing_basic'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    condition_topic: 'free',
    modifier_keys: ['child'],
    expected_faq_id: 'guest_capacity_child_free',
  },
  {
    id: 'guest_count_change_eleven_plus_derived',
    debug_retrieval: {
      heuristic_topic_keys: ['guest_count_change'],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    condition_topic: '',
    modifier_keys: ['11名以上'],
    expected_faq_id: 'guest_count_change_eleven_plus',
  },
  {
    id: 'pet_fee_derived',
    debug_retrieval: {
      heuristic_topic_keys: ['pet'],
      pre_rewrite_machine: { subject_anchor: 'pet' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    condition_topic: '',
    modifier_keys: ['fee'],
    expected_faq_id: 'pet_fee',
  },
  {
    id: 'pet_amenities_direct',
    debug_retrieval: {
      heuristic_topic_keys: ['ペット用のアメニティ'],
      pre_rewrite_machine: { subject_anchor: 'pet_amenities' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'pet_amenities',
  },
  {
    id: 'pet_food_derived',
    debug_retrieval: {
      heuristic_topic_keys: ['pet'],
      pre_rewrite_machine: { subject_anchor: 'pet' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    condition_topic: '',
    modifier_keys: ['food'],
    expected_faq_id: 'pet_food',
  },
  {
    id: 'bbq_food_derived',
    debug_retrieval: {
      heuristic_topic_keys: ['bbq'],
      pre_rewrite_machine: { subject_anchor: 'bbq' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    condition_topic: '',
    modifier_keys: ['food'],
    expected_faq_id: 'bbq_food',
  },
  {
    id: 'bbq_fee_derived',
    debug_retrieval: {
      heuristic_topic_keys: ['bbq'],
      pre_rewrite_machine: { subject_anchor: 'bbq' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    condition_topic: '',
    modifier_keys: ['fee'],
    expected_faq_id: 'bbq_fee',
  },
  {
    id: 'kitchen_capacity_derived',
    debug_retrieval: {
      heuristic_topic_keys: ['kitchen'],
      pre_rewrite_machine: { subject_anchor: 'kitchen' },
      followup_rewrite: null,
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    condition_topic: '',
    modifier_keys: ['capacity'],
    expected_faq_id: 'kitchen_capacity',
  },
  {
    id: 'meal_probe_key',
    debug_retrieval: {
      heuristic_topic_keys: [],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: { topic: 'meal_service' },
    },
    governing_source_type: 'facility_rule',
    domain_relevance: 'facility_core',
    expected_faq_id: 'meal_service',
  },
  {
    id: 'transport_pickup_key',
    debug_retrieval: {
      heuristic_topic_keys: [],
      pre_rewrite_machine: { subject_anchor: '' },
      followup_rewrite: { topic: 'transport_pickup' },
    },
    governing_source_type: 'mixed',
    domain_relevance: 'travel_adjacent',
    expected_faq_id: 'transport_taxi',
  },
];

const results = cases.map((item) => {
  const result = runFaqTopicPrecheck(item);
  const expectedHit = Object.prototype.hasOwnProperty.call(item, 'expected_hit') ? item.expected_hit : true;
  const expectedReason = String(item.expected_reason || '').trim();
  const pass = result.selected_faq_id === item.expected_faq_id
    && result.hit === expectedHit
    && (!expectedReason || result.reason === expectedReason);
  return {
    id: item.id,
    expected_faq_id: item.expected_faq_id,
    expected_hit: expectedHit,
    expected_reason: expectedReason,
    actual_faq_id: result.selected_faq_id,
    hit: result.hit,
    reason: result.reason,
    canonical_main_topic_keys: result.canonical_main_topic_keys,
    pass,
  };
});

console.log(JSON.stringify({ results }, null, 2));
