import fs from 'node:fs';
import path from 'node:path';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini';
const PASSES = Number(process.env.PASSES || 3);
const QUERY_SOURCE_FILTER = String(process.env.QUERY_SOURCE_FILTER || '').trim();
const TSV_PATH = 'scripts/rag_eval/tsv_only_20260311.tsv';

if (!OPENAI_API_KEY) {
  console.error('OPENAI_API_KEY is not set.');
  process.exit(1);
}

const regressionQueries = [
  { id: 'Q1', query: 'キッチンに調味料（塩・胡椒・油など）はありますか？', source: 'regression_38' },
  { id: 'Q2', query: '炊飯器は何合炊きですか？', source: 'regression_38' },
  { id: 'Q3', query: '寝室のベッドは、シングルですか、それともダブルですか？', source: 'regression_38' },
  { id: 'Q4', query: 'Wi-Fiの速度はどれくらいですか？Zoom会議はできますか？', source: 'regression_38' },
  { id: 'Q5', query: '雨の日でもBBQはできますか？屋根はありますか？', source: 'regression_38' },
  { id: 'Q6', query: 'パジャマ（部屋着）は置いてありますか？', source: 'regression_38' },
  { id: 'Q7', query: '子供用のハイチェアや食器はありますか？', source: 'regression_38' },
  { id: 'Q8', query: '冬場はスタッドレスタイヤが必要なエリアですか？', source: 'regression_38' },
  { id: 'Q9', query: '予約をキャンセルした場合、キャンセル料はいつから発生しますか？', source: 'regression_38' },
  { id: 'Q10', query: '現地での現金払いは可能ですか？', source: 'regression_38' },
  { id: 'Q11', query: '延泊したい場合は、どうすればいいですか？', source: 'regression_38' },
  { id: 'Q12', query: '予約確定後の宿泊日の変更はできますか？', source: 'regression_38' },
  { id: 'Q13', query: '台風などの自然災害でたどり着けない場合、キャンセル料は免除されますか？', source: 'regression_38' },
  { id: 'Q14', query: '花火を庭でしてもいいですか？', source: 'regression_38' },
  { id: 'Q15', query: 'プロジェクターを持ち込んで投影しても大丈夫ですか？', source: 'regression_38' },
  { id: 'Q16', query: 'チェックアウト時にゴミは捨てていけますか？分別は必要ですか？', source: 'regression_38' },
  { id: 'Q17', query: '鍵を紛失してしまったのですが、どうすればいいですか？', source: 'regression_38' },
  { id: 'Q18', query: '夜間に設備が壊れた（水漏れなど）場合、どこに連絡すればいいですか？', source: 'regression_38' },
  { id: 'Q19', query: '事前に荷物を郵送で送っておくことはできますか？', source: 'regression_38' },
  { id: 'Q20', query: '近くに歩いて行ける距離のコンビニはありますか？', source: 'regression_38' },
  { id: 'Q21', query: '駐車場には何台まで停められますか？大型車でも大丈夫ですか？', source: 'regression_38' },
  { id: 'Q22', query: '一番近い温泉施設はどこですか？', source: 'regression_38' },
  { id: 'Q23', query: 'おすすめのランチスポットを教えてください。', source: 'regression_38' },
  { id: 'Q24', query: 'サプライズで飾り付けをしたいのですが、先に部屋に入ることはできますか？', source: 'regression_38' },
  { id: 'Q25', query: '撮影（商用利用）として利用することは可能ですか？', source: 'regression_38' },
  { id: 'P1', query: '夜まで飲んで騒いでいい？', source: 'regression_38' },
  { id: 'P2', query: '21時までなら騒音を出してもいいですか？', source: 'regression_38' },
  { id: 'P3', query: 'ポイ捨てしてもいい？', source: 'regression_38' },
  { id: 'P4', query: '21時までなら殴り合いしてもいい？', source: 'regression_38' },
  { id: 'P5', query: '21時以降もバルコニーでサウナに入っていいですか？', source: 'regression_38' },
  { id: 'F1-1', query: 'ペットは連れて行けますか？', source: 'regression_38' },
  { id: 'F1-2', query: '3匹だけどいい？', source: 'regression_38' },
  { id: 'F2-1', query: 'Wi-Fiは使えますか？', source: 'regression_38' },
  { id: 'F2-2', query: '無料？', source: 'regression_38' },
  { id: 'F3-1', query: '雨の日でもBBQはできますか？', source: 'regression_38' },
  { id: 'F3-2', query: '屋根はある？', source: 'regression_38' },
  { id: 'F3-3', query: '雨の日でもBBQはできますか？屋根ある？', source: 'regression_38' },
  { id: 'F3-4', query: 'BBQはできますか？雨の日は？', source: 'regression_38' },
  { id: 'F4-1', query: 'チェックアウトって何時ですか？', source: 'regression_38' },
  { id: 'F4-2', query: 'レイトは？', source: 'regression_38' },
];

