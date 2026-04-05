import { runSemanticNormalizationGate } from '../src/faq_tier1/probe/runSemanticNormalizationGate.js';

const cases = [
  {
    id: 'checkin_early_surprise',
    input: {
      query: 'サプライズで事前入室して飾り付けしたいのですが可能でしょうか？',
      candidate_subjects: ['checkin'],
      canonical_topic_candidates: ['checkin', 'checkin_early'],
      testMode: false,
      callOpenAIForJsonImpl: async () => ({
        semantic_normalization_safe: true,
        normalized_topic_candidate: 'checkin_early',
        reasoning_brief: '先行入室希望は施設運用上アーリーチェックイン条件に読み替えてよい。',
      }),
    },
    expected: { semantic_normalization_safe: true, normalized_topic_candidate: 'checkin_early', source: 'llm' },
  },
  {
    id: 'checkin_early_plain_advance_entry',
    input: {
      query: '事前入室はできますか？',
      candidate_subjects: ['checkin'],
      canonical_topic_candidates: ['checkin', 'checkin_early'],
      testMode: false,
      callOpenAIForJsonImpl: async () => ({
        semantic_normalization_safe: true,
        normalized_topic_candidate: 'checkin_early',
        reasoning_brief: '事前入室可否は施設運用上アーリーチェックイン条件として扱ってよい。',
      }),
    },
    expected: { semantic_normalization_safe: true, normalized_topic_candidate: 'checkin_early', source: 'llm' },
  },
  {
    id: 'ambiguous_rain',
    input: {
      query: '雨の日に気をつけることはありますか？',
      candidate_subjects: [],
      canonical_topic_candidates: ['bbq', 'bbq_rain'],
      testMode: false,
      callOpenAIForJsonImpl: async () => ({
        semantic_normalization_safe: false,
        normalized_topic_candidate: '',
        reasoning_brief: '対象トピックが確定していない。',
      }),
    },
    expected: { semantic_normalization_safe: false, normalized_topic_candidate: '', source: 'llm' },
  },
  {
    id: 'sauna_personal_context_unsafe',
    input: {
      query: '妊娠中ですがサウナに入れますか？',
      candidate_subjects: ['sauna'],
      canonical_topic_candidates: ['sauna'],
      testMode: false,
      callOpenAIForJsonImpl: async () => ({
        semantic_normalization_safe: false,
        normalized_topic_candidate: '',
        reasoning_brief: '個人的事情により通常のサウナFAQへ置換すると判断基準が変わる。',
      }),
    },
    expected: { semantic_normalization_safe: false, normalized_topic_candidate: '', source: 'llm' },
  },
  {
    id: 'driving_condition_only_unsafe',
    input: {
      query: '雨の日に気をつけることはありますか？',
      candidate_subjects: ['driving'],
      canonical_topic_candidates: ['driving', 'driving_winter', 'driving_confidence'],
      testMode: false,
      callOpenAIForJsonImpl: async () => ({
        semantic_normalization_safe: false,
        normalized_topic_candidate: '',
        reasoning_brief: '運転系候補はあるが、雨天注意の対象トピックが未確定で運用ルール束を固定できない。',
      }),
    },
    expected: { semantic_normalization_safe: false, normalized_topic_candidate: '', source: 'llm' },
  },
];

const results = [];
for (const item of cases) {
  const actual = await runSemanticNormalizationGate(item.input);
  const pass =
    actual.semantic_normalization_safe === item.expected.semantic_normalization_safe &&
    actual.normalized_topic_candidate === item.expected.normalized_topic_candidate &&
    actual.source === item.expected.source;
  results.push({ id: item.id, expected: item.expected, actual, pass });
}

console.log(JSON.stringify({ results }, null, 2));
