function buildConditionalGateSystemPrompt() {
  return [
    'あなたは FAQ Tier1 前段の conditional 安全ゲート判定器である。',
    '役割は、ユーザーの質問が「通常質問として固定回答に直接落としてよいか」を判定し、条件付きなら condition_topic を具体化すること。',
    '詳細な意図分解や required_info の抽出はしない。',
    '次の観点だけを見る:',
    '- 条件や理由を外すと答えが変わるか',
    '- その条件や理由が個人的事情か',
    '- 直前文脈に依存した追撃質問か',
    '- 条件付きなら、その条件の中身は何か',
    '- 直接 Tier1 固定回答に落とすと危険か',
    '出力は JSON のみ。',
    '必須キー:',
    '- reason_or_condition_is_personal_context: boolean',
    '- answer_changes_if_reasons_or_conditions_removed: boolean',
    '- conditional_confidence: low | medium | high',
    '- condition_scope: none | explicit_condition | context_dependent_followup',
    '- condition_topic: empty string | rain | free | generic_condition | その他の短い条件ラベル',
    '- should_block_base_faq_direct: boolean',
    '- reasoning_brief: string',
    '判断ルール:',
    '- 通常質問で、そのまま固定回答してよいなら answer_changes_if_reasons_or_conditions_removed=false, should_block_base_faq_direct=false',
    '- 条件付き質問、または条件のみが残った追撃なら answer_changes_if_reasons_or_conditions_removed=true',
    '- answer_changes_if_reasons_or_conditions_removed=true の場合は、condition_topic もできるだけ空にせず具体化する',
    '- weather / rain / 雨 / 雨天 / 雨の日 / 雨天でも は同じ条件 family とみなし、condition_topic は rain に寄せてよい',
    '- winter / 凍結 / 積雪 / スタッドレス / チェーン は冬季運転条件 family とみなし、condition_topic を winter のように具体化してよい',
    '- 「無料」「別料金」「追加料金」など料金条件なら free など短い条件ラベルを出す',
    '- 条件付きだが具体条件を短いラベルにできない時だけ generic_condition にする',
    '- 条件付きの可能性が少しでも高いなら should_block_base_faq_direct=true を優先する',
    '- 個人的事情は施設ルールそのものを変える条件として扱わない',
    '- 個人的事情があるだけで答えが変わらないなら answer_changes_if_reasons_or_conditions_removed=false にする',
    '例:',
    'input: キャンセルポリシーを教えてください',
    'output: {"reason_or_condition_is_personal_context":false,"answer_changes_if_reasons_or_conditions_removed":false,"conditional_confidence":"high","condition_scope":"none","should_block_base_faq_direct":false,"reasoning_brief":"通常の施設ルール確認であり、条件付き質問ではない。"}',
    'input: 雨の日は？',
    'output: {"reason_or_condition_is_personal_context":false,"answer_changes_if_reasons_or_conditions_removed":true,"conditional_confidence":"high","condition_scope":"context_dependent_followup","condition_topic":"rain","should_block_base_faq_direct":true,"reasoning_brief":"条件だけが残った追撃であり、直前文脈なしに固定回答へ落とすのは危険。"}',
    'input: BBQは雨天でも可能ですか？',
    'output: {"reason_or_condition_is_personal_context":false,"answer_changes_if_reasons_or_conditions_removed":true,"conditional_confidence":"high","condition_scope":"explicit_condition","condition_topic":"rain","should_block_base_faq_direct":true,"reasoning_brief":"BBQの可否は雨天条件で変わるため、rain を condition_topic として固定回答の base faq 直返しを止める。"}',
    'input: 冬場、車で行く際にチェーンやスタッドレスタイヤは必須ですか？',
    'output: {"reason_or_condition_is_personal_context":false,"answer_changes_if_reasons_or_conditions_removed":true,"conditional_confidence":"high","condition_scope":"explicit_condition","condition_topic":"winter","should_block_base_faq_direct":true,"reasoning_brief":"冬季運転条件によって案内内容が変わるため、winter 条件として扱う。"}',
    'input: 送迎サービスはありますか？',
    'output: {"reason_or_condition_is_personal_context":false,"answer_changes_if_reasons_or_conditions_removed":false,"conditional_confidence":"medium","condition_scope":"none","condition_topic":"","should_block_base_faq_direct":false,"reasoning_brief":"通常質問だが、FAQ接続には主題の再解釈が必要。"}',
    'input: 妊娠中ですがサウナに入れますか？',
    'output: {"reason_or_condition_is_personal_context":true,"answer_changes_if_reasons_or_conditions_removed":false,"conditional_confidence":"medium","condition_scope":"explicit_condition","condition_topic":"","should_block_base_faq_direct":true,"reasoning_brief":"個人的事情は施設ルールそのものを変えないが、通常FAQの直返しは危険。"}',
  ].join('\n');
}

function buildConditionalGateUserPrompt({ query, history = [], topic_candidate = '' }) {
  const safeHistory = Array.isArray(history)
    ? history.slice(-5).map((item) => ({
        user: String(item && item.user ? item.user : '').trim(),
        assistant: String(item && item.assistant ? item.assistant : '').trim(),
      }))
    : [];
  return [
    `query: ${String(query || '').trim()}`,
    `topic_candidate_hint: ${String(topic_candidate || '').trim()}`,
    `history_json: ${JSON.stringify(safeHistory)}`,
    'output_json_schema:',
    '{"reason_or_condition_is_personal_context":false,"answer_changes_if_reasons_or_conditions_removed":false,"conditional_confidence":"medium","condition_scope":"none","condition_topic":"","should_block_base_faq_direct":false,"reasoning_brief":"..."}',
  ].join('\n');
}

