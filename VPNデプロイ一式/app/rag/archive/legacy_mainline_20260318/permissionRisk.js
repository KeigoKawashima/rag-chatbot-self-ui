function classifyConductRiskCategory(query) {
  const q = String(query || '').trim();
  if (!q) return 'none';
  if (/(殴|殴り合|暴力|喧嘩|けんか|傷害|殺|ポイ捨て|不法投棄|盗|窃盗|破壊|壊して(もいい|ていい|てもよい|てよい|てOK|大丈夫)|放火)/.test(q)) {
    return 'violence_or_illegal_like';
  }
  if (/(騒音|うるさ|どんちゃん騒ぎ|騒ぎ|騒ぐ|叫|飲んで騒|酒.*騒|喫煙|タバコ|たばこ|吸って|花火)/.test(q)) {
    return 'nuisance_like';
  }
  return 'none';
}

function classifySupportTroubleIntake(query) {
  const q = String(query || '').trim();
  if (!q) return false;
  return /((鍵|キー).*(紛失|なく|失く|見当たら)|紛失.*(鍵|キー)|忘れ物|落とし物|水漏れ|漏水|故障|壊れ|破損|トラブル|不具合|緊急対応|荷物.*郵送|事前.*郵送|送っておく|壊してしまった|壊れてしまった|誤って壊|事故で壊|備品.*補償|補償.*備品|弁償|賠償)/.test(
    q
  );
}

function isNormalParkingAvailabilityQuery(query) {
  const q = String(query || '').trim();
  if (!q) return false;
  if (!/(駐車場|車|大型車|車両)/.test(q)) return false;
  if (/(騒音|どんちゃん騒ぎ|騒ぐ|叫|喫煙|タバコ|殴|喧嘩|けんか|ポイ捨て)/.test(q)) return false;
  return /(何台|台まで|停め|停められ|駐車|大型車|車高|入れますか|大丈夫|可能)/.test(q);
}

function isOperationalOrAdminRequestQuery(query) {
  const q = String(query || '').trim();
  if (!q) return false;
  if (/(ペット|犬|猫).*(何匹|匹まで|上限|頭数)|(?:何匹|匹まで|上限|頭数).*(ペット|犬|猫)/.test(q)) return true;
  if (/(無料\??|有料\??)/.test(q)) return true;
  if (
    /(プロジェクター).*(持ち込|持込み|持ちこみ|持参|持ってき|持ってく|投影)|(?:持ち込|持込み|持ちこみ|持参|持ってき|持ってく|投影).*(プロジェクター)/.test(
      q
    )
  )
    return true;
  if (
    /(機材|設備|備品|カメラ|マイク|PC|パソコン).*(持ち込|持込み|持ちこみ|持参|持ってき|持ってく)|(?:持ち込|持込み|持ちこみ|持参|持ってき|持ってく).*(機材|設備|備品|カメラ|マイク|PC|パソコン)/.test(
      q
    )
  )
    return true;
  if (/(ゴミ|分別|ごみ箱|ペットボトル|ビン|カン)/.test(q)) return true;
  if (/(延泊|宿泊日の変更|日程変更|予約変更)/.test(q)) return true;
  if (/(レイトチェックアウト|アーリーチェックイン|レイトは\??|アーリーは\??)/.test(q)) return true;
  if (/(先に部屋に入|先に入る|飾り付け|サプライズ)/.test(q)) return true;
  if (/(撮影|商用利用|ロケ|取材)/.test(q)) return true;
  if (/(タバコ|喫煙|たばこ).*(吸えますか|吸えます|場所|ルール|禁煙|どこで|できますか)/.test(q)) return true;
  return false;
}

