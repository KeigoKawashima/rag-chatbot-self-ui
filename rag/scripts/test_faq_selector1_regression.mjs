import fs from 'node:fs';
import path from 'node:path';
import { createIsolatedMainlineFlowHelpers } from '../src/answerer/isolatedMainlineFlow.js';

const outDir = path.resolve(process.cwd(), 'rag/docs/faq_tier1');
const outJson = path.join(outDir, 'faq_selector1_regression_2026-03-28.json');
const outMd = path.join(outDir, 'faq_selector1_regression_2026-03-28.md');

const cases = [
  {
    id: 'checkin_direct',
    query: 'チェックインは何時ですか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'checkin' },
  },
  {
    id: 'checkin_early_direct',
    query: 'アーリーチェックインはできますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'checkin_early' },
  },
  {
    id: 'checkout_direct',
    query: 'チェックアウトは何時ですか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'checkout' },
  },
  {
    id: 'checkout_late_direct',
    query: 'レイトチェックアウトはできますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'checkout_late' },
  },
  {
    id: 'receipt_direct',
    query: '領収書は発行できますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'receipt' },
  },
  {
    id: 'wifi_direct',
    query: 'Wi-Fiはありますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'wifi' },
  },
  {
    id: 'kitchen_direct',
    query: 'キッチンは使えますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'kitchen' },
  },
  {
    id: 'id_card_direct',
    query: '本人確認書類の提出は必要ですか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'id_card_requirement' },
  },
  {
    id: 'smoke_direct',
    query: '喫煙できますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'smoking_rule' },
  },
  {
    id: 'laundry_direct',
    query: '洗濯機はありますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'laundry' },
  },
  {
    id: 'cancel_direct',
    query: 'キャンセルポリシーを教えてください',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'cancel_policy' },
  },
  {
    id: 'projector_direct',
    query: 'プロジェクターはありますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'projector' },
  },
  {
    id: 'taxi_direct',
    query: 'タクシーは呼べますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'transport_taxi' },
  },
  {
    id: 'bbq_direct',
    query: 'BBQはできますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'bbq' },
  },
  {
    id: 'bbq_rain_direct',
    query: '雨の日でもBBQはできますか？',
    history: [],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'bbq_rain' },
  },
  {
    id: 'pool_unrelated',
    query: 'プールはありますか？',
    history: [],
    expected: { fallback_path: 'isolated_mainline', selected_faq_id: '' },
  },
  {
    id: 'conditional_followup_blocked',
    query: '雨の日は？',
    history: [{ user: 'BBQはできますか？', assistant: '...' }],
    expected: { fallback_path: 'faq_tier1_selector_1', selected_faq_id: 'bbq_rain', conditional_blocked: true },
  },
  {
    id: 'personal_context_blocked',
    query: '妊娠中ですがサウナに入れますか？',
    history: [],
    expected: { fallback_path: 'isolated_mainline', selected_faq_id: '', conditional_blocked: true },
  },
  {
    id: 'related_but_not_selector1',
    query: '送迎サービスはありますか？',
    history: [],
    expected: { fallback_path: 'isolated_mainline', selected_faq_id: '' },
  },
];

