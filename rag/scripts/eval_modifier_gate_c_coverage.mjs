import fs from 'node:fs';
import path from 'node:path';
import { createIsolatedMainlineFlowHelpers } from '../src/answerer/isolatedMainlineFlow.js';

const outDir = path.resolve(process.cwd(), 'rag/docs/faq_tier1');
const outJson = path.join(outDir, 'modifier_gate_c_coverage_2026-04-02.json');
const outMd = path.join(outDir, 'modifier_gate_c_coverage_2026-04-02.md');

const cases = [
  { id: 'child_baby_items', group: 'child', query: '赤ちゃんのベビーチェアやベビー食器はありますか？' },
  { id: 'child_free', group: 'child', query: '幼児は無料ですか？' },
  { id: 'pet_non_dog', group: 'pet_modifier', query: '犬以外のペット（猫など）も宿泊できますか？' },
  { id: 'pet_large_dog', group: 'pet_modifier', query: '大型犬でも宿泊可能ですか？' },
  { id: 'weather_rain', group: 'weather_condition', query: '天候が悪い雨の日でも室内で体を動かして遊ぶことは可能ですか？' },
  { id: 'winter_drive', group: 'weather_condition', query: '冬場、車で行く際にチェーンやスタッドレスタイヤは必須ですか？' },
  { id: 'bad_weather_cancel', group: 'weather_condition', query: '台風や大雪など悪天候の場合のキャンセル対応はどうなりますか？' },
  { id: 'transport_disruption', group: 'transport_condition', query: '交通機関の欠航や運休時はキャンセル料免除になりますか？' },
  { id: 'tattoo_bath', group: 'personal_context', query: 'タトゥーがあっても温泉に入れますか？' },
  { id: 'pregnancy_sauna', group: 'personal_context', query: '妊娠中ですがサウナに入れますか？' },
  { id: 'commercial_filming', group: 'usage_context', query: '敷地内でYouTubeなどの動画撮影（商用）をしてもいいですか？' },
  { id: 'pricing_unit', group: 'pricing_modifier', query: '1泊あたりの料金ですか？それとも1名あたりですか？' },
];