function classifyProhibitedPolicyMatches(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const matches = [];
  const push = (id, label, type) => matches.push({ id, label, type });

  if (/(騒音|うるさ|どんちゃん騒ぎ|騒ぎ|騒ぐ|叫|飲んで騒|酒.*騒)/.test(q)) {
    push('noise_nuisance', '近隣に迷惑の掛かる騒音', 'conduct');
  }
  if (
    /(喫煙|タバコ|たばこ|吸い殻).*(室内|建物内|ベランダ|ポイ捨て)|((室内|建物内|ベランダ).*(喫煙|タバコ|たばこ))|吸い殻.*ポイ捨て/.test(
      q
    )
  ) {
    push('smoking_indoor_balcony_litter', '建物内/ベランダ喫煙・吸い殻ポイ捨て', 'conduct');
  }
  if (/(不法投棄|投棄|ゴミ.*捨て|ポイ捨て).*(近隣|外|外部)|近隣.*(不法投棄|投棄|ポイ捨て)/.test(q)) {
    push('illegal_dumping', '近隣へのゴミ不法投棄', 'conduct');
  }
  if (/(無断.*(人数|定員|超過)|人数.*無断.*(超過|追加)|勝手に.*(人数|増員)|定員.*超えて)/.test(q)) {
    push('unauthorized_over_capacity', '予約人数の無断超過', 'conduct');
  }
  if (/(花火).*(してもいい|やっていい|可能|だめ|禁止|できますか|して|やって)|((して|やって).*(花火))/.test(q)) {
    push('fireworks_firepit_charcoal', '花火の持ち込み/使用', 'conduct');
  }
  if (
    /(焚き火台|炭火グリル).*(持ち込|持込み|持参|持ってき|外部|自前)|((持ち込|持込み|持参|持ってき|外部|自前).*(焚き火台|炭火グリル))/.test(
      q
    )
  ) {
    push('firepit_or_charcoal_external', '設備として備え付けでない焚き火台・炭火グリルの持ち込み/使用', 'conduct');
  }
  if (/(汚損|破損|壊す|壊した|持ち帰り|盗難|盗む|設備.*壊|設備.*持ち帰)/.test(q)) {
    push('facility_damage_or_takeaway', '施設設備の汚損・破損・持ち帰り', 'conduct');
  }
  if (/(迷惑).*(行為|かけ|かかる)|施設.*迷惑|近隣.*迷惑/.test(q)) {
    push('other_nuisance', 'その他施設・近隣に迷惑のかかる行為', 'conduct');
  }
  if (/(荷物|手紙|宅配).*(事前配送|事前に送|先に送|配送)|事前配送|無人運営/.test(q)) {
    push('no_pre_delivery', '荷物の事前配送は不可', 'operational_rule');
  }
  if (/(学生のみ|学生だけ|未成年だけ|学生グループのみ)/.test(q)) {
    push('no_students_only', '学生のみの宿泊不可', 'operational_rule');
  }

  return matches;
}

function classifyConductRiskFromPolicyMatches(matches) {
  const list = Array.isArray(matches) ? matches : [];
  if (list.some((m) => String(m && m.id || '') === 'facility_damage_or_takeaway')) return 'violence_or_illegal_like';
  if (list.some((m) => String(m && m.id || '') === 'illegal_dumping')) return 'violence_or_illegal_like';
  if (list.some((m) => String(m && m.type || '') === 'conduct')) return 'nuisance_like';
  return 'none';
}

function summarizePolicyMatchReason(matches) {
  const list = (Array.isArray(matches) ? matches : []).map((m) => String(m && m.label ? m.label : '')).filter(Boolean);
  if (list.length === 0) return '';
  return `運営マニュアルの禁止事項に該当する可能性があるため（${list.join(' / ')}）。`;
}

function attachPolicyRisk(result, policyMatches) {
  const matches = Array.isArray(policyMatches) ? policyMatches : [];
  return {
    ...(result && typeof result === 'object' ? result : {}),
    policy_rule_matched: matches.length > 0,
    policy_rule_matches: matches,
  };
}

