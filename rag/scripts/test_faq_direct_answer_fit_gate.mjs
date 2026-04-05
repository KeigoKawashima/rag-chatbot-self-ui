import { runFaqDirectAnswerFitGate } from '../src/faq_tier1/probe/runFaqDirectAnswerFitGate.js';

const cases = [
  {
    id: 'allow_projector_direct',
    input: {
      query: 'プロジェクターはありますか？',
      faq_id: 'projector',
      merged_question_scope: ['プロジェクターはありますか？'],
      answer: 'プロジェクターは2台ございます。',
      match_layer: 'main',
      condition_topic: '',
      callOpenAIForJsonImpl: async () => ({
        direct_faq_fit: true,
        reasoning_brief: '質問の主眼がFAQの対象と一致している。',
      }),
    },
    expected: true,
  },
  {
    id: 'reject_bbq_hours_for_bbq',
    input: {
      query: 'BBQの利用可能時間は何時までですか？',
      faq_id: 'bbq',
      merged_question_scope: ['BBQはできますか？'],
      answer: 'BBQは1階のウッドデッキと2階のバルコニーでご利用いただけます。',
      match_layer: 'main',
      condition_topic: '',
      callOpenAIForJsonImpl: async () => ({
        direct_faq_fit: false,
        reasoning_brief: '利用時間の論点であり、BBQ可否FAQでは閉じられない。',
      }),
    },
    expected: false,
  },
  {
    id: 'fallback_is_fail_closed_on_llm_error',
    input: {
      query: 'プロジェクターやスクリーン、音響設備はありますか？',
      faq_id: 'projector',
      merged_question_scope: ['プロジェクターはありますか？'],
      answer: 'プロジェクターは2台ございます。スクリーンもご用意しています。',
      match_layer: 'main',
      condition_topic: '',
      callOpenAIForJsonImpl: async () => {
        throw new Error('stub_llm_error');
      },
    },
    expected: false,
    expectedReasoning: 'llm_error',
  },
  {
    id: 'fallback_is_fail_closed_on_llm_unavailable',
    input: {
      query: '幼児は無料ですか？',
      faq_id: 'guest_capacity_child_free',
      merged_question_scope: ['幼児は無料ですか？'],
      answer: '3歳未満のお子さまは無料ですが、定員には含まれます。',
      match_layer: 'derived',
      condition_topic: 'free',
      callOpenAIForJsonImpl: null,
    },
    expected: false,
    expectedReasoning: 'llm_unavailable',
  },
  {
    id: 'modifier_coverage_override_is_fail_closed',
    input: {
      query: 'プロジェクターやスクリーン、音響設備はありますか？',
      faq_id: 'projector',
      merged_question_scope: ['プロジェクターはありますか？'],
      answer: 'プロジェクターは2台ございます。スクリーンもご用意しています。',
      match_layer: 'main',
      condition_topic: '',
      subject_modifiers: ['プロジェクター', 'スクリーン', '音響設備'],
      callOpenAIForJsonImpl: async () => ({
        direct_faq_fit: true,
        reasoning_brief: '大部分がFAQでカバーされている。',
      }),
    },
    expected: false,
    expectedReasoning: 'modifier_coverage_gap:音響設備',
  },
  {
    id: 'child_prefix_normalization_covers_baby_tableware_but_not_baby_chair',
    input: {
      query: '赤ちゃんのベビーチェアやベビー食器はありますか？',
      faq_id: 'kitchen',
      merged_question_scope: ['子ども用食器はありますか？'],
      answer: '子ども用食器・カトラリー4セット、子ども用のプラスチックコップを4つ備えています。',
      match_layer: 'main',
      condition_topic: '',
      subject_modifiers: ['ベビーチェア', 'ベビー食器'],
      callOpenAIForJsonImpl: async () => ({
        direct_faq_fit: true,
        reasoning_brief: '大部分がFAQでカバーされている。',
      }),
    },
    expected: false,
    expectedReasoning: 'modifier_coverage_gap:ベビーチェア',
  },
];

const results = [];
for (const item of cases) {
  const actual = await runFaqDirectAnswerFitGate(item.input);
  results.push({
    id: item.id,
    expected: item.expected,
    actual,
    pass:
      actual.direct_faq_fit === item.expected &&
      (!item.expectedReasoning || actual.reasoning_brief === item.expectedReasoning),
  });
}

console.log(JSON.stringify({ results }, null, 2));
