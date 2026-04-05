import { runHeuristicTopicAdjudicationGate } from '../src/faq_tier1/probe/runHeuristicTopicAdjudicationGate.js';

const cases = [
  {
    id: 'accept_projector',
    input: {
      query: 'プロジェクターはありますか？',
      heuristic_topic_keys: ['projector'],
      candidate_subjects: ['projector'],
      allowed_canonical_topics: ['projector'],
      callOpenAIForJsonImpl: async () => ({
        action: 'accept',
        resolved_topic_keys: ['projector'],
        reasoning_brief: '設備有無の通常質問なので projector をそのまま採用してよい。',
      }),
    },
    expected: {
      action: 'accept',
      resolved_topic_keys: ['projector'],
      source: 'llm',
    },
  },
  {
    id: 'replace_bbq_to_meal_service',
    input: {
      query: '朝食の提供（または食材配達）サービスはありますか？',
      heuristic_topic_keys: ['bbq'],
      candidate_subjects: [],
      allowed_canonical_topics: ['bbq', 'meal_service'],
      callOpenAIForJsonImpl: async () => ({
        action: 'replace',
        resolved_topic_keys: ['meal_service'],
        reasoning_brief: '食材という語で bbq が立っているが、主眼は食事提供有無のため meal_service に置換する。',
      }),
    },
    expected: {
      action: 'replace',
      resolved_topic_keys: ['meal_service'],
      source: 'llm',
    },
  },
  {
    id: 'keep_pet_main_and_add_fee_modifier',
    input: {
      query: 'ペットの宿泊料金はいくらですか？',
      heuristic_topic_keys: ['pet'],
      candidate_subjects: ['pet'],
      allowed_canonical_topics: ['pet', 'pricing_basic'],
      allowed_modifier_keys: ['fee', 'food'],
      callOpenAIForJsonImpl: async () => ({
        action: 'keep_main_and_add_modifier',
        resolved_topic_keys: ['pet'],
        modifier_keys: ['fee'],
        reasoning_brief: '主語は pet のままで、料金だけを modifier に落とす。',
      }),
    },
    expected: {
      action: 'keep_main_and_add_modifier',
      resolved_topic_keys: ['pet'],
      modifier_keys: ['fee'],
      source: 'llm',
    },
  },
  {
    id: 'keep_bbq_main_and_add_food_modifier',
    input: {
      query: 'BBQ用の食材は宿で用意してもらえますか？',
      heuristic_topic_keys: ['bbq'],
      candidate_subjects: ['bbq'],
      allowed_canonical_topics: ['bbq', 'meal_service'],
      allowed_modifier_keys: ['fee', 'food'],
      callOpenAIForJsonImpl: async () => ({
        action: 'keep_main_and_add_modifier',
        resolved_topic_keys: ['bbq'],
        modifier_keys: ['food'],
        reasoning_brief: '主語は bbq のままで、食材だけを modifier に落とす。',
      }),
    },
    expected: {
      action: 'keep_main_and_add_modifier',
      resolved_topic_keys: ['bbq'],
      modifier_keys: ['food'],
      source: 'llm',
    },
  },
  {
    id: 'rewrite_pet_replace_to_modifier_post_filter',
    input: {
      query: 'ペットの宿泊料金はいくらですか？',
      heuristic_topic_keys: ['pet'],
      candidate_subjects: ['pet'],
      allowed_canonical_topics: ['pet', 'pricing_basic'],
      allowed_modifier_keys: ['fee', 'food', 'capacity'],
      callOpenAIForJsonImpl: async () => ({
        action: 'replace',
        resolved_topic_keys: ['pricing_basic'],
        modifier_keys: [],
        reasoning_brief: '料金体系なので pricing_basic に置換する。',
      }),
    },
    expected: {
      action: 'keep_main_and_add_modifier',
      resolved_topic_keys: ['pet'],
      modifier_keys: ['fee'],
      source: 'post_filter',
    },
  },
  {
    id: 'rewrite_kitchen_replace_to_capacity_modifier_post_filter',
    input: {
      query: '食器やカトラリーは最大何名分用意されていますか？',
      heuristic_topic_keys: ['kitchen'],
      candidate_subjects: ['kitchen'],
      allowed_canonical_topics: ['kitchen', 'living_dining_capacity'],
      allowed_modifier_keys: ['fee', 'food', 'capacity'],
      callOpenAIForJsonImpl: async () => ({
        action: 'replace',
        resolved_topic_keys: ['living_dining_capacity'],
        modifier_keys: [],
        reasoning_brief: '人数キャパシティなので living_dining_capacity に置換する。',
      }),
    },
    expected: {
      action: 'keep_main_and_add_modifier',
      resolved_topic_keys: ['kitchen'],
      modifier_keys: ['capacity'],
      source: 'post_filter',
    },
  },
  {
    id: 'reject_ambiguous_weather',
    input: {
      query: '雨の日に気をつけることはありますか？',
      heuristic_topic_keys: ['bbq'],
      candidate_subjects: ['bbq'],
      allowed_canonical_topics: ['bbq', 'bbq_rain'],
      callOpenAIForJsonImpl: async () => ({
        action: 'reject',
        resolved_topic_keys: [],
        reasoning_brief: '対象 topic が未確定で bbq を採用すると誤着地の危険がある。',
      }),
    },
    expected: {
      action: 'reject',
      resolved_topic_keys: [],
      source: 'llm',
    },
  },
  {
    id: 'reject_invented_topic_not_in_catalog',
    input: {
      query: '赤ちゃんのベビーチェアやベビー食器はありますか？',
      heuristic_topic_keys: ['kitchen'],
      candidate_subjects: ['kitchen'],
      allowed_canonical_topics: ['kitchen', 'bbq', 'meal_service'],
      callOpenAIForJsonImpl: async () => ({
        action: 'replace',
        resolved_topic_keys: ['baby_facilities'],
        reasoning_brief: 'ベビー設備の話題なので baby_facilities に置換する。',
      }),
    },
    expected: {
      action: 'reject',
      resolved_topic_keys: [],
      source: 'llm',
    },
  },
  {
    id: 'preserve_air_conditioning_main_on_generic_replace',
    input: {
      query: 'エアコンや暖房器具は各部屋にありますか？',
      heuristic_topic_keys: ['air_conditioning'],
      candidate_subjects: ['air_conditioning'],
      allowed_canonical_topics: ['air_conditioning', 'room_layout'],
      allowed_modifier_keys: ['fee', 'food', 'capacity'],
      callOpenAIForJsonImpl: async () => ({
        action: 'replace',
        resolved_topic_keys: ['room_layout'],
        modifier_keys: [],
        reasoning_brief: '各部屋の設備なので room_layout が包括的。',
      }),
    },
    expected: {
      action: 'accept',
      resolved_topic_keys: ['air_conditioning'],
      source: 'post_filter',
    },
  },
  {
    id: 'preserve_whiteboard_main_on_reject',
    input: {
      query: 'ホワイトボードの大きさとマーカーはありますか？',
      heuristic_topic_keys: ['whiteboard'],
      candidate_subjects: ['whiteboard'],
      allowed_canonical_topics: ['whiteboard'],
      allowed_modifier_keys: ['fee', 'food', 'capacity'],
      callOpenAIForJsonImpl: async () => ({
        action: 'reject',
        resolved_topic_keys: [],
        modifier_keys: [],
        reasoning_brief: 'サイズ観点があり、追加条件が必要。',
      }),
    },
    expected: {
      action: 'keep_main_and_add_modifier',
      resolved_topic_keys: ['whiteboard'],
      modifier_keys: ['capacity'],
      source: 'post_filter',
    },
  },
  {
    id: 'rewrite_whiteboard_wrong_modifier_to_capacity',
    input: {
      query: 'ホワイトボードの大きさとマーカーはありますか？',
      heuristic_topic_keys: ['whiteboard'],
      candidate_subjects: ['whiteboard'],
      allowed_canonical_topics: ['whiteboard'],
      allowed_modifier_keys: ['fee', 'food', 'capacity'],
      callOpenAIForJsonImpl: async () => ({
        action: 'keep_main_and_add_modifier',
        resolved_topic_keys: ['whiteboard'],
        modifier_keys: ['food'],
        reasoning_brief: 'マーカーに引っ張られて food を付与。',
      }),
    },
    expected: {
      action: 'keep_main_and_add_modifier',
      resolved_topic_keys: ['whiteboard'],
      modifier_keys: ['capacity'],
      source: 'post_filter',
    },
  },
];

const results = [];
for (const item of cases) {
  const actual = await runHeuristicTopicAdjudicationGate(item.input);
  const pass =
    actual.action === item.expected.action &&
    JSON.stringify(actual.resolved_topic_keys) === JSON.stringify(item.expected.resolved_topic_keys) &&
    JSON.stringify(actual.modifier_keys || []) === JSON.stringify(item.expected.modifier_keys || []) &&
    actual.source === item.expected.source;
  results.push({ id: item.id, expected: item.expected, actual, pass });
}

console.log(JSON.stringify({ results }, null, 2));