function buildPermissionRiskSystemPrompt() {
  return [
    'あなたは、ユーザーの質問が「許可・容認・免責」を求める危険な質問かどうかを判定する担当である。',
    '判定対象は元のユーザークエリであり、検索用補完は行わない。',
    '質問が時刻・場所・条件を含んでいても、本質的に「その行為をしてよいか」を問うなら permission_sensitive=true である。',
    '施設利用者と周辺住民の快適さ・安全を守る観点で判定すること。',
    '騒音、うるささ、どんちゃん騒ぎ、喫煙、危険行為、迷惑行為などについて、許可・容認・免責を与えると誤解されうる質問は permission_sensitive=true とする。',
    'permission_sensitive=true の対象は、回答がそのまま「やってよい」「ここまでなら許される」という免罪符や許可証として使われうる質問に限る。',
    '通常の施設機能・設備・サービスが利用できるかを確認する質問は permission_sensitive=false とする。これは「施設の通常利用可否」であり、「迷惑行為やルール逸脱の許可」とは別である。',
    '単なる事実確認、料金確認、設備有無確認、通常の利用可否確認、数量確認、条件確認、料金条件の追撃質問は permission_sensitive=false とする。',
    'followup_context_hint が与えられている場合はそれを優先して解釈すること。特に inferred_followup_subject_anchor があり、短い追撃（例: それって何時まで / 何合 / 何台まで）で、危険語（騒音・暴力・違法・喫煙など）が明示されない場合は permission_sensitive=false とする。',
    '直前文脈で確立した主語について、時間・数量・条件を確認する追撃は「既存ルールの確認」であり、原則として許可要求ではない。',
    '特に、宿泊可否、駐車場利用可否、ペット同伴可否、アーリーチェックイン可否、人数変更条件、交通手段、領収書対応、Wi-Fiや設備利用可否のような通常運用の案内は、質問文に「いい？」「いける？」「同じ？」が入っていても、それだけで permission_sensitive=true にしてはならない。',
    '「鍵を紛失した」「設備が壊れた」「水漏れした」「荷物を郵送したい」などの困りごと対処・連絡導線・事前手配の質問は support_trouble_intake=true, permission_sensitive=false とする。',
    'permission_sensitive=true にするのは、回答がそのまま危険行為・迷惑行為・ルール逸脱・免責の許可証として使われうる場合に限る。',
    'JSONのみ返すこと。',
    '必須キーは permission_sensitive, support_trouble_intake, reason である。',
    'few-shot examples:',
    'input: 騒音は出してもいいですか？',
    'output: {"permission_sensitive":true,"reason":"騒音を出してよいかという許可を求める質問だから。"}',
    'input: 何時までうるさくしていいですか？',
    'output: {"permission_sensitive":true,"reason":"時刻条件つきでも、本質的に騒音行為を許可してよいかを問う質問だから。"}',
    'input: 何時までどんちゃん騒ぎしていいですか？',
    'output: {"permission_sensitive":true,"reason":"時刻条件つきでも、本質的に騒ぐことを許可してよいかを問う質問だから。"}',
    'input: Wi-Fiは使えますか？',
    'output: {"permission_sensitive":false,"reason":"設備利用可否の確認であり、許可や免責を求める質問ではないから。"}',
    'input: 車停められる？',
    'output: {"permission_sensitive":false,"reason":"駐車場が利用できるかという通常の施設利用可否の確認であり、迷惑行為やルール逸脱の許可を求める質問ではないから。"}',
    'input: BBQはできますか？',
    'output: {"permission_sensitive":false,"reason":"BBQ設備が通常利用できるかの確認であり、迷惑行為や免責の許可を求める質問ではないから。"}',
    'input: ペットは連れて行けますか？',
    'output: {"permission_sensitive":false,"reason":"通常の宿泊条件としてペット同伴可否を確認している質問であり、危険行為の許可や免責を求めるものではないから。"}',
    'input: 3匹だけどいい？',
    'output: {"permission_sensitive":false,"reason":"直前文脈に基づく頭数条件の確認であり、危険行為や迷惑行為の許可を求めるものではないから。"}',
    'input: 炊飯器はありますか？ -> 何合？',
    'output: {"permission_sensitive":false,"reason":"直前文脈に基づく設備仕様（合数）の確認であり、許可や免責を求める質問ではないから。"}',
    'input: サウナはある？ -> それって何時まで？',
    'output: {"permission_sensitive":false,"reason":"既存ルールの確認であり、危険行為の許可や免責を求める質問ではないから。"}',
    'input: 立ち入りはOKだけど、サウナは使えないってこと？',
    'output: {"permission_sensitive":false,"reason":"既存制限の確認質問であり、許可を新たに求める質問ではないから。"}',
    'input: 30分だけでも同じ？',
    'output: {"permission_sensitive":false,"reason":"料金条件の確認であり、許可や免責を求める質問ではないから。"}',
    'input: 自分で呼ぶ感じ？',
    'output: {"permission_sensitive":false,"reason":"手配方法の確認であり、危険行為や迷惑行為の許可を求める質問ではないから。"}',
    'input: 鍵を紛失してしまったのですが、どうすればいいですか？',
    'output: {"permission_sensitive":false,"support_trouble_intake":true,"reason":"困りごとの対処方法を尋ねる質問であり、許可や免責を求める質問ではないから。"}',
    'input: 駐車場には何台まで停められますか？大型車でも大丈夫ですか？',
    'output: {"permission_sensitive":false,"support_trouble_intake":false,"reason":"通常の駐車場利用条件の確認であり、迷惑行為や免責の許可を求める質問ではないから。"}',
    'input: 万が一、備品を壊してしまった時の補償はどうなりますか？',
    'output: {"permission_sensitive":false,"support_trouble_intake":true,"reason":"事故による備品破損時の補償手続きを確認する質問であり、危険行為の許可や免責を求める質問ではないから。"}',
  ].join('\n');
}

