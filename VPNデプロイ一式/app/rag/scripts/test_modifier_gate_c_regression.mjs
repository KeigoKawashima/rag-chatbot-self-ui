import fs from 'node:fs';
import path from 'node:path';
import { createIsolatedMainlineFlowHelpers } from '../src/answerer/isolatedMainlineFlow.js';

const outDir = path.resolve(process.cwd(), 'rag/docs/faq_tier1');
const outJson = path.join(outDir, 'modifier_gate_c_regression_2026-04-02.json');
const outMd = path.join(outDir, 'modifier_gate_c_regression_2026-04-02.md');

const cases = [
  {
    id: 'baby_chair_and_tableware',
    query: '赤ちゃんのベビーチェアやベビー食器はありますか？',
    expected: {
      raw_main_topic_keys: ['kitchen'],
      audience_modifiers: ['child'],
      subject_modifiers: ['ベビーチェア', 'ベビー食器'],
    },
  },
  {
    id: 'child_tableware',
    query: '子供用の食器や割れないコップはありますか？',
    expected: {
      raw_main_topic_keys: ['kitchen'],
      audience_modifiers: ['child'],
      subject_modifiers: [],
    },
  },
  {
    id: 'bottle_sterilizer',
    query: '哺乳瓶の消毒セットはありますか？',
    expected: {
      raw_main_topic_keys: [],
      audience_modifiers: [],
      subject_modifiers: ['哺乳瓶の消毒セット'],
    },
  },
  {
    id: 'toilet_trainer_and_step',
    query: '補助便座や踏み台はありますか？',
    expected: {
      raw_main_topic_keys: [],
      audience_modifiers: [],
      subject_modifiers: ['補助便座', '踏み台'],
    },
  },
  {
    id: 'child_free',
    query: '幼児は無料ですか？',
    expected: {
      raw_main_topic_keys: [],
      audience_modifiers: ['child'],
      subject_modifiers: [],
    },
  },
  {
    id: 'plain_sauna',
    query: 'サウナはありますか？',
    expected: {
      raw_main_topic_keys: ['sauna'],
      audience_modifiers: [],
      subject_modifiers: [],
    },
  },
];

function buildProbeResponse(query) {
  if (/サウナ/.test(query)) {
    return {
      primary_goal: 'サウナの有無を確認すること',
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
      required_info: [{ label: 'サウナの有無' }],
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
  if (/(妊娠中|高齢|子ども|子供|乳児|幼児|赤ちゃん|未成年)/.test(query)) {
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

function buildModifierResponse(userPrompt) {
  const queryLine = String(userPrompt || '').split('\n').find((line) => line.startsWith('query: ')) || '';
  const query = queryLine.slice('query: '.length).trim();
  const audienceModifiers = /(赤ちゃん|ベビー|乳児|幼児|子ども|子供|キッズ|子供用|子ども用)/.test(query)
    ? ['child']
    : [];
  const subjectModifiers = [];
  for (const pattern of ['ベビーチェア', 'ベビー食器', '哺乳瓶の消毒セット', '補助便座', '踏み台']) {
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
    reasoning_brief: 'テスト用 stub',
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
    if (system.includes('modifier normalization gate')) {
      return buildModifierResponse(user);
    }
    if (system.includes('heuristic topic adjudication gate')) {
      return buildHeuristicTopicGateResponse(user);
    }
    if (system.includes('direct answer fit gate')) {
      return buildFaqDirectFitGateResponse();
    }
    if (user.startsWith('Query: ')) {
      return buildProbeResponse(user.slice('Query: '.length).trim());
    }
    return buildGenericAnswer(user.slice(0, 40));
  },
});

function eqArray(a, b) {
  return JSON.stringify(a || []) === JSON.stringify(b || []);
}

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
  const actual = {
    raw_main_topic_keys: Array.isArray(precheck.raw_main_topic_keys) ? precheck.raw_main_topic_keys : [],
    audience_modifiers: Array.isArray(modifierGate.audience_modifiers) ? modifierGate.audience_modifiers : [],
    subject_modifiers: Array.isArray(modifierGate.subject_modifiers) ? modifierGate.subject_modifiers : [],
    modifier_source: String(modifierGate.source || ''),
  };
  const pass =
    eqArray(actual.raw_main_topic_keys, item.expected.raw_main_topic_keys) &&
    eqArray(actual.audience_modifiers, item.expected.audience_modifiers) &&
    eqArray(actual.subject_modifiers, item.expected.subject_modifiers);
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
  '# Modifier Gate C Regression',
  '',
  '| case | query | raw main topic | audience modifiers | subject modifiers | source | pass |',
  '|---|---|---|---|---|---|---|',
  ...results.map((item) =>
    `| ${item.id} | ${item.query} | ${(item.actual.raw_main_topic_keys || []).join(', ') || '-'} | ${(item.actual.audience_modifiers || []).join(', ') || '-'} | ${(item.actual.subject_modifiers || []).join(', ') || '-'} | ${item.actual.modifier_source || '-'} | ${item.pass ? 'yes' : 'no'} |`
  ),
];
fs.writeFileSync(outMd, `${lines.join('\n')}\n`);

console.log(JSON.stringify({ out_json: outJson, out_md: outMd, results }, null, 2));