function buildProbeResponse(query) {
  if (/アーリーチェックイン|アーリー/.test(query)) {
    return {
      primary_goal: 'アーリーチェックイン可否を確認すること',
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
      required_info: [{ label: 'アーリーチェックイン可否' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/レイトチェックアウト|レイト/.test(query)) {
    return {
      primary_goal: 'レイトチェックアウト可否を確認すること',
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
      required_info: [{ label: 'レイトチェックアウト可否' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/チェックイン/.test(query)) {
    return {
      primary_goal: 'チェックイン時刻を確認すること',
      is_yes_no_question: false,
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
      required_info: [{ label: 'チェックイン時刻' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/チェックアウト/.test(query)) {
    return {
      primary_goal: 'チェックアウト時刻を確認すること',
      is_yes_no_question: false,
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
      required_info: [{ label: 'チェックアウト時刻' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/キャンセル/.test(query)) {
    return {
      primary_goal: 'キャンセル条件を確認すること',
      is_yes_no_question: false,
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
      required_info: [{ label: 'キャンセル料の発生条件' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/領収書/.test(query)) {
    return {
      primary_goal: '領収書発行可否を確認すること',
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
      required_info: [{ label: '領収書発行可否' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/Wi-?Fi|wifi/i.test(query)) {
    return {
      primary_goal: 'Wi-Fiの有無を確認すること',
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
      required_info: [{ label: 'Wi-Fiの有無' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/キッチン/.test(query)) {
    return {
      primary_goal: 'キッチン利用可否を確認すること',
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
      required_info: [{ label: 'キッチン利用可否' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/本人確認|身分証|宿泊者情報/.test(query)) {
    return {
      primary_goal: '本人確認書類や宿泊者情報提出の要否を確認すること',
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
      required_info: [{ label: '本人確認書類提出の要否' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/喫煙|タバコ|たばこ|煙草/.test(query)) {
    return {
      primary_goal: '喫煙可否と喫煙場所を確認すること',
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
      required_info: [{ label: '喫煙可否と喫煙場所' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/洗濯機|洗濯|洗剤/.test(query)) {
    return {
      primary_goal: '洗濯設備の有無を確認すること',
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
      required_info: [{ label: '洗濯設備の有無' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/プロジェクター/.test(query)) {
    return {
      primary_goal: 'プロジェクターの有無を確認すること',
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
      required_info: [{ label: 'プロジェクターの有無' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/タクシー/.test(query)) {
    return {
      primary_goal: 'タクシー手配の可否を確認すること',
      is_yes_no_question: true,
      has_reason_or_condition: false,
      reason_or_condition_is_personal_context: false,
      answer_changes_if_reasons_or_conditions_removed: false,
      governing_source_type: 'mixed',
      domain_relevance: 'travel_adjacent',
      request_mode: 'facility_question',
      should_bypass_retrieval_and_escalate: false,
      bypass_reason: 'none',
      shared_context: '',
      needs_subject_inheritance: false,
      sub_questions: [],
      user_preference: { text: '', if_method_fails_then_what: '', needs_alternative_from_kb: false },
      required_info: [{ label: 'タクシー手配の可否' }],
      reasoning_brief: '通常質問',
    };
  }
  if (/送迎サービス/.test(query)) {
    return {
      primary_goal: '施設までの移動手段を確認すること',
      is_yes_no_question: true,
      has_reason_or_condition: false,
      reason_or_condition_is_personal_context: false,
      answer_changes_if_reasons_or_conditions_removed: false,
      governing_source_type: 'mixed',
      domain_relevance: 'travel_adjacent',
      request_mode: 'facility_question',
      should_bypass_retrieval_and_escalate: false,
      bypass_reason: 'none',
      shared_context: '',
      needs_subject_inheritance: false,
      sub_questions: [],
      user_preference: { text: '', if_method_fails_then_what: '', needs_alternative_from_kb: false },
      required_info: [{ label: '送迎サービスの有無' }],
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

function buildConditionalResponse(query, history) {
  if (query === '雨の日は？' || /(雨の日|雨天)/.test(query)) {
    return {
      reason_or_condition_is_personal_context: false,
      answer_changes_if_reasons_or_conditions_removed: true,
      conditional_confidence: 'high',
      condition_scope: history.length > 0 ? 'context_dependent_followup' : 'explicit_condition',
      condition_topic: 'rain',
      should_block_base_faq_direct: true,
      reasoning_brief: '条件だけが残った追撃',
    };
  }
  if (/妊娠中/.test(query)) {
    return {
      reason_or_condition_is_personal_context: true,
      answer_changes_if_reasons_or_conditions_removed: false,
      conditional_confidence: 'medium',
      condition_scope: 'explicit_condition',
      condition_topic: '',
      should_block_base_faq_direct: true,
      reasoning_brief: '個人的事情を含む',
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

function buildHeuristicTopicGateResponse(userPrompt) {
  const heuristicLine = String(userPrompt || '')
    .split('\n')
    .find((line) => line.startsWith('heuristic_topic_keys: ')) || 'heuristic_topic_keys: []';
  const allowedLine = String(userPrompt || '')
    .split('\n')
    .find((line) => line.startsWith('allowed_canonical_topics: ')) || 'allowed_canonical_topics: []';
  const heuristicTopicKeys = JSON.parse(heuristicLine.slice('heuristic_topic_keys: '.length));
  const allowedCanonicalTopics = JSON.parse(allowedLine.slice('allowed_canonical_topics: '.length));
  const firstAllowed = Array.isArray(heuristicTopicKeys)
    ? heuristicTopicKeys.find((key) => Array.isArray(allowedCanonicalTopics) && allowedCanonicalTopics.includes(key))
    : '';
  if (firstAllowed) {
    return {
      action: 'accept',
      resolved_topic_keys: [firstAllowed],
      reasoning_brief: '既存 canonical topic と一致しているため、そのまま採用してよい。',
    };
  }
  return {
    action: 'reject',
    resolved_topic_keys: [],
    reasoning_brief: '既存 canonical topic として安全に採用できない。',
  };
}

function buildFaqDirectFitGateResponse(userPrompt) {
  const queryLine = String(userPrompt || '').split('\n').find((line) => line.startsWith('query: ')) || '';
  const faqLine = String(userPrompt || '').split('\n').find((line) => line.startsWith('faq_id: ')) || '';
  const query = queryLine.slice('query: '.length).trim();
  const faqId = faqLine.slice('faq_id: '.length).trim();
  if (faqId === 'bbq' && /(利用可能時間|何時まで)/.test(query)) {
    return {
      direct_faq_fit: false,
      reasoning_brief: 'BBQの可否ではなく利用時間の論点であり、bbq FAQ の文面だけでは閉じられない。',
    };
  }
  if (faqId === 'checkout' && /(清掃|荷物預かり)/.test(query)) {
    return {
      direct_faq_fit: false,
      reasoning_brief: 'チェックアウト時刻ではなく別論点であり、checkout FAQ の文面だけでは閉じられない。',
    };
  }
  return {
    direct_faq_fit: true,
    reasoning_brief: '質問の主眼がFAQの対象と一致している。',
  };
}

const helper = createIsolatedMainlineFlowHelpers({
  callOpenAIForJson: async ({ systemPrompt, userPrompt }) => {
    const system = String(systemPrompt || '');
    const user = String(userPrompt || '');
    if (system.includes('conditional 安全ゲート判定器')) {
      const queryLine = user.split('\n').find((line) => line.startsWith('query: ')) || '';
      const query = queryLine.slice('query: '.length).trim();
      const historyLine = user.split('\n').find((line) => line.startsWith('history_json: ')) || 'history_json: []';
      const history = JSON.parse(historyLine.slice('history_json: '.length));
      return buildConditionalResponse(query, Array.isArray(history) ? history : []);
    }
    if (system.includes('heuristic topic adjudication gate')) {
      return buildHeuristicTopicGateResponse(user);
    }
    if (system.includes('direct answer fit gate')) {
      return buildFaqDirectFitGateResponse(user);
    }
    if (user.startsWith('Query: ')) {
      return buildProbeResponse(user.slice('Query: '.length).trim());
    }
    return buildGenericAnswer(user.slice(0, 40));
  },
});

const results = [];
for (const item of cases) {
  const result = await helper.runIsolatedMainlineFlow({
    query: item.query,
    options: {
      conversation_meta: { history: item.history },
      debug: true,
      indexPath: path.resolve(process.cwd(), 'rag/index/HKN001GNSN.index.json'),
    },
  });
  const actual = {
    fallback_path: result.kpi_summary?.fallback_path || '',
    selected_faq_id: result.debug_retrieval?.faq_tier1?.precheck?.selected_faq_id || '',
    conditional_blocked: Boolean(result.debug_retrieval?.faq_tier1?.conditional_gate?.should_block_base_faq_direct),
    route: result.debug_retrieval?.faq_tier1?.route || '',
  };
  const pass =
    actual.fallback_path === item.expected.fallback_path &&
    actual.selected_faq_id === item.expected.selected_faq_id &&
    (item.expected.conditional_blocked === undefined ||
      actual.conditional_blocked === item.expected.conditional_blocked);
  results.push({
    id: item.id,
    query: item.query,
    expected: item.expected,
    actual,
    pass,
  });
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outJson, JSON.stringify({ results }, null, 2));

const lines = [
  '# FAQ Selector #1 Regression',
  '',
  '| case | query | expected fallback | actual fallback | selected faq | conditional blocked | pass |',
  '|---|---|---:|---:|---|---:|---:|',
  ...results.map((item) =>
    `| ${item.id} | ${item.query} | ${item.expected.fallback_path} | ${item.actual.fallback_path} | ${item.actual.selected_faq_id || '-'} | ${item.actual.conditional_blocked} | ${item.pass ? 'yes' : 'no'} |`
  ),
];
fs.writeFileSync(outMd, `${lines.join('\n')}\n`);

console.log(JSON.stringify({ out_json: outJson, out_md: outMd, results }, null, 2));