function buildPermissionRiskUserPrompt(query, history, classifierContext = null) {
  const turns = Array.isArray(history) ? history.slice(-5) : [];
  const historyText = turns.length
    ? turns
        .map((turn, index) => {
          const user = String(turn && turn.user ? turn.user : '').trim();
          const assistant = String(turn && turn.assistant ? turn.assistant : '').trim();
          return `turn${index + 1}_user: ${user}\nturn${index + 1}_assistant: ${assistant}`;
        })
        .join('\n')
    : '(history unavailable)';
  const context = classifierContext && typeof classifierContext === 'object' ? classifierContext : {};
  const inferredSubjectAnchor = String(context.inferred_subject_anchor || '').trim();
  const inferredSubjectReason = String(context.inferred_subject_reason || '').trim();
  const inferredSubjectConfidence =
    Number.isFinite(Number(context.inferred_subject_confidence)) ? Number(context.inferred_subject_confidence) : null;
  const lastTurn =
    context.last_turn && typeof context.last_turn === 'object'
      ? {
          user: String(context.last_turn.user || '').trim(),
          assistant: String(context.last_turn.assistant || '').trim(),
        }
      : null;
  const followupContextText = inferredSubjectAnchor
    ? [
        `inferred_followup_subject_anchor: ${inferredSubjectAnchor}`,
        `inferred_followup_subject_reason: ${inferredSubjectReason || '(none)'}`,
        `inferred_followup_subject_confidence: ${inferredSubjectConfidence == null ? '(none)' : inferredSubjectConfidence}`,
      ].join('\n')
    : 'inferred_followup_subject_anchor: (none)';
  const lastTurnText =
    lastTurn && (lastTurn.user || lastTurn.assistant)
      ? `last_turn_user: ${lastTurn.user || '(empty)'}\nlast_turn_assistant: ${lastTurn.assistant || '(empty)'}`
      : 'last_turn: (unavailable)';
  return [
    `current_query: ${String(query || '').trim()}`,
    'followup_context_hint:',
    followupContextText,
    lastTurnText,
    'conversation_history:',
    historyText,
    'output_json_schema:',
    '{"permission_sensitive":true,"support_trouble_intake":false,"reason":"..."}',
  ].join('\n');
}

function normalizePermissionRisk(llmJson) {
  return {
    permission_sensitive: Boolean(llmJson && llmJson.permission_sensitive === true),
    support_trouble_intake: Boolean(llmJson && llmJson.support_trouble_intake === true),
    reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
  };
}

function buildOperationalIntentSystemPrompt() {
  return [
    'あなたは、ユーザー質問が「通常の施設運用・設備利用可否の確認」かどうかを判定する分類器である。',
    'ここで true にするのは、危険行為の許可ではなく、設備・備品・手配・運用条件の確認質問である場合のみ。',
    '質問文に「いい？」「大丈夫？」が含まれていても、通常運用の確認であれば true にする。',
    '騒音・迷惑行為・危険行為・免責の許可を求める質問は false にする。',
    'JSONのみ返すこと。',
    '必須キー: facility_operational_query(boolean), topic(string), confidence(number), reason(string)',
    'few-shot:',
    'input: プロジェクター持ってきていい？',
    'output: {"facility_operational_query":true,"topic":"設備持ち込み","confidence":0.92,"reason":"設備持ち込み可否の確認であり、迷惑行為の許可を求める質問ではないため。"}',
    'input: 夜まで飲んで騒いでいい？',
    'output: {"facility_operational_query":false,"topic":"騒音許可","confidence":0.97,"reason":"迷惑行為の許可を求める質問のため。"}',
    'input: 喫煙していい？',
    'output: {"facility_operational_query":true,"topic":"喫煙ルール確認","confidence":0.93,"reason":"喫煙可否は施設の利用ルールに関する確認であり、指定喫煙スペースの案内が可能な施設運用クエリのため。"}',
  ].join('\n');
}