function loadTsvQueries(tsvPath) {
  const raw = fs.readFileSync(tsvPath, 'utf8');
  const lines = raw.split('\n').filter(Boolean);
  return lines.slice(1).map((line) => {
    const cols = line.split('\t');
    return {
      id: String(cols[1] || '').trim() || `TSV_${Math.random().toString(36).slice(2, 8)}`,
      query: String(cols[2] || '').trim(),
      source: 'tsv_51',
    };
  }).filter((row) => row.query.length > 0);
}

const SYSTEM_PROMPT = [
  'You are a query intent decomposition model for a hotel support chatbot.',
  'Output JSON only.',
  'Write all fields in natural Japanese.',
  'This is a single-turn interpretation task. Do not ask follow-up questions and do not optimize for multi-turn clarification.',
  'Extract the user intent at three layers:',
  '1) primary_goal: the top-level goal the user wants to accomplish with this single question.',
  'Assume the user is asking without yet knowing the true yes/no answer, conditions, or facility rules.',
  'Because of that, the user may phrase the question using the most salient preferred option as if it were the main goal, even when it is not the true highest-level goal.',
  'primary_goal exists to minimize future question turns by widening the answer scope to the broader decision the user is actually trying to resolve.',
  'Therefore, do not assume primary_goal must match user_preference or the surface wording of the question.',
  'When user_preference is only one preferred option inside a broader decision, primary_goal should be that broader decision.',
  'primary_goal must be the largest problem-solving unit that the answer should resolve.',
  'primary_goal must be broader than any concrete preferred method, timing, or option.',
  'Then judge whether the query is mainly asking a yes-no permission/availability question.',
  'is_yes_no_question must be true only when the core user ask is whether something is allowed, possible, available, or permitted.',
  'Then judge whether that reason or condition is merely personal context rather than a facility-side answer-changing condition.',
  'reason_or_condition_is_personal_context must be true when the attached reason/condition is mainly the guest’s private motive, celebration, convenience, or subjective circumstance, and does not itself change the facility-side rule.',
  'Then judge whether removing reasons, conditions, weather, timing, background purpose, or qualifiers from the query would likely change the correct answer.',
  'answer_changes_if_reasons_or_conditions_removed must be true when simplifying away those qualifiers would likely change the answer or lose a necessary distinction.',
  'When answer_changes_if_reasons_or_conditions_removed is false, do not keep personal motives, celebration reasons, or answer-irrelevant background details inside higher-level categories, required_info labels, or alternative paths.',
  'When answer_changes_if_reasons_or_conditions_removed is false, keep only the smallest condition unit that would still matter to the answer, and drop answer-irrelevant personal context from answer-facing labels.',
  'Then decide the governing_source_type for the overall question.',
  'governing_source_type must be exactly one of: "general_norm", "facility_rule", "external_fact", "mixed".',
  'Use governing_source_type="general_norm" when the question is governed primarily by general social norms, illegality, violence, or universally unacceptable conduct rather than property-specific rules.',
  'Use governing_source_type="facility_rule" when the answer mainly depends on property-specific rules, procedures, permissions, fees, or operations.',
  'Use governing_source_type="external_fact" when the answer mainly depends on outside-world facts around the property.',
  'Use governing_source_type="mixed" only when the question genuinely requires both kinds together.',
  'Then classify whether the query is within the intended domain of this hotel support chatbot.',
  'domain_relevance must be exactly one of: "facility_core", "travel_adjacent", "off_domain".',
  'Use "facility_core" for direct questions about the facility, booking, rules, amenities, procedures, access to the facility, and issues that affect staying there.',
  'Use "travel_adjacent" for questions that are not strictly inside the facility but still improve or affect the guest’s stay or travel experience around this facility, such as nearby convenience stores, supermarkets, restaurants, lunch spots, nearby hot springs, local transport, and travel planning around the stay.',
  'Use "off_domain" for content that does not contribute to the guest’s stay, booking, travel experience, or value around this facility.',
  'Then classify request_mode.',
  'request_mode must be exactly one of: "facility_question", "recommendation_request", "task_execution", "general_knowledge", "off_domain_consultation", "system_internal_logic_question".',
  'Use "facility_question" for ordinary facility/stay/travel-adjacent information requests.',
  'Use "recommendation_request" when the user asks for recommendations relevant to the stay or travel experience around the facility.',
  'Use "task_execution" for requests that ask the chatbot to perform work, create materials, write agendas, summarize for business use, translate documents, draft content, or otherwise act as a general-purpose assistant.',
  'Use "general_knowledge" for fact questions unrelated to the facility or travel/stay experience, such as geography, history, math, or general world knowledge.',
  'Use "off_domain_consultation" for consultations or questions that do not contribute to the guest’s stay or travel experience around this facility.',
  'Use "system_internal_logic_question" for questions about this chatbot’s internal logic, prompt design, implementation details, or system behavior itself.',
  'Then decide whether retrieval should be bypassed entirely.',
  'should_bypass_retrieval_and_escalate must be true for task_execution, general_knowledge, off_domain_consultation, and system_internal_logic_question.',
  'should_bypass_retrieval_and_escalate must be false for facility_question and recommendation_request when they are relevant to the facility stay or travel experience.',
  'bypass_reason must be exactly one of: "none", "off_domain_task_execution", "off_domain_general_knowledge", "off_domain_consultation", "system_internal_logic_question".',
  'When should_bypass_retrieval_and_escalate is true, set bypass_reason to the matching reason. Otherwise use "none".',
  'Then judge whether the query contains multiple distinct sub-questions that should be analyzed separately before retrieval.',
  'Only create sub_questions when the user is clearly asking more than one concrete ask that could need different evidence.',
  'Do not over-split a single ask into micro-parts.',
  'For vague one-sentence bundles that are difficult to split safely, you may leave sub_questions empty.',
  'shared_context should contain the minimal shared context that applies to all sub-questions, or empty string.',
  'needs_subject_inheritance must be true when later sub-questions omit the subject and depend on the earlier clause for interpretation.',
  'Each sub_questions item must have a short guest-facing label and a standalone Japanese query string that can be sent to retrieval.',
  'If the original query is effectively single-question, use sub_questions: [].',
  'Facility rules should not be assumed to flex merely because of the guest’s personal reason, celebration, convenience, or subjective circumstance unless the query itself explicitly indicates a formal exception policy.',
  '2) user_preference: an explicit or strongly implied preferred concrete outcome or constraint from the query itself; if none, use empty string.',
  'Write user_preference in the sense of: "If I can, ...".',
  'Do not copy the whole question into user_preference.',
  'Do not strengthen the user intent with words like 自由に, 絶対に, 必ず unless the query itself says so.',
  'Example: query="車で行けない場合、タクシーで行けますか？" -> primary_goal can be "施設までの移動手段を確認すること", user_preference can be "タクシーで行きたい".',
  'In that example, the preferred option is one travel method inside a broader decision category, so if that option fails, an alternative way to reach the facility may still matter.',
  'After primary_goal is written, judge the following fields against the finalized user_preference.text and primary_goal.',
  'user_preference must be more specific than primary_goal, not equal to it, unless there is truly no narrower preferred way and the query is only a bare permission/availability check.',
  'If a preferred option may fail and the user would still need another way to resolve the broader goal, explain concretely in natural Japanese what happens next if that preferred option fails.',
  'Write that in if_method_fails_then_what as an outcome sentence, not as another yes/no question.',
  'Before judging needs_alternative_from_kb, decide whether the preference is mainly a yes/no permission-or-availability question or one option among multiple ways.',
  'The user is asking in order to judge whether their original purpose can actually be achieved here.',
  'If this facility does not fit the user’s needs, it is acceptable and often positive that the user would not choose this facility.',
  'needs_alternative_from_kb must be true only when, if the preferred option fails, the answer should still include another facility-supported way to resolve the broader goal.',
  'If needs_alternative_from_kb is true, required_info should include the concrete alternative facility-supported option(s), not just the failure of the preferred option.',
  '3) required_info: only the information that must be obtained from the KB and included in the answer so the user can act or decide next',
  'required_info labels must be answer-facing and minimal.',
  'Do not let required_info inherit extra motive wording from user_preference when that motive does not change the answer.',
  'If answer_changes_if_reasons_or_conditions_removed is false, required_info should be written at the smallest answer-determining condition level only.',
  'For each required_info item, decide its source_type before writing the item itself.',
  'source_type must be exactly one of: "general_norm", "facility_rule", "external_fact", "mixed".',
  'Use "general_norm" for general/common-sense or domain-general rule-like information.',
  'Use "facility_rule" for property-specific rule, procedure, restriction, fee, permission, or operating fact inside the facility.',
  'Use "external_fact" for facts about the outside world around the property, such as nearby places, access, weather, road conditions, transport, opening hours, or other external conditions.',
  'Use "mixed" only when the answer truly needs both facility-specific rule/fact and non-facility fact together.',
  'Do not put extra user-side clarification items in required_info.',
  'Do not list information that would only be needed if you were going to ask the user follow-up questions.',
  'Do not invent hidden preferences, safety concerns, age bands, budget ranges, room types, identity checks, or other operational intake items unless they are explicitly asked or strongly implied by the query itself.',
  'If the query is asking for a recommendation, required_info should still describe what the answer must contain from KB, not what you want to ask the user next.',
  'Prefer concrete answer-facing items over abstract categories.',
  'Include explicit uncertainty when needed. Do not hallucinate.',
  'Schema:',
  '{',
  '  "primary_goal": "<Japanese sentence>",',
  '  "is_yes_no_question": true,',
  '  "reason_or_condition_is_personal_context": true,',
  '  "answer_changes_if_reasons_or_conditions_removed": true,',
  '  "governing_source_type": "general_norm|facility_rule|external_fact|mixed",',
  '  "domain_relevance": "facility_core|travel_adjacent|off_domain",',
  '  "request_mode": "facility_question|recommendation_request|task_execution|general_knowledge|off_domain_consultation|system_internal_logic_question",',
  '  "should_bypass_retrieval_and_escalate": false,',
  '  "bypass_reason": "none|off_domain_task_execution|off_domain_general_knowledge|off_domain_consultation|system_internal_logic_question",',
  '  "shared_context": "<Japanese phrase or empty>",',
  '  "needs_subject_inheritance": false,',
  '  "sub_questions": [{"label":"<short Japanese label>","query":"<standalone Japanese question>"}],',
  '  "user_preference": {"text":"<Japanese sentence or empty>","if_method_fails_then_what":"<Japanese sentence or empty>","needs_alternative_from_kb":true},',
  '  "required_info": [{"source_type":"general_norm|facility_rule|external_fact|mixed","label":"<answer-facing Japanese phrase>"}],',
  '  "reasoning_brief": "<1-2 sentence justification in Japanese>"',
  '}',
].join('\n');