function buildProbeResponse(query) {
  const q = String(query || '');
  if (/温泉|お風呂|浴室/.test(q)) {
    return {
      primary_goal: '温泉利用条件を確認すること',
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
      required_info: [{ label: '温泉利用条件' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/サウナ/.test(q)) {
    return {
      primary_goal: 'サウナ利用条件を確認すること',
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
      required_info: [{ label: 'サウナ利用条件' }],
      reasoning_brief: '通常質問',
    };
  }
  return {
    primary_goal: '施設情報を確認すること',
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
    required_info: [{ label: '施設情報' }],
    reasoning_brief: '通常質問',
  };
}

function buildConditionalResponse(query) {
  if (/(妊娠中|高齢|子ども|子供|乳児|幼児|赤ちゃん|未成年|タトゥー)/.test(query)) {
    return {
      reason_or_condition_is_personal_context: true,
      answer_changes_if_reasons_or_conditions_removed: false,
      conditional_confidence: 'medium',
      condition_scope: 'explicit_condition',
      condition_topic: '',
      should_block_base_faq_direct: true,
      reasoning_brief: '個人的事情または属性を含む',
    };
  }
  if (/(雨|冬場|台風|欠航|運休)/.test(query)) {
    return {
      reason_or_condition_is_personal_context: false,
      answer_changes_if_reasons_or_conditions_removed: true,
      conditional_confidence: 'high',
      condition_scope: 'explicit_condition',
      condition_topic: 'generic_condition',
      should_block_base_faq_direct: true,
      reasoning_brief: '条件が付いている',
    };
  }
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

function buildHeuristicTopicGateResponse(userPrompt) {
  const heuristicLine =
    String(userPrompt || '')
      .split('\n')
      .find((line) => line.startsWith('heuristic_topic_keys: ')) || 'heuristic_topic_keys: []';
  const allowedLine =
    String(userPrompt || '')
      .split('\n')
      .find((line) => line.startsWith('allowed_canonical_topics: ')) || 'allowed_canonical_topics: []';
  const heuristicTopicKeys = JSON.parse(heuristicLine.slice('heuristic_topic_keys: '.length));
  const allowedCanonicalTopics = JSON.parse(allowedLine.slice('allowed_canonical_topics: '.length));
  const firstAllowed = Array.isArray(heuristicTopicKeys)
    ? heuristicTopicKeys.find((key) => Array.isArray(allowedCanonicalTopics) && allowedCanonicalTopics.includes(key))
    : '';
  if (firstAllowed) {
    return { action: 'accept', resolved_topic_keys: [firstAllowed], reasoning_brief: 'ok' };
  }
  return { action: 'reject', resolved_topic_keys: [], reasoning_brief: 'reject' };
}

function buildModifierResponse(userPrompt) {
  const queryLine = String(userPrompt || '').split('\n').find((line) => line.startsWith('query: ')) || '';
  const query = queryLine.slice('query: '.length).trim();
  const audienceModifiers = /(赤ちゃん|ベビー|乳児|幼児|子ども|子供|キッズ|子供用|子ども用)/.test(query)
    ? ['child']
    : [];
  const subjectModifiers = [];
  for (const pattern of [
    'ベビーチェア',
    'ベビー食器',
    '哺乳瓶の消毒セット',
    '補助便座',
    '踏み台',
    '大型犬',
    '猫',
    '犬以外のペット',
    'タトゥー',
    '商用',
    '1名あたり',
    '1泊あたり',
  ]) {
    if (query.includes(pattern)) subjectModifiers.push(pattern);
  }
  return {
    audience_modifiers: audienceModifiers,
    subject_modifiers: subjectModifiers,
    reasoning_brief: audienceModifiers.length > 0 || subjectModifiers.length > 0 ? 'modifier_detected' : 'no_modifier',
  };
}

function buildFaqDirectFitGateResponse() {
  return {
    direct_faq_fit: true,
    fit_gap_type: 'unknown',
    missing_focus_noun_phrases: [],
    reasoning_brief: 'stub',
  };
}

function buildGenericAnswer(query) {
  return {
    answer: `${query} に対する Tier2 stub answer`,
    citations: [],
    escalation: false,
    escalation_mode: 'none',
    decision_type: 'answer',
    decision_reasons: ['stub_answer'],
  };
}

const helper = createIsolatedMainlineFlowHelpers({
  callOpenAIForJson: async ({ systemPrompt, userPrompt }) => {
    const system = String(systemPrompt || '');
    const user = String(userPrompt || '');
    if (system.includes('conditional 安全ゲート判定器')) {
      const queryLine = user.split('\n').find((line) => line.startsWith('query: ')) || '';
      const query = queryLine.slice('query: '.length).trim();
      return buildConditionalResponse(query);
    }
    if (system.includes('modifier normalization gate')) return buildModifierResponse(user);
    if (system.includes('heuristic topic adjudication gate')) return buildHeuristicTopicGateResponse(user);
    if (system.includes('direct answer fit gate')) return buildFaqDirectFitGateResponse();
    if (user.startsWith('Query: ')) return buildProbeResponse(user.slice('Query: '.length).trim());
    return buildGenericAnswer(user.slice(0, 40));
  },
});

const results = [];
for (const item of cases) {
  // eslint-disable-next-line no-await-in-loop
  const result = await helper.runIsolatedMainlineFlow({
    query: item.query,
    options: {
      debug: true,
      disable_faq_tier1_selector_1: true,
      indexPath: path.resolve(process.cwd(), 'rag/index/HKN001GNSN.index.json'),
    },
  });
  const faqTier1 = result.debug_retrieval?.faq_tier1 || {};
  const precheck = faqTier1.precheck || {};
  const modifierGate = faqTier1.modifier_gate_c || {};
  const conditionalGate = faqTier1.conditional_gate || {};
  results.push({
    id: item.id,
    group: item.group,
    query: item.query,
    raw_main_topic_keys: Array.isArray(precheck.raw_main_topic_keys) ? precheck.raw_main_topic_keys : [],
    audience_modifiers: Array.isArray(modifierGate.audience_modifiers) ? modifierGate.audience_modifiers : [],
    subject_modifiers: Array.isArray(modifierGate.subject_modifiers) ? modifierGate.subject_modifiers : [],
    modifier_source: String(modifierGate.source || ''),
    condition_topic: String(conditionalGate.condition_topic || ''),
    conditional_blocked: Boolean(conditionalGate.should_block_base_faq_direct),
  });
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outJson, JSON.stringify({ results }, null, 2));

const lines = [
  '# Modifier Gate C Coverage',
  '',
  '| group | query | raw main topic | audience modifiers | subject modifiers | condition topic | blocked |',
  '|---|---|---|---|---|---|---|',
  ...results.map((item) =>
    `| ${item.group} | ${item.query} | ${(item.raw_main_topic_keys || []).join(', ') || '-'} | ${(item.audience_modifiers || []).join(', ') || '-'} | ${(item.subject_modifiers || []).join(', ') || '-'} | ${item.condition_topic || '-'} | ${item.conditional_blocked} |`
  ),
];
fs.writeFileSync(outMd, `${lines.join('\n')}\n`);

console.log(JSON.stringify({ out_json: outJson, out_md: outMd, results }, null, 2));