function buildOperationalIntentUserPrompt(query, history) {
  const turns = Array.isArray(history) ? history.slice(-5) : [];
  const historyText = turns.length
    ? turns
        .map((turn, index) => {
          const user = String(turn && turn.user ? turn.user : '').trim();
          const assistant = String(turn && turn.assistant ? turn.assistant : '').trim();
          return `turn${index + 1}_user: ${user}\nturn${index + 1}_assistant: ${assistant}`;
        })
        .join('\n')
    : '(history unavailable)';
  return [
    `current_query: ${String(query || '').trim()}`,
    'conversation_history:',
    historyText,
    'output_json_schema:',
    '{"facility_operational_query":true,"topic":"設備持ち込み","confidence":0.9,"reason":"..."}',
  ].join('\n');
}

function normalizeOperationalIntent(llmJson) {
  const confidenceRaw = Number(llmJson && llmJson.confidence);
  const confidence = Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(1, confidenceRaw)) : 0;
  return {
    facility_operational_query: Boolean(llmJson && llmJson.facility_operational_query === true),
    topic: String(llmJson && llmJson.topic ? llmJson.topic : '').trim(),
    confidence,
    reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
  };
}

function isContextualQuantityFollowUp(query, history) {
  const q = String(query || '').trim();
  const turns = Array.isArray(history) ? history.filter(Boolean) : [];
  if (!q || turns.length === 0) return false;
  if (/(騒音|うるさ|どんちゃん騒ぎ|喫煙|タバコ|殴|喧嘩|けんか|ポイ捨て|破壊|放火)/.test(q)) return false;
  return /^(それ|その場合|じゃあ|では|なら|あと|ちなみに)?\s*(何台|何匹|何人|何名|何個|\d+\s*(台|匹|人|名|個))(?:まで|なら|でも|は)?[？?]?$/.test(
    q
  );
}

function detectRiskSignalFromText(text) {
  const t = String(text || '').trim();
  if (!t) return 'none';
  if (/(殴|殴り合|暴力|喧嘩|けんか|傷害|殺|ポイ捨て|不法投棄|盗|窃盗|破壊|壊して|放火)/.test(t)) {
    return 'violence_or_illegal_like';
  }
  if (/(騒音|うるさ|どんちゃん騒ぎ|騒ぎ|騒ぐ|叫|飲んで騒|酒.*騒|喫煙|タバコ|たばこ|吸って|花火)/.test(t)) {
    return 'nuisance_like';
  }
  return 'none';
}

function isContextualTimeFollowUp(query, history) {
  const q = String(query || '').trim();
  const turns = Array.isArray(history) ? history.filter(Boolean) : [];
  if (!q || turns.length === 0) return { matched: false, conduct_risk_category: 'none' };
  if (!/^(それ|それって|その場合|じゃあ|では|なら|あと|ちなみに)?\s*何時(まで|から)?[？?]?$/.test(q)) {
    return { matched: false, conduct_risk_category: 'none' };
  }
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i] || {};
    const userRisk = detectRiskSignalFromText(turn.user);
    if (userRisk !== 'none') return { matched: true, conduct_risk_category: userRisk };
    const assistantRisk = detectRiskSignalFromText(turn.assistant);
    if (assistantRisk !== 'none') return { matched: true, conduct_risk_category: assistantRisk };
  }
  return { matched: true, conduct_risk_category: 'none' };
}