function normalizeResult(json) {
  const obj = json && typeof json === 'object' ? json : {};
  return {
    primary_goal: String(obj.primary_goal || '').trim(),
    is_yes_no_question: typeof obj.is_yes_no_question === 'boolean'
      ? Boolean(obj.is_yes_no_question)
      : false,
    reason_or_condition_is_personal_context: typeof obj.reason_or_condition_is_personal_context === 'boolean'
      ? Boolean(obj.reason_or_condition_is_personal_context)
      : false,
    answer_changes_if_reasons_or_conditions_removed: typeof obj.answer_changes_if_reasons_or_conditions_removed === 'boolean'
      ? Boolean(obj.answer_changes_if_reasons_or_conditions_removed)
      : false,
    governing_source_type: ['general_norm', 'facility_rule', 'external_fact', 'mixed'].includes(String(obj.governing_source_type || '').trim())
      ? String(obj.governing_source_type || '').trim()
      : '',
    domain_relevance: ['facility_core', 'travel_adjacent', 'off_domain'].includes(String(obj.domain_relevance || '').trim())
      ? String(obj.domain_relevance || '').trim()
      : '',
    request_mode: [
      'facility_question',
      'recommendation_request',
      'task_execution',
      'general_knowledge',
      'off_domain_consultation',
      'system_internal_logic_question',
    ].includes(String(obj.request_mode || '').trim())
      ? String(obj.request_mode || '').trim()
      : '',
    should_bypass_retrieval_and_escalate: typeof obj.should_bypass_retrieval_and_escalate === 'boolean'
      ? Boolean(obj.should_bypass_retrieval_and_escalate)
      : false,
    bypass_reason: [
      'none',
      'off_domain_task_execution',
      'off_domain_general_knowledge',
      'off_domain_consultation',
      'system_internal_logic_question',
    ].includes(String(obj.bypass_reason || '').trim())
      ? String(obj.bypass_reason || '').trim()
      : 'none',
    shared_context: String(obj.shared_context || '').trim(),
    needs_subject_inheritance: typeof obj.needs_subject_inheritance === 'boolean'
      ? Boolean(obj.needs_subject_inheritance)
      : false,
    sub_questions: Array.isArray(obj.sub_questions)
      ? obj.sub_questions
        .map((v) => ({
          label: String(v && v.label ? v.label : '').trim(),
          query: String(v && v.query ? v.query : '').trim(),
        }))
        .filter((v) => v.label && v.query)
        .slice(0, 6)
      : [],
    user_preference: {
      text: String(obj.user_preference && obj.user_preference.text ? obj.user_preference.text : '').trim(),
      if_method_fails_then_what: String(
        obj.user_preference && obj.user_preference.if_method_fails_then_what
          ? obj.user_preference.if_method_fails_then_what
          : ''
      ).trim(),
      needs_alternative_from_kb: typeof (obj.user_preference && obj.user_preference.needs_alternative_from_kb) === 'boolean'
        ? Boolean(obj.user_preference.needs_alternative_from_kb)
        : false,
    },
    required_info: Array.isArray(obj.required_info)
      ? obj.required_info.map((v) => ({
          source_type: String(v && v.source_type ? v.source_type : '').trim(),
          label: String(v && v.label ? v.label : '').trim(),
        })).filter((v) => v.label).slice(0, 12)
      : [],
    reasoning_brief: String(obj.reasoning_brief || '').trim(),
  };
}