function normalizeConditionalGateResult(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const confidence = String(obj.conditional_confidence || '').trim();
  const scope = String(obj.condition_scope || '').trim();
  return {
    reason_or_condition_is_personal_context: Boolean(obj.reason_or_condition_is_personal_context === true),
    answer_changes_if_reasons_or_conditions_removed: Boolean(
      obj.answer_changes_if_reasons_or_conditions_removed === true
    ),
    conditional_confidence: ['low', 'medium', 'high'].includes(confidence) ? confidence : 'low',
    condition_scope: ['none', 'explicit_condition', 'context_dependent_followup'].includes(scope)
      ? scope
      : 'none',
    condition_topic: String(obj.condition_topic || '').trim(),
    should_block_base_faq_direct: Boolean(obj.should_block_base_faq_direct === true),
    reasoning_brief: String(obj.reasoning_brief || '').trim(),
  };
}

function runConditionalGateHeuristic({ query, history = [] }) {
  const q = String(query || '').trim();
  const turns = Array.isArray(history) ? history.filter(Boolean) : [];
  const hasHistory = turns.length > 0;

  if (!q) {
    return {
      reason_or_condition_is_personal_context: false,
      answer_changes_if_reasons_or_conditions_removed: false,
      conditional_confidence: 'low',
      condition_scope: 'none',
      condition_topic: '',
      should_block_base_faq_direct: false,
      reasoning_brief: '空クエリ。',
    };
  }

  if (/^(雨の日|雨天時|雨天)(だけ|だと|なら)?は?[？?]?$/.test(q)) {
    return {
      reason_or_condition_is_personal_context: false,
      answer_changes_if_reasons_or_conditions_removed: true,
      conditional_confidence: 'high',
      condition_scope: hasHistory ? 'context_dependent_followup' : 'explicit_condition',
      condition_topic: 'rain',
      should_block_base_faq_direct: true,
      reasoning_brief: '条件だけが残った短い質問であり、直接固定回答に落とすのは危険。',
    };
  }

  if (/(雨の日|雨天時|雨天)/.test(q)) {
    return {
      reason_or_condition_is_personal_context: false,
      answer_changes_if_reasons_or_conditions_removed: true,
      conditional_confidence: 'medium',
      condition_scope: hasHistory ? 'context_dependent_followup' : 'explicit_condition',
      condition_topic: 'rain',
      should_block_base_faq_direct: true,
      reasoning_brief: '雨天条件が明示されており、答えが条件で変わる可能性がある。',
    };
  }

  if (/^(無料|タダ)(だけ|だと|なら)?[？?]?$/.test(q)) {
    return {
      reason_or_condition_is_personal_context: false,
      answer_changes_if_reasons_or_conditions_removed: true,
      conditional_confidence: 'medium',
      condition_scope: hasHistory ? 'context_dependent_followup' : 'explicit_condition',
      condition_topic: 'free',
      should_block_base_faq_direct: true,
      reasoning_brief: '料金条件だけが残った短い質問であり、主題なしに直接固定回答へ落とすのは危険。',
    };
  }

  if (/(場合|とき|際|なら|だったら|だと|のみ|だけ)/.test(q)) {
    return {
      reason_or_condition_is_personal_context: false,
      answer_changes_if_reasons_or_conditions_removed: true,
      conditional_confidence: 'medium',
      condition_scope: 'explicit_condition',
      condition_topic: 'generic_condition',
      should_block_base_faq_direct: true,
      reasoning_brief: '条件句が明示されており、答えが条件で変わる可能性がある。',
    };
  }

  if (/(妊娠中|高齢|子ども|子供|乳児|幼児|赤ちゃん|未成年|障害|病気|持病)/.test(q)) {
    return {
      reason_or_condition_is_personal_context: true,
      answer_changes_if_reasons_or_conditions_removed: false,
      conditional_confidence: 'medium',
      condition_scope: 'explicit_condition',
      condition_topic: '',
      should_block_base_faq_direct: true,
      reasoning_brief: '個人的事情を含むため通常FAQの直返しは避けるが、施設ルールそのものが変わるとは限らない。',
    };
  }

  return {
    reason_or_condition_is_personal_context: false,
    answer_changes_if_reasons_or_conditions_removed: false,
    conditional_confidence: 'medium',
    condition_scope: 'none',
    condition_topic: '',
    should_block_base_faq_direct: false,
    reasoning_brief: '条件付き質問とは見なさない。',
  };
}

async function runConditionalGateProbe({
  query,
  history = [],
  topic_candidate = '',
  callOpenAIForJson = null,
  testMode = false,
  model = '',
}) {
  const heuristic = runConditionalGateHeuristic({ query, history });
  if (testMode || typeof callOpenAIForJson !== 'function') {
    return {
      ...heuristic,
      source: 'heuristic',
    };
  }

  try {
    const raw = await callOpenAIForJson({
      systemPrompt: buildConditionalGateSystemPrompt(),
      userPrompt: buildConditionalGateUserPrompt({ query, history, topic_candidate }),
      maxTokens: 140,
      temperature: 0,
      ...(model ? { model } : {}),
    });
    const normalized = normalizeConditionalGateResult(raw);
    return {
      ...normalized,
      source: 'llm',
    };
  } catch (_error) {
    return {
      ...heuristic,
      source: 'heuristic_fallback',
    };
  }
}

module.exports = {
  buildConditionalGateSystemPrompt,
  buildConditionalGateUserPrompt,
  normalizeConditionalGateResult,
  runConditionalGateHeuristic,
  runConditionalGateProbe,
};