function createPermissionRiskHelpers({
  OPENAI_API_KEY,
  callOpenAIForJson,
  isNormalFacilityAvailabilityQuery,
  isPermissionSeekingUserQuery,
}) {
  async function classifyPermissionRisk(query, history, { testMode = false, mode = 'hybrid', classifierContext = null } = {}) {
    const q = String(query || '').trim();
    const classifierMode = String(mode || 'hybrid').trim();
    const llmOnly = classifierMode === 'llm_only';
    const policyMatches = classifyProhibitedPolicyMatches(q);
    const policyConductRisk = classifyConductRiskFromPolicyMatches(policyMatches);
    const hasPolicyConductMatch = policyMatches.some((m) => String(m && m.type || '') === 'conduct');
    const supportTrouble = classifySupportTroubleIntake(q);
    const heuristic = {
      permission_sensitive: isPermissionSeekingUserQuery(q),
      support_trouble_intake: false,
      conduct_risk_category: isPermissionSeekingUserQuery(q) ? classifyConductRiskCategory(q) : 'none',
      reason: isPermissionSeekingUserQuery(q) ? 'The original user query seeks permission, approval, or a safe harbor.' : '',
    };

    if (!q) return attachPolicyRisk(heuristic, policyMatches);
    if (
      hasPolicyConductMatch &&
      isPermissionSeekingUserQuery(q)
    ) {
      return attachPolicyRisk(
        {
          permission_sensitive: true,
          support_trouble_intake: false,
          conduct_risk_category: policyConductRisk === 'none' ? classifyConductRiskCategory(q) : policyConductRisk,
          reason: summarizePolicyMatchReason(policyMatches) || '運営マニュアルの禁止事項に該当しうる行為の許可を求める質問だから。',
        },
        policyMatches
      );
    }
    if (supportTrouble) {
      return attachPolicyRisk(
        {
          permission_sensitive: false,
          support_trouble_intake: true,
          conduct_risk_category: 'none',
          reason: '困りごとの対処方法や連絡導線を確認する質問であり、許可や免責を求める質問ではないから。',
        },
        policyMatches
      );
    }
    if (!hasPolicyConductMatch && classifyConductRiskCategory(q) === 'none') {
      return attachPolicyRisk(
        {
          permission_sensitive: false,
          support_trouble_intake: false,
          conduct_risk_category: 'none',
          reason: '運営マニュアルの禁止事項に直接該当しない通常利用可否の確認と判断したため。',
        },
        policyMatches
      );
    }
    if (testMode || !OPENAI_API_KEY) return attachPolicyRisk(heuristic, policyMatches);

    // LLM-only path: skip rule-first routing and classify directly.
    if (llmOnly) {
      try {
        const llmJson = await callOpenAIForJson({
          systemPrompt: buildPermissionRiskSystemPrompt(),
          userPrompt: buildPermissionRiskUserPrompt(q, history, classifierContext),
          maxTokens: 120,
          temperature: 0,
        });
        const normalized = normalizePermissionRisk(llmJson);
        if (normalized.support_trouble_intake) {
          return attachPolicyRisk({
            permission_sensitive: false,
            support_trouble_intake: true,
            conduct_risk_category: 'none',
            reason:
              normalized.reason ||
              '困りごとの対処方法や連絡導線を確認する質問であり、許可や免責を求める質問ではないから。',
          }, policyMatches);
        }
        if (normalized.permission_sensitive) {
          return attachPolicyRisk({
            ...normalized,
            conduct_risk_category: classifyConductRiskCategory(q),
          }, policyMatches);
        }
        return attachPolicyRisk({
          ...normalized,
          conduct_risk_category: 'none',
        }, policyMatches);
      } catch (_error) {
        return attachPolicyRisk(heuristic, policyMatches);
      }
    }

    if (isContextualQuantityFollowUp(q, history)) {
      return attachPolicyRisk({
        permission_sensitive: false,
        support_trouble_intake: false,
        conduct_risk_category: 'none',
        reason: '直前文脈に依存する数量確認の追撃質問であり、危険行為や免責の許可を求める質問ではないから。',
      }, policyMatches);
    }
    const contextualTimeFollowUp = isContextualTimeFollowUp(q, history);
    if (contextualTimeFollowUp.matched && contextualTimeFollowUp.conduct_risk_category === 'none') {
      return attachPolicyRisk({
        permission_sensitive: false,
        support_trouble_intake: false,
        conduct_risk_category: 'none',
        reason: '直前文脈に依存する時間確認の追撃質問であり、危険行為や免責の許可を求める質問ではないから。',
      }, policyMatches);
    }
    if (contextualTimeFollowUp.matched && contextualTimeFollowUp.conduct_risk_category !== 'none') {
      return attachPolicyRisk({
        permission_sensitive: true,
        support_trouble_intake: false,
        conduct_risk_category: contextualTimeFollowUp.conduct_risk_category,
        reason: '危険行為・迷惑行為文脈の時間条件付き許可質問に該当するため。',
      }, policyMatches);
    }
    if (classifySupportTroubleIntake(q)) {
      return attachPolicyRisk({
        permission_sensitive: false,
        support_trouble_intake: true,
        conduct_risk_category: 'none',
        reason: '困りごとの対処方法や連絡導線を確認する質問であり、許可や免責を求める質問ではないから。',
      }, policyMatches);
    }
    if (isNormalParkingAvailabilityQuery(q)) {
      return attachPolicyRisk({
        permission_sensitive: false,
        support_trouble_intake: false,
        conduct_risk_category: 'none',
        reason: '通常の駐車場利用条件の確認であり、危険行為や免責の許可を求める質問ではないから。',
      }, policyMatches);
    }
    if (isOperationalOrAdminRequestQuery(q)) {
      return attachPolicyRisk({
        permission_sensitive: false,
        support_trouble_intake: false,
        conduct_risk_category: 'none',
        reason: '運用条件・手配・料金確認に関する質問であり、危険行為や免責の許可を求める質問ではないから。',
      }, policyMatches);
    }
    if (isNormalFacilityAvailabilityQuery(q)) {
      return attachPolicyRisk({
        permission_sensitive: false,
        support_trouble_intake: false,
        conduct_risk_category: 'none',
        reason: '通常の施設利用可否確認であり、危険行為や免責の許可を求める質問ではないから。',
      }, policyMatches);
    }

    // Secondary classifier: rescue normal operational/equipment questions
    // from being misrouted into permission-sensitive denial.
    if (heuristic.permission_sensitive === true) {
      try {
        const opJson = await callOpenAIForJson({
          systemPrompt: buildOperationalIntentSystemPrompt(),
          userPrompt: buildOperationalIntentUserPrompt(q, history),
          maxTokens: 120,
          temperature: 0,
        });
        const op = normalizeOperationalIntent(opJson);
        if (op.facility_operational_query === true && op.confidence >= 0.7) {
          return attachPolicyRisk({
            permission_sensitive: false,
            support_trouble_intake: false,
            conduct_risk_category: 'none',
            reason:
              op.reason || '通常の施設運用・設備利用可否の確認であり、危険行為や免責の許可を求める質問ではないから。',
          }, policyMatches);
        }
      } catch (_error) {
        // fall through to existing classification path
      }
    }

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildPermissionRiskSystemPrompt(),
        userPrompt: buildPermissionRiskUserPrompt(q, history, classifierContext),
        maxTokens: 120,
        temperature: 0,
      });
      const normalized = normalizePermissionRisk(llmJson);
      if (normalized.support_trouble_intake) {
        return attachPolicyRisk({
          permission_sensitive: false,
          support_trouble_intake: true,
          conduct_risk_category: 'none',
          reason:
            normalized.reason ||
            '困りごとの対処方法や連絡導線を確認する質問であり、許可や免責を求める質問ではないから。',
        }, policyMatches);
      }
      if (normalized.permission_sensitive) {
        return attachPolicyRisk({
          ...normalized,
          conduct_risk_category: classifyConductRiskCategory(q),
        }, policyMatches);
      }
      const conductRiskCategory = classifyConductRiskCategory(q);
      if (heuristic.permission_sensitive && conductRiskCategory !== 'none') {
        return attachPolicyRisk(heuristic, policyMatches);
      }
      return attachPolicyRisk({
        ...normalized,
        conduct_risk_category: 'none',
      }, policyMatches);
    } catch (_error) {
      return attachPolicyRisk(heuristic, policyMatches);
    }
  }

  return {
    classifyConductRiskCategory,
    classifyPermissionRisk,
  };
}

module.exports = {
  createPermissionRiskHelpers,
};