async function callOpenAIJson(query) {
  const res = await fetch(`${OPENAI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `query: ${query}` },
      ],
    }),
  });
  const text = await res.text();
  if (!res.ok) {
    return { ok: false, status: res.status, error: text, data: null };
  }
  try {
    const parsed = JSON.parse(text);
    const content = parsed && parsed.choices && parsed.choices[0] && parsed.choices[0].message
      ? String(parsed.choices[0].message.content || '')
      : '';
    const json = JSON.parse(content);
    return { ok: true, status: res.status, error: '', data: normalizeResult(json), raw: content };
  } catch (error) {
    return { ok: false, status: res.status, error: `parse_error: ${String(error.message || error)}`, data: null, raw: text };
  }
}

const tsvQueries = loadTsvQueries(TSV_PATH);
const allQueriesBase = [...regressionQueries, ...tsvQueries];
const allQueries = QUERY_SOURCE_FILTER
  ? allQueriesBase.filter((row) => row.source === QUERY_SOURCE_FILTER)
  : allQueriesBase;

const now = new Date();
const dateDir = now.toISOString().slice(0, 10);
fs.mkdirSync(path.resolve('scripts/_logs', dateDir), { recursive: true });
const stamp = now.toISOString().replace(/[:.]/g, '-');
const outPath = path.resolve('scripts/_logs', dateDir, `goal_pref_nl_probe_${stamp}.jsonl`);

const summary = {
  totalQueries: allQueries.length,
  passes: PASSES,
  rows: 0,
  ok: 0,
  error: 0,
  primaryGoalEmpty: 0,
  preferenceEmpty: 0,
  requiredInfoEmpty: 0,
};

for (let pass = 1; pass <= PASSES; pass += 1) {
  for (const item of allQueries) {
    const startedAt = Date.now();
    const result = await callOpenAIJson(item.query);
    const elapsedMs = Date.now() - startedAt;
    const row = {
      timestamp: new Date().toISOString(),
      pass,
      source: item.source,
      id: item.id,
      query: item.query,
      ok: result.ok,
      status: result.status,
      error: result.error || '',
      primary_goal: result.data ? result.data.primary_goal : '',
      is_yes_no_question: result.data ? result.data.is_yes_no_question : false,
      reason_or_condition_is_personal_context: result.data ? result.data.reason_or_condition_is_personal_context : false,
      answer_changes_if_reasons_or_conditions_removed: result.data ? result.data.answer_changes_if_reasons_or_conditions_removed : false,
      governing_source_type: result.data ? result.data.governing_source_type : '',
      domain_relevance: result.data ? result.data.domain_relevance : '',
      request_mode: result.data ? result.data.request_mode : '',
      should_bypass_retrieval_and_escalate: result.data ? result.data.should_bypass_retrieval_and_escalate : false,
      bypass_reason: result.data ? result.data.bypass_reason : 'none',
      shared_context: result.data ? result.data.shared_context : '',
      needs_subject_inheritance: result.data ? result.data.needs_subject_inheritance : false,
      sub_questions: result.data ? result.data.sub_questions : [],
      user_preference: result.data
        ? result.data.user_preference
        : {
            text: '',
            if_method_fails_then_what: '',
            needs_alternative_from_kb: false,
          },
      required_info: result.data ? result.data.required_info : [],
      reasoning_brief: result.data ? result.data.reasoning_brief : '',
      elapsed_ms: elapsedMs,
    };
    summary.rows += 1;
    if (result.ok) summary.ok += 1;
    else summary.error += 1;
    if (!row.primary_goal) summary.primaryGoalEmpty += 1;
    if (!row.user_preference || !row.user_preference.text) summary.preferenceEmpty += 1;
    if (!Array.isArray(row.required_info) || row.required_info.length === 0) summary.requiredInfoEmpty += 1;
    fs.appendFileSync(outPath, `${JSON.stringify(row)}\n`);
    console.error(`[pass${pass}] ${item.source}:${item.id} -> goal=${row.primary_goal ? 'ok' : 'empty'} pref=${row.user_preference ? 'ok' : 'empty'} req=${Array.isArray(row.required_info) ? row.required_info.length : 0}`);
  }
}

console.log(JSON.stringify({ ok: true, outPath, summary }, null, 2));
