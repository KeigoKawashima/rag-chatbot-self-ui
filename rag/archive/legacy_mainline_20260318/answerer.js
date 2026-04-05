const { retrieve, loadIndex, resolveIndexPath } = require('../retriever/retriever.js');
const { getRuntimeEmbedderMeta } = require('../retriever/embedder.js');
const {
  buildSystemPrompt,
  buildUserPrompt,
  buildQueryAnalysisSystemPrompt,
  buildQueryAnalysisUserPrompt,
} = require('./prompt.js');
const { createAnswerFormattingHelpers } = require('./answerFormatting.js');
const { createClarificationPolicyHelpers } = require('./clarificationPolicy.js');
const { createDecisionPolicyHelpers } = require('./decisionPolicy.js');
const {
  normalizeForQualifierMatch,
  extractQualifiedEvidenceConstraint,
  chunkDirectlySupportsQualifiedConstraint,
  extractFieldEvidenceConstraint,
  chunkDirectlySupportsFieldConstraint,
  chunkHasExplicitNegativeForConstraint,
  answerLooksNegative,
  hasNeedsConfirmationInCitedChunks,
} = require('./evidenceConstraints.js');
const { createPermissionRiskHelpers } = require('./permissionRisk.js');
const { createPermissionSensitiveHelpers } = require('./permissionSensitive.js');
const { createMultiQuestionHelpers } = require('./multiQuestion.js');
const { createConditionalAnswerHelpers } = require('./conditionalAnswer.js');
const { createGuardLaneHelpers } = require('./guardLane.js');
const { createIsolatedMainlineFlowHelpers } = require('./isolatedMainlineFlow.js');
const { createIsolatedResultFinalizerHelpers } = require('./isolatedResultFinalizer.js');
const {
  isNearestExternalFacilityQuery,
  citedChunksDescribeOnPropertyFeatures,
  createScopeGuardHelpers,
} = require('./scopeGuards.js');
const {
  splitMultiQuestion,
  detectTopicKeys,
  areSubQueriesCloselyRelated,
  mergeRetrievalHits,
  hitsToEvidenceChunks,
  isGroundedAnswerResult,
  shouldMergeCrossCheckedSubAnswers,
  createMultiQuestionFlowHelpers,
} = require('./multiQuestionFlow.js');
const { createRewritePolicyHelpers } = require('./rewritePolicy.js');
const { createMockHarnessHelpers } = require('./mockHarness.js');
const { classifyIntentLayer } = require('./intentLayer.js');
const { createEntityQueryLayerHelpers } = require('./entityQueryLayer.js');
const { createPermissionDecisionLayerHelpers } = require('./permissionDecisionLayer.js');
const { createSemanticConsistencyLayerHelpers } = require('./semanticConsistencyLayer.js');
const { createObservabilityLayerHelpers } = require('./observabilityLayer.js');
const { resolveItemCategory } = require('./itemCategoryResolver.js');
const _topicKeysData = require('../../domain/topic_keys.json');
const _topicCoverageTemplatesForRetry = require('../../domain/topic_coverage_templates.json');
const _policyRuleChunkTokens = (() => {
  try {
    return require('../../domain/policy_rule_chunk_tokens.json');
  } catch (_e) {
    return {};
  }
})();
const {
  buildClaimContract,
  buildResolutionContract,
  buildProhibitionContract,
  buildConditionContract,
  buildEquipmentModeContract,
} = require('./contractBuilder.js');

const { createConditionContractLayerHelpers } = require('./conditionContractLayer.js');

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const ANSWER_MODEL = process.env.RAG_ANSWER_MODEL || 'gpt-4o-mini';
const DEFAULT_TOP_K = 5;
const RAG_TEST_MODE = process.env.RAG_TEST_MODE === '1';
const RAG_PURE_RAG_MEASURE = process.env.RAG_PURE_RAG_MEASURE === '1';
const RAG_PERMISSION_CLASSIFIER_MODE = String(process.env.RAG_PERMISSION_CLASSIFIER_MODE || 'llm_only_speculative').trim();
const RAG_QUERY_ANALYSIS_SHADOW = process.env.RAG_QUERY_ANALYSIS_SHADOW === '1';
const RAG_QUERY_ANALYSIS_ADOPT_INTENT = process.env.RAG_QUERY_ANALYSIS_ADOPT_INTENT === '1';
const ENABLE_PERMISSION_SPECULATIVE = RAG_PERMISSION_CLASSIFIER_MODE === 'llm_only_speculative';
const PERMISSION_CLASSIFIER_MODE = ENABLE_PERMISSION_SPECULATIVE
  ? 'llm_only'
  : RAG_PERMISSION_CLASSIFIER_MODE === 'llm_only'
  ? 'llm_only'
  : 'hybrid';
const ENABLE_SEARCH_FIRST_SIMPLIFIED_TIER2 = true;
const FIXED_TIER3_MESSAGE = '運営まで[メール](mailto:welcomeguests001@gmail.com)でご連絡ください。';
const SOFT_CONTACT_PREFIX = 'ご不安な場合は、運営まで[メール](mailto:welcomeguests001@gmail.com)でご連絡ください。';
const FIXED_MULTI_QUESTION_MESSAGE =
  '恐れ入りますが、内容を正確にご案内するため、ご質問は1回につき1件ずつお送りください。まずは気になる点を1つだけ送っていただけますか。';

const AMBIGUOUS_TOPIC_RE =
  /(追加料金|別途費用|延長|清掃|アーリー|レイト|チェックイン|チェックアウト|アメニティ|設備|備品|ルール|最寄り|周辺|近く|アクセス|暖房|騒音|音|タバコ|喫煙|ペット|年齢|身分証)/;
const AMBIGUOUS_DETAIL_HINT_RE = /(何匹|何泊|いつ|当日|前日|日程|人数|対象|条件|時間帯|何時|何時から|何時まで)/;
const EXTERNAL_INFERENCE_RE = /(近くの|周辺|相場|安い|おすすめ|交通費|時価|今いくら|天気|渋滞|株価)/;
const STRONG_NEGATIVE_RE = /(最悪|怒|ふざけ|詐欺|許さない|最悪だ|訴える)/;
const CRITICAL_FACT_RE = /(料金|金額|円|%|％|禁止|規約|条件|締切|住所|連絡先|電話|メール|キャンセル)/;
const PII_RE = /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\b(?:\d[ -]*?){11,16}\b|0\d{1,4}-\d{1,4}-\d{3,4})/i;
const HKN_MARKER_RE = /【HKN[A-Z0-9-]+】/g;

function isYesNoStyleQuery(query) {
  const q = String(query || '');
  return /ありますか|可能ですか|できますか|でしょうか|\?$|？$/.test(q);
}

function isSmokingQuery(query) {
  return /喫煙|タバコ|たばこ/.test(String(query || ''));
}

function hasExplicitBringInProhibitionInChunks(usedChunks) {
  const chunks = Array.isArray(usedChunks) ? usedChunks : [];
  const prohibitionRe = /(持ち込|持込み|持ちこみ|持参|持って).{0,12}(不可|禁止|できません|不可です|ご遠慮)/;
  return chunks.some((chunk) => {
    const text = `${String(chunk && chunk.title ? chunk.title : '')}\n${String(chunk && chunk.text ? chunk.text : '')}`;
    return prohibitionRe.test(text);
  });
}

function extractBringObjectLabel(query) {
  const q = String(query || '').trim();
  if (!q) return '設備';
  const m = q.match(/(.{1,24}?)(?:を)?(?:持ち込|持込み|持ちこみ|持参|持ってい|持ってく|持ってき)/);
  if (!m || !m[1]) return '設備';
  const label = String(m[1] || '')
    .replace(/[はがをにでってとは？?。!！\s]/g, '')
    .trim();
  return label || '設備';
}

function softenBringInDenyToNoNeed(query, answer, usedChunks, intentLayer) {
  const intent = intentLayer && typeof intentLayer === 'object' ? intentLayer : null;
  if (!intent || intent.substitution_eligible !== true || intent.bringing_or_exist !== true) return String(answer || '').trim();
  if (hasExplicitBringInProhibitionInChunks(usedChunks)) return String(answer || '').trim();
  const a = String(answer || '').trim();
  if (!a) return a;
  if (!/(持ち込|持込み|持ちこみ|持参|持って).{0,14}(不可|禁止|できません|ご遠慮)/.test(a)) return a;

  const item = extractBringObjectLabel(query);
  const replacement = `${item}は持っていかなくても大丈夫です。`;
  const softened = a.replace(/[^。]*?(持ち込|持込み|持ちこみ|持参|持って).{0,14}(不可|禁止|できません|ご遠慮)[^。]*。?/g, '').trim();
  if (softened) return `${replacement} ${softened}`.trim();
  return `${replacement} 施設内で対応できる設備があります。`;
}

function extractBringOrExistFocusTerm(query) {
  const q = String(query || '').trim();
  if (!q) return '';
  const m1 = q.match(/(.{1,24}?)(?:を)?(?:持ち込|持込み|持ちこみ|持参|持ってい|持ってく|持ってき)/);
  if (m1 && m1[1]) return normalizeAvailabilityTerm(m1[1]);
  const m2 = q.match(/(.{1,24}?)は(?:必要|要る|いりますか|いらない|不要|ありますか|使う|使いますか)/);
  if (m2 && m2[1]) return normalizeAvailabilityTerm(m2[1]);
  return '';
}

function classifyBringFocusCategory(focusTerm) {
  const term = normalizeAvailabilityTerm(String(focusTerm || ''));
  if (!term) return 'unknown';
  if (/(炭|薪|ガスボンベ|固形燃料|カセットガス|燃料)/.test(term)) return 'fuel';
  if (/(食材|食品|飲み物)/.test(term)) return 'food';
  return 'other';
}

function splitParentChildrenFromPhrase(phrase) {
  const p = String(phrase || '').trim();
  if (!p) return { parent: '', children: [] };
  const m = p.match(/^(.+?)（(.+?)）$/);
  if (!m) return { parent: '', children: [] };
  const parent = normalizeAvailabilityTerm(String(m[1] || '').trim());
  const children = String(m[2] || '')
    .replace(/など|等/g, '')
    .split(/[、,，・/／]/)
    .map((v) => normalizeAvailabilityTerm(v))
    .filter(Boolean)
    .filter((v) => v !== parent);
  return { parent, children: [...new Set(children)] };
}

function buildFocusContract({ query, claimContract, requiredFocusTerms }) {
  const q = String(query || '').trim();
  const claim = claimContract && typeof claimContract === 'object' ? claimContract : null;
  const originalPhrase = String(claim && claim.main_target ? claim.main_target : '').trim();
  const focusTerms = Array.isArray(requiredFocusTerms)
    ? [...new Set(requiredFocusTerms.map((v) => normalizeAvailabilityTerm(v)).filter(Boolean))]
    : [];
  const parsed = splitParentChildrenFromPhrase(originalPhrase);
  const parent = parsed.parent || '';
  const children = parsed.children.length > 0
    ? parsed.children
    : focusTerms.filter((v) => v !== parent);
  if (!parent && children.length === 0) return null;
  const focusMode = /(何が|なにが|何がありますか|内訳|一覧|全部|すべて|全て|どんな)/.test(q)
    ? 'enumeration'
    : 'existence';
  const childrenMode = focusMode === 'enumeration'
    ? 'required'
    : /(など|等|etc|…|\.\.\.)/.test(`${q}\n${originalPhrase}`)
    ? 'examples'
    : 'examples';
  return {
    original_phrase: originalPhrase || q,
    parent,
    children,
    children_mode: childrenMode,
    focus_mode: focusMode,
  };
}

function isFuelBringQuery(query) {
  const q = String(query || '').trim();
  if (!q) return false;
  if (!/(炭|薪|ガスボンベ|固形燃料|カセットガス|炭火グリル|燃料)/.test(q)) return false;
  return /(持ち込|持込み|持ちこみ|持参|持って|必要|要る|いる|なんだけど|OK|可|可能|いい)/.test(q) || /BBQ用/.test(q);
}

function gatherEvidenceSupportText(usedChunks, chunkMap) {
  const chunks = Array.isArray(usedChunks) ? usedChunks : [];
  const map = chunkMap instanceof Map ? chunkMap : new Map();
  return chunks
    .map((usedChunk) => map.get(String(usedChunk && usedChunk.chunk_id ? usedChunk.chunk_id : '')) || usedChunk)
    .filter(Boolean)
    .map((chunk) => `${String(chunk && chunk.title ? chunk.title : '')}\n${String(chunk && chunk.text ? chunk.text : '')}`)
    .join('\n');
}

function hasFuelNoNeedSupportInChunks(usedChunks, focusTerm, chunkMap) {
  const text = gatherEvidenceSupportText(usedChunks, chunkMap);
  const term = String(focusTerm || '').trim();
  if (!text || !term) return false;
  const explicitNoNeed = new RegExp(`${term}.{0,12}(不要|必要ありません|持参する必要はありません)`);
  if (explicitNoNeed.test(text)) return true;
  if (/(炭|薪|ガスボンベ)/.test(term) && /BBQ方式.?[:：].?ガス式|ガス式/.test(text)) return true;
  return false;
}

function prioritizeNoNeedForBringOrExist(query, answer, usedChunks, intentLayer, chunkMap) {
  const intent = intentLayer && typeof intentLayer === 'object' ? intentLayer : null;
  if (!intent || intent.substitution_eligible !== true || intent.bringing_or_exist !== true) return String(answer || '').trim();
  let a = String(answer || '').trim();
  if (!a) return a;
  const focusTerm = extractBringOrExistFocusTerm(query);
  if (!focusTerm) return a;
  const termNoNeedPattern = new RegExp(`${focusTerm}[^。\\n]{0,24}(不要|必要ありません|持参する必要はありません)`);
  const hasNoNeedInAnswer = termNoNeedPattern.test(a);
  const noNeedSupported = hasFuelNoNeedSupportInChunks(usedChunks, focusTerm, chunkMap);
  if (!hasNoNeedInAnswer && noNeedSupported) {
    a = `${focusTerm}は不要です。施設のBBQはガス式のため、${focusTerm}を使用しません。 ${a}`.trim();
  }
  const split = a.split(/(?<=[。！？])/).map((s) => s.trim()).filter(Boolean);
  if (split.length <= 1) return a;
  const noNeedFirstIndex = split.findIndex((s) => termNoNeedPattern.test(s));
  if (noNeedFirstIndex > 0) {
    const first = split.splice(noNeedFirstIndex, 1)[0];
    split.unshift(first);
    return split.join(' ');
  }
  return a;
}

function applyEquipmentModeBringStrategy({
  query,
  answer,
  intentLayer,
  equipmentModeContract,
  itemCategoryResolution,
}) {
  const intent = intentLayer && typeof intentLayer === 'object' ? intentLayer : null;
  const fuelBring = isFuelBringQuery(query);
  if ((!intent || intent.bringing_or_exist !== true) && !fuelBring) return String(answer || '').trim();
  const contract = equipmentModeContract && typeof equipmentModeContract === 'object' ? equipmentModeContract : null;
  if (!contract || !contract.equipment_mode || !contract.bring_policy) return String(answer || '').trim();

  const focus = extractBringOrExistFocusTerm(query);
  const resolution = itemCategoryResolution && typeof itemCategoryResolution === 'object' ? itemCategoryResolution : null;
  const resolvedFocus =
    focus ||
    String(resolution && resolution.entity_label ? resolution.entity_label : '').trim() ||
    (fuelBring ? (String(query || '').match(/(炭火グリル|ガスボンベ|炭|薪)/) || [])[0] || '' : '');
  if (!resolvedFocus) return String(answer || '').trim();
  const category = String(resolution && resolution.category ? resolution.category : '').trim() || classifyBringFocusCategory(resolvedFocus);
  if (category !== 'fuel' && category !== 'heat_source') return String(answer || '').trim();

  const modeType = String(contract.equipment_mode.mode_type || 'unknown');
  const modeLabel = modeType === 'gas' ? 'ガス' : modeType === 'charcoal' ? '炭火' : modeType === 'electric' ? '電気' : '';
  const fuelNeed = String(contract.equipment_mode.fuel_need || 'unknown');
  const fuelAllowed = String(contract.equipment_mode.user_fuel_allowed || 'unknown');
  if (fuelNeed !== 'no_need' && fuelAllowed !== 'prohibited') return String(answer || '').trim();

  if (fuelNeed === 'no_need') {
    if (fuelAllowed === 'prohibited') {
      return `${resolvedFocus}は不要です。施設のBBQは${modeLabel ? `${modeLabel}式` : ''}のため、${resolvedFocus}を使用しません。あわせて、炭火グリルなど燃料系の持込・使用は禁止です。`
        .replace(/\s+/g, ' ')
        .replace(/BBQは式/, 'BBQは')
        .trim();
    }
    return `${resolvedFocus}は不要です。施設のBBQは${modeLabel ? `${modeLabel}式` : ''}のため、${resolvedFocus}を使用しません。`
      .replace(/\s+/g, ' ')
      .replace(/BBQは式/, 'BBQは')
      .trim();
  }

  if (fuelAllowed === 'prohibited') {
    return `${resolvedFocus}の持込・使用は禁止です。`;
  }

  return String(answer || '').trim();
}

function isBringOrExistFocusAlignedWithEvidence(
  query,
  usedChunks,
  intentLayer,
  chunkMap,
  equipmentModeContract,
  itemCategoryResolution,
  focusContract
) {
  const intent = intentLayer && typeof intentLayer === 'object' ? intentLayer : null;
  const fuelBring = isFuelBringQuery(query);
  if ((!intent || intent.bringing_or_exist !== true) && !fuelBring) return true;
  const contract = equipmentModeContract && typeof equipmentModeContract === 'object' ? equipmentModeContract : null;
  const category = String(
    itemCategoryResolution && typeof itemCategoryResolution === 'object' ? itemCategoryResolution.category || '' : ''
  ).trim();
  if (
    (fuelBring || category === 'fuel' || category === 'heat_source') &&
    contract &&
    contract.equipment_mode &&
    (String(contract.equipment_mode.fuel_need || '') === 'no_need' ||
      String(contract.equipment_mode.user_fuel_allowed || '') === 'prohibited')
  ) {
    return true;
  }
  const focusTerm = extractBringOrExistFocusTerm(query);
  const resolvedFocus = focusTerm || (fuelBring ? (String(query || '').match(/(炭火グリル|ガスボンベ|炭|薪)/) || [])[0] || '' : '');
  if (!resolvedFocus) return true;
  const text = gatherEvidenceSupportText(usedChunks, chunkMap);
  if (!text) return false;
  const focus = focusContract && typeof focusContract === 'object' ? focusContract : null;
  if (focus && String(focus.focus_mode || '') === 'existence') {
    const parent = String(focus.parent || '').trim();
    const children = Array.isArray(focus.children) ? focus.children.map((v) => String(v || '').trim()).filter(Boolean) : [];
    const childrenMode = String(focus.children_mode || 'examples');
    if (parent && text.includes(parent)) return true;
    if (children.length > 0) {
      if (childrenMode === 'required') {
        if (children.every((term) => text.includes(term))) return true;
      } else if (children.some((term) => text.includes(term))) {
        return true;
      }
    }
  }
  const synonyms = {
    炭: ['炭', '炭火', 'ガス式', '燃料'],
    薪: ['薪', 'ガス式', '燃料'],
    ガスボンベ: ['ガスボンベ', 'ガス式', '燃料'],
    食材: ['食材'],
  };
  const terms = [resolvedFocus, ...(synonyms[resolvedFocus] || [])].filter(Boolean);
  return terms.some((term) => text.includes(term));
}

async function assessBringOrExistFocusAlignmentWithLlm({
  query,
  answer,
  requiredFocusTerms,
  usedChunks,
}) {
  const q = String(query || '').trim();
  if (!q || !OPENAI_API_KEY) {
    return { aligned: false, reason: 'llm_unavailable' };
  }
  const terms = Array.isArray(requiredFocusTerms)
    ? requiredFocusTerms.map((v) => String(v || '').trim()).filter(Boolean).slice(0, 8)
    : [];
  const chunks = (Array.isArray(usedChunks) ? usedChunks : [])
    .slice(0, 5)
    .map((chunk) => ({
      chunk_id: String(chunk && chunk.chunk_id ? chunk.chunk_id : ''),
      title: String(chunk && chunk.title ? chunk.title : ''),
      text: String(chunk && chunk.text ? chunk.text : '').slice(0, 1200),
    }));
  if (chunks.length === 0) {
    return { aligned: false, reason: 'no_evidence' };
  }

  const systemPrompt = [
    'You are a strict semantic alignment checker for Japanese lodging QA.',
    'Task: decide whether the user query focus is directly supported by the provided evidence text.',
    'Do not guess from common sense. Use only evidence text.',
    'Return strict JSON only: {"aligned":true|false,"reason":"..."}',
  ].join('\n');

  const userPrompt = [
    `query: ${q}`,
    `draft_answer: ${String(answer || '').trim()}`,
    `required_focus_terms: ${JSON.stringify(terms)}`,
    `evidence_json: ${JSON.stringify(chunks)}`,
    '',
    'Judgment rule:',
    '- aligned=true only if evidence explicitly supports the same target/topic requested by the query.',
    '- Lexical mismatch is acceptable if semantic target is clearly the same.',
    '- If unclear, return aligned=false.',
  ].join('\n');

  try {
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 140,
      temperature: 0,
    });
    return {
      aligned: json && json.aligned === true,
      reason: String((json && json.reason) || '').trim().slice(0, 200),
    };
  } catch (_error) {
    return { aligned: false, reason: 'llm_error' };
  }
}

function buildIntentPromptHints(intentLayer) {
  const intent = intentLayer && typeof intentLayer === 'object' ? intentLayer : null;
  if (!intent) return [];
  const lines = [];
  if (intent.outside_facility === true) {
    lines.push(
      'Intent hint: outside_facility=true. Do not convert this into an on-property substitution answer like 「施設内で代替できるので不要」.'
    );
  }
  if (intent.substitution_eligible === true && intent.bringing_or_exist === true) {
    lines.push(
      'Intent hint: substitution_eligible=true for a bring/existence query. If evidence only shows on-property availability, do not jump to prohibition. Prefer no-need phrasing unless evidence explicitly forbids bring-in.'
    );
  }
  return lines;
}

function ensureKinEnForSmoking(answer) {
  const a = String(answer || '');
  if (!a.includes('室内')) return a;
  if (a.includes('禁煙')) return a;
  if (!a.includes('禁止')) return a;

  let out = a
    .replace(/喫煙は室内で禁止されており/g, '室内は禁煙で')
    .replace(/喫煙は室内で禁止/g, '室内は禁煙')
    .replace(/室内で禁止されており/g, '室内は禁煙で')
    .replace(/室内で禁止/g, '室内は禁煙');
  if (out === a) {
    out = `${sanitizeAnswerText(a)}（室内は禁煙です）`;
  }
  return out;
}

function ensurePetUnitConsistency(query, answer) {
  const q = String(query || '');
  let a = String(answer || '');
  if (!a) return a;
  const petContext = /(ペット|犬|猫|匹)/.test(`${q}\n${a}`);
  if (!petContext) return a;

  a = a.replace(/(\d+)\s*匹の宿泊/g, '$1匹のペット同伴');
  a = a.replace(/(\d+)\s*匹のご宿泊/g, '$1匹のペット同伴');
  return a;
}

function isMultiQuestion(query) {
  const q = String(query || '').trim();
  if (!q) return false;
  if (/チェックイン/.test(q) && /チェックアウト/.test(q)) return true;
  const questionMarks = (q.match(/[？?]/g) || []).length;
  if (questionMarks >= 2) return true;
  const segments = q
    .split(/[？?。]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return segments.length >= 2;
}

function normalizeLooseSentenceForMerge(text) {
  return String(text || '')
    .replace(/[。．、,.\s]/g, '')
    .replace(/[：:]/g, '')
    .trim();
}

function normalizeSemanticSentenceForMerge(text) {
  return String(text || '')
    .replace(/[。．、,.\s]/g, '')
    .replace(/[：:]/g, '')
    .replace(/(です|ます|でした|ください|下さい|いただけます|いただきます|できます|可能です|可能|必要です|必要|ある|あります|ない|ありません|できますか|でしょうか)/g, '')
    .replace(/[はがをにでともへの]/g, '')
    .trim();
}

function charBigramSet(text) {
  const s = String(text || '').trim();
  const set = new Set();
  if (!s) return set;
  if (s.length === 1) {
    set.add(s);
    return set;
  }
  for (let i = 0; i < s.length - 1; i += 1) {
    set.add(s.slice(i, i + 2));
  }
  return set;
}

function charSet(text) {
  return new Set(String(text || '').trim().split('').filter(Boolean));
}

function coverageRatio(base, candidate) {
  const A = charSet(base);
  const B = charSet(candidate);
  if (A.size === 0 || B.size === 0) return 0;
  let hit = 0;
  for (const ch of B) {
    if (A.has(ch)) hit += 1;
  }
  return hit / B.size;
}

function jaccardSimilarity(a, b) {
  const A = charBigramSet(a);
  const B = charBigramSet(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const token of A) {
    if (B.has(token)) inter += 1;
  }
  return inter / (A.size + B.size - inter);
}

function areSentencesSemanticallyRedundant(base, candidate) {
  const baseLoose = normalizeLooseSentenceForMerge(base);
  const candLoose = normalizeLooseSentenceForMerge(candidate);
  if (!baseLoose || !candLoose) return false;
  if (baseLoose.includes(candLoose) || candLoose.includes(baseLoose)) return true;

  const baseSem = normalizeSemanticSentenceForMerge(base);
  const candSem = normalizeSemanticSentenceForMerge(candidate);
  if (!baseSem || !candSem) return false;
  if (baseSem.includes(candSem) || candSem.includes(baseSem)) return true;
  if (coverageRatio(baseSem, candSem) >= 0.82) return true;

  return jaccardSimilarity(baseSem, candSem) >= 0.72;
}

function buildSemanticOverlapCandidatesFromAnswers(lines) {
  const items = (Array.isArray(lines) ? lines : [])
    .map((line) => String(line || '').trim())
    .filter(Boolean);
  const out = [];
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (!areSentencesSemanticallyRedundant(a, b)) continue;
      out.push({ a, b, hint: 'possible_same_meaning' });
    }
  }
  return out;
}

function extractUnresolvedLabelFromSubQuery(query) {
  const q = String(query || '').trim().replace(/[？?。]/g, '');
  if (!q) return '';
  const trimmed = q
    .replace(/(でしょうか|ですか|ますか|可能ですか|大丈夫ですか)$/g, '')
    .trim();
  if (!trimmed) return '';
  const focusMatch = trimmed.match(/^(.+?)(?:でも|について|の場合|は|が|を|に|で|って|とは)/);
  const focus = String(focusMatch && focusMatch[1] ? focusMatch[1] : trimmed)
    .replace(/[「」"'（）()]/g, '')
    .trim();
  if (!focus) return '';
  if (focus.length <= 16) return `${focus}の可否`;
  return focus;
}

function buildTitleSupplementMergedAnswer(visibleAnswers) {
  const lines = (Array.isArray(visibleAnswers) ? visibleAnswers : [])
    .map((line) => String(line || '').trim())
    .filter(Boolean);
  if (lines.length <= 1) return lines[0] || '';

  const title = lines[0];
  const titleNorm = normalizeLooseSentenceForMerge(title);
  const supplements = [];
  const seen = new Set();

  for (const line of lines.slice(1)) {
    const candidate = String(line || '').trim();
    if (!candidate) continue;
    const candidateNorm = normalizeLooseSentenceForMerge(candidate);
    if (!candidateNorm) continue;
    if (areSentencesSemanticallyRedundant(title, candidate)) continue;
    if (supplements.some((s) => areSentencesSemanticallyRedundant(s, candidate))) continue;
    if (seen.has(candidateNorm)) continue;
    seen.add(candidateNorm);
    supplements.push(candidate);
  }

  if (supplements.length === 0) return title;
  if (supplements.length === 1) {
    const baseTitle = /[。．]$/.test(title) ? title : `${title}。`;
    const onlySupplement = String(supplements[0] || '').trim();
    if (!onlySupplement) return baseTitle;
    const integrated =
      /^(ただし|なお|また|加えて|あわせて|併せて)/.test(onlySupplement)
        ? onlySupplement
        : `なお、${onlySupplement}`;
    return `${baseTitle} ${integrated}`.trim();
  }
  return [title, 'あわせて、以下をご確認ください。', ...supplements.map((s) => `- ${s}`)].join('\n');
}

function dedupeSemanticSentencesForLongAnswer(answerText, minSentences = 3) {
  const raw = String(answerText || '').trim();
  if (!raw) return raw;
  const hasBullets = /(^|\n)\s*[-・*]\s+/.test(raw);
  if (hasBullets) {
    const lines = raw
      .split(/\r?\n/)
      .map((line) => String(line || '').trim())
      .filter(Boolean);
    if (lines.length < 2) return raw;
    const kept = [];
    for (const line of lines) {
      const sentence = line.replace(/^\s*[-・*]\s+/, '').trim();
      if (!sentence) continue;
      const duplicated = kept.some((base) => areSentencesSemanticallyRedundant(base, sentence));
      if (!duplicated) kept.push(sentence);
    }
    if (kept.length === 0) return raw;
    if (kept.length === lines.length) return raw;
    return kept
      .map((line) => {
        const body = String(line || '').trim().replace(/[。]+$/g, '');
        return `- ${body}。`;
      })
      .join('\n');
  }
  const sentences = raw
    .split(/(?<=[。！？!?])\s+|\n+/)
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  if (sentences.length < minSentences) return raw;

  const kept = [];
  for (const sentence of sentences) {
    const duplicated = kept.some((base) => areSentencesSemanticallyRedundant(base, sentence));
    if (!duplicated) kept.push(sentence);
  }
  if (kept.length === sentences.length) return raw;
  return kept.join(' ');
}

function reshapeMergedTextAsTitleSupplement(answerText) {
  const lines = String(answerText || '')
    .split(/\r?\n/)
    .map((line) => String(line || '').trim())
    .filter(Boolean);
  if (lines.length <= 1) return String(answerText || '').trim();
  return buildTitleSupplementMergedAnswer(lines);
}

function forceBulletAnswerForMultiQuestion(query, answer, citations) {
  if (!isMultiQuestion(query) || !Array.isArray(citations) || citations.length !== 1) {
    return String(answer || '');
  }

  const raw = sanitizeAnswerText(answer);
  if (!raw) return String(answer || '');

  let lines = [];
  const byLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const hasBullets = byLine.some((line) => /^\s*[-・*]\s*/.test(line));
  if (hasBullets) {
    lines = byLine
      .map((line) => line.replace(/^\s*[-・*]\s*/, '').trim())
      .filter(Boolean);
  } else if (
    /チェックイン/.test(String(query || '')) &&
    /チェックアウト/.test(String(query || '')) &&
    /チェックイン/.test(raw) &&
    /チェックアウト/.test(raw)
  ) {
    const checkin = raw.match(/チェックインは[^、。]*/);
    const checkout = raw.match(/チェックアウトは[^、。]*/);
    if (checkin && checkout) {
      lines = [checkin[0], checkout[0]];
    }
  }

  if (lines.length === 0) {
    lines = raw
      .split(/[。]/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  if (lines.length < 2) {
    return String(answer || '');
  }

  return lines
    .map((line) => {
      const body = line.replace(/[ \t]+/g, ' ').trim().replace(/[。]+$/g, '');
      return `- ${body}。`;
    })
    .join('\n');
}

function gatherAnchorSupportText(usedChunks, chunkMap) {
  const chunks = Array.isArray(usedChunks) ? usedChunks : [];
  const map = chunkMap instanceof Map ? chunkMap : new Map();
  return chunks
    .map((usedChunk) => map.get(String(usedChunk && usedChunk.chunk_id ? usedChunk.chunk_id : '')) || usedChunk)
    .filter(Boolean)
    .map((chunk) => [chunk.title, chunk.section, chunk.text].map((v) => String(v || '')).join('\n'))
    .join('\n');
}

function hasSubjectAnchorDirectSupport(usedChunks, chunkMap, anchorMeta) {
  const meta = anchorMeta && typeof anchorMeta === 'object' ? anchorMeta : null;
  const subjectAnchor = String(meta && meta.subject_anchor ? meta.subject_anchor : '').trim();
  if (!subjectAnchor) return true;
  const supportText = gatherAnchorSupportText(usedChunks, chunkMap);
  if (!supportText) return false;

  if (subjectAnchor === 'pet_accompaniment') return /(ペット|犬|猫|同伴|匹)/.test(supportText);
  if (subjectAnchor === 'guest_count') return /(定員|人数|名|人|宿泊人数)/.test(supportText);
  if (subjectAnchor === 'projector') return /(プロジェクター|投影)/.test(supportText);
  if (subjectAnchor === 'parking_vehicle') return /(駐車|車)/.test(supportText);
  return true;
}

function buildFieldConstraintClarification(anchorMeta, fieldConstraint, evidenceChunks) {
  const constraint = fieldConstraint && typeof fieldConstraint === 'object' ? fieldConstraint : null;
  const meta = anchorMeta && typeof anchorMeta === 'object' ? anchorMeta : null;
  if (!constraint || String(constraint.field || '') !== 'count') return null;

  const anchor = String((meta && meta.subject_anchor) || '').trim();
  const anchorLabelByKey = {
    projector: 'プロジェクター',
    parking_vehicle: '駐車場',
    wifi_connection_count: 'Wi-Fi',
    pet_accompaniment: 'ペット同伴',
    guest_count: '宿泊人数',
  };
  const anchorLabel = anchorLabelByKey[anchor] || String(constraint.entity || '').trim() || '対象設備';
  const topChunk = Array.isArray(evidenceChunks) && evidenceChunks.length > 0 ? evidenceChunks[0] : null;
  const citationId = topChunk && topChunk.chunk_id ? String(topChunk.chunk_id) : '';
  const chunkText = String(topChunk && topChunk.text ? topChunk.text : '');
  let answer = `${anchorLabel}の数については、手元の情報では明確な上限値を確認できませんでした。`;
  if (anchor === 'projector' && /1F寝室にプロジェクターあり/.test(chunkText) && /2Fリビングにプロジェクターあり/.test(chunkText)) {
    answer += ' 参考として、1F寝室と2Fリビングにプロジェクターがあることは確認できます。';
  }
  return {
    answer,
    citations: citationId ? [citationId] : [],
    escalation: false,
    escalation_mode: 'none',
    used_chunks: citationId
      ? [
          {
            chunk_id: citationId,
            source_chunk_id: String(topChunk.source_chunk_id || ''),
            title: String(topChunk.title || ''),
            section: String(topChunk.section || ''),
          },
        ]
      : [],
    decision_type: 'clarification',
    decision_reasons: ['field_constraint_not_directly_supported'],
    clarification_custom: true,
    safe_mode: true,
  };
}

function toConstraintPassFlag(details) {
  if (!details || typeof details !== 'object') return false;
  const keys = ['qualified_constraint', 'field_constraint', 'subject_anchor_support', 'exact_support'];
  return keys.every((key) => details[key] !== false);
}

function normalizeEvidenceTrialsForAudit(trials) {
  const source = Array.isArray(trials) ? trials : [];
  return source.map((trial, index) => {
    const details =
      trial && typeof trial.constraint_check_details === 'object'
        ? trial.constraint_check_details
        : null;
    return {
      step: Number.isFinite(Number(trial && trial.step)) ? Number(trial.step) : index + 1,
      evidence_ids: Array.isArray(trial && trial.candidate_chunk_ids)
        ? trial.candidate_chunk_ids.map((id) => String(id || '').trim()).filter(Boolean)
        : [],
      accepted_citations: Array.isArray(trial && trial.accepted_citations)
        ? trial.accepted_citations.map((id) => String(id || '').trim()).filter(Boolean)
        : [],
      constraint_pass: details ? toConstraintPassFlag(details) : false,
      ...(trial && trial.continue_reason ? { continue_reason: String(trial.continue_reason) } : {}),
      ...(trial && trial.break_reason ? { break_reason: String(trial.break_reason) } : {}),
    };
  });
}

function buildMultiQuestionSubAudit(subQuery, subResult) {
  const debugRetrieval = subResult && subResult.debug_retrieval && typeof subResult.debug_retrieval === 'object'
    ? subResult.debug_retrieval
    : null;
  const topKIdsFromDebug = Array.isArray(debugRetrieval && debugRetrieval.candidate_chunk_ids)
    ? debugRetrieval.candidate_chunk_ids
    : [];
  const topKIdsFromTrace = Array.isArray(subResult && subResult.trace && subResult.trace.topK_ids)
    ? subResult.trace.topK_ids
    : [];
  const adoptedCandidate = debugRetrieval
    ? String(
        debugRetrieval.normalized_query ||
          (Array.isArray(debugRetrieval.contextual_query_candidates) && debugRetrieval.contextual_query_candidates[0]) ||
          ''
      ).trim()
    : '';
  return {
    subquery: String(subQuery || '').trim(),
    adopted_candidate: adoptedCandidate || null,
    topK_ids: [...new Set([...topKIdsFromDebug, ...topKIdsFromTrace].map((id) => String(id || '').trim()).filter(Boolean))],
    evidence_trials: normalizeEvidenceTrialsForAudit(debugRetrieval && debugRetrieval.evidence_trials),
    decision_type: String((subResult && subResult.decision_type) || ''),
    decision_reasons: Array.isArray(subResult && subResult.decision_reasons)
      ? subResult.decision_reasons.map((reason) => String(reason || '').trim()).filter(Boolean)
      : [],
  };
}

function buildMultiQuestionAudit(subResults, finalResult) {
  const items = Array.isArray(subResults) ? subResults : [];
  const subAudits = items.map(({ subQuery, subResult }) => buildMultiQuestionSubAudit(subQuery, subResult));
  return {
    subqueries: subAudits.map((item) => item.subquery),
    sub_results: subAudits,
    aggregated: {
      decision_type: String((finalResult && finalResult.decision_type) || ''),
      decision_reasons: Array.isArray(finalResult && finalResult.decision_reasons)
        ? finalResult.decision_reasons.map((reason) => String(reason || '').trim()).filter(Boolean)
        : [],
      accepted_citations: Array.isArray(finalResult && finalResult.citations)
        ? finalResult.citations.map((id) => String(id || '').trim()).filter(Boolean)
        : [],
    },
  };
}

function truncateErrorMessage(error) {
  const msg = error && error.message ? String(error.message) : String(error || '');
  if (msg.length <= 120) return msg;
  return `${msg.slice(0, 120)}...`;
}

function readOptionalBoolean(value) {
  return typeof value === 'boolean' ? value : null;
}

function readOptionalShortString(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  const s = String(value || '').trim();
  if (!s) return '';
  return s.slice(0, maxLen);
}

function hasPermissionSensitiveExactSupport(matchState) {
  return (
    matchState &&
    matchState.behavior === true &&
    matchState.place === true &&
    matchState.condition === true
  );
}

function shouldClarifyOnPreprocessUncertainty(query, preRewriteMachineMeta, permissionRisk) {
  const q = String(query || '').trim();
  const meta = preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null;
  const risk = permissionRisk && typeof permissionRisk === 'object' ? permissionRisk : null;
  if (!q || !meta) return false;
  if (risk && risk.permission_sensitive === true) return false;
  const hasExplicitTopic = detectTopicKeys(q).length > 0;
  if (hasExplicitTopic) return false;
  const ellipsis = Boolean(meta.ellipsis === true);
  const anchor = String(meta.subject_anchor || '').trim();
  const confidence = Number.isFinite(Number(meta.confidence)) ? Number(meta.confidence) : 0;
  const hasUnit = String(meta.unit_detected || '').trim().length > 0;
  if (!ellipsis) return false;
  if (!anchor && hasUnit) return true;
  if (!anchor && q.length <= 16) return true;
  if (anchor && confidence > 0 && confidence < 0.75) return true;
  return false;
}

function subjectAnchorToQueryLabel(anchorKey) {
  const key = String(anchorKey || '').trim();
  if (!key) return '';
  const map = {
    bbq: 'BBQ',
    sauna: 'サウナ',
    parking_vehicle: '駐車場',
    rice_cooker_capacity: '炊飯器',
    pet_accompaniment: 'ペット',
    projector: 'プロジェクター',
    wifi: 'Wi-Fi',
    checkin: 'チェックイン',
    checkout: 'チェックアウト',
    guest_count: '人数',
  };
  return map[key] || '';
}

function inferEntityLockReason({ subjectAnchor, confidence, preRewriteMachineMeta, candidateSubjects }) {
  const anchor = String(subjectAnchor || '').trim();
  const conf = Number.isFinite(Number(confidence)) ? Number(confidence) : 0;
  const metaReason =
    preRewriteMachineMeta && typeof preRewriteMachineMeta.reason === 'string'
      ? String(preRewriteMachineMeta.reason)
      : '';
  const hasCandidates = Array.isArray(candidateSubjects) && candidateSubjects.length > 0;
  if (!anchor) return 'no_anchor';
  if (metaReason === 'history_subject_anchor') return 'history_anchor_only';
  if (conf >= 0.85) return 'subject_anchor_high_confidence';
  if (hasCandidates) return 'dual_candidate_low_confidence';
  return 'subject_anchor_low_confidence';
}

function buildCompetingCandidates(candidateSubjects, subjectAnchor, confidence, limit = 2) {
  const anchor = String(subjectAnchor || '').trim();
  const conf = Number.isFinite(Number(confidence)) ? Number(confidence) : null;
  const candidates = Array.isArray(candidateSubjects) ? candidateSubjects : [];
  return candidates
    .map((candidate) => {
      const id = String(candidate || '').trim();
      return {
        id,
        label: subjectAnchorToQueryLabel(id),
        source: 'candidate_subjects',
        confidence: id && id === anchor ? conf : null,
      };
    })
    .filter((item) => item.id)
    .slice(0, Math.max(1, Number(limit) || 2));
}

function inferAnchorPrioritySignals({ query, queryCompleteness, preRewriteMachineMeta }) {
  const q = String(query || '').trim();
  const completeness = queryCompleteness && typeof queryCompleteness === 'object' ? queryCompleteness : null;
  const meta = preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null;
  const slotSubject =
    completeness && completeness.slots && typeof completeness.slots.subject === 'object'
      ? completeness.slots.subject
      : null;
  const slotSubjectHead = String(slotSubject && slotSubject.head ? slotSubject.head : '').trim();
  const slotSubjectStatus = String(slotSubject && slotSubject.status ? slotSubject.status : '').trim();
  const hasSlotSubject = Boolean(slotSubjectHead) && (slotSubjectStatus === 'present' || slotSubjectStatus === 'partial');
  const hasTopicKey = detectTopicKeys(q).length > 0;
  const hasExplicitSurfaceSubject =
    /^[^\s]{2,}は.*(ありますか|あります|できますか|できます|可能ですか|ですか|ますか|でしょうか)/.test(q);
  const deicticTokens =
    completeness && Array.isArray(completeness.deictic_tokens) ? completeness.deictic_tokens : [];
  const discourseMarkers =
    completeness && Array.isArray(completeness.discourse_markers) ? completeness.discourse_markers : [];
  const hasDeictic = deicticTokens.length > 0;
  const hasDiscourse = discourseMarkers.length > 0;

  let queryAnchorScore = 0;
  if (hasTopicKey) queryAnchorScore = Math.max(queryAnchorScore, 0.98);
  if (hasSlotSubject) queryAnchorScore = Math.max(queryAnchorScore, 0.9);
  if (hasExplicitSurfaceSubject && !hasDeictic && !hasDiscourse) queryAnchorScore = Math.max(queryAnchorScore, 0.88);
  if (!hasDeictic && !hasDiscourse && /(ですか|ますか|ありますか|できますか|可能ですか|でしょうか)/.test(q)) {
    queryAnchorScore = Math.max(queryAnchorScore, 0.78);
  }
  if (hasDeictic || hasDiscourse) queryAnchorScore = Math.max(0, queryAnchorScore - 0.15);

  const historyAnchorReason = String(meta && meta.reason ? meta.reason : '').trim();
  const historyAnchorScore =
    historyAnchorReason === 'history_subject_anchor'
      ? Number.isFinite(Number(meta && meta.confidence)) ? Number(meta.confidence) : 0
      : 0;

  return {
    query_anchor_score: Number(queryAnchorScore.toFixed(3)),
    history_anchor_score: Number(historyAnchorScore.toFixed(3)),
    query_anchor_explicit: queryAnchorScore >= 0.8,
  };
}

function isHistoryAnchoredCandidate({ candidateQuery, originalQuery, preRewriteMachineMeta }) {
  const candidate = String(candidateQuery || '').trim();
  const original = String(originalQuery || '').trim();
  const meta = preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null;
  const anchor = String(meta && meta.subject_anchor ? meta.subject_anchor : '').trim();
  const reason = String(meta && meta.reason ? meta.reason : '').trim();
  const label = subjectAnchorToQueryLabel(anchor);
  if (!candidate || !original || !label) return false;
  if (reason !== 'history_subject_anchor') return false;
  return candidate.startsWith(`${label} `) && candidate.includes(original);
}

function buildDualHypothesisCandidates({
  query,
  baseCandidates,
  preRewriteMachineMeta,
  queryCompleteness,
  conversationHistory,
}) {
  const q = String(query || '').trim();
  const candidates = Array.isArray(baseCandidates) ? baseCandidates.map((v) => String(v || '').trim()).filter(Boolean) : [];
  const out = [...new Set(candidates.length > 0 ? candidates : [q].filter(Boolean))];
  const meta = preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null;
  const anchorKey = String(meta && meta.subject_anchor ? meta.subject_anchor : '').trim();
  const anchorLabel = subjectAnchorToQueryLabel(anchorKey);
  const anchorConfidence = Number.isFinite(Number(meta && meta.confidence)) ? Number(meta.confidence) : 0;
  const hasExplicitTopicInQuery = detectTopicKeys(q).length > 0;
  const slotSubject =
    queryCompleteness &&
    queryCompleteness.slots &&
    typeof queryCompleteness.slots.subject === 'object'
      ? queryCompleteness.slots.subject
      : null;
  const slotSubjectHead = String(slotSubject && slotSubject.head ? slotSubject.head : '').trim();
  const slotSubjectStatus = String(slotSubject && slotSubject.status ? slotSubject.status : '').trim();
  const hasExplicitSlotSubject =
    Boolean(slotSubjectHead) && (slotSubjectStatus === 'present' || slotSubjectStatus === 'partial');
  const hasExplicitSurfaceSubject =
    /^[^\s]{2,}は.*(ありますか|あります|できますか|できます|可能ですか|ですか|ますか|でしょうか)/.test(q);
  const hasExplicitCurrentSubject = hasExplicitTopicInQuery || hasExplicitSlotSubject || hasExplicitSurfaceSubject;

  if (q && anchorLabel && anchorConfidence >= 0.85 && !hasExplicitCurrentSubject && !q.includes(anchorLabel)) {
    const anchoredBaseQuery = `${anchorLabel} ${q}`.trim();
    if (anchoredBaseQuery && !out.includes(anchoredBaseQuery)) {
      out.unshift(anchoredBaseQuery);
    }
  }
  const hasHistory = Array.isArray(conversationHistory) && conversationHistory.length > 0;
  const needsContextFill =
    queryCompleteness && typeof queryCompleteness === 'object' && queryCompleteness.needs_context_fill === true;
  if (!q || !hasHistory || !needsContextFill) return out;
  if (hasExplicitCurrentSubject) return out;
  const subjectCandidates =
    meta && Array.isArray(meta.candidate_subjects) ? meta.candidate_subjects.map((v) => String(v || '').trim()).filter(Boolean) : [];
  const fallbackAnchorKey = anchorKey || String(subjectCandidates[0] || '').trim();
  const fallbackAnchorLabel = subjectAnchorToQueryLabel(fallbackAnchorKey);
  if (!fallbackAnchorLabel) return out;
  const anchoredQuery = `${fallbackAnchorLabel} ${q}`.trim();
  if (!anchoredQuery || out.includes(anchoredQuery)) return out;
  return [anchoredQuery, ...out];
}

function scoreRetrievalCandidate(hits) {
  const ranked = Array.isArray(hits) ? hits : [];
  if (ranked.length === 0) return Number.NEGATIVE_INFINITY;
  const top1 = Number.isFinite(Number(ranked[0] && ranked[0].finalScore)) ? Number(ranked[0].finalScore) : 0;
  const topN = ranked
    .slice(0, 3)
    .map((hit) => (Number.isFinite(Number(hit && hit.finalScore)) ? Number(hit.finalScore) : 0));
  const avgTopN = topN.length > 0 ? topN.reduce((a, b) => a + b, 0) / topN.length : 0;
  const top1Rule = Number.isFinite(Number(ranked[0] && ranked[0].ruleScore)) ? Number(ranked[0].ruleScore) : 0;
  const ruleBonus = top1Rule > 0 ? 0.05 : 0;
  return top1 + avgTopN * 0.1 + ruleBonus;
}

function inferTargetDimensionMachine(query) {
  const q = String(query || '').trim();
  if (!q) return 'unknown';
  if (/(最大|上限|定員|何名まで|収容)/.test(q) && /(宿泊|泊ま|人数|利用|名)/.test(q)) return 'capacity';
  if (/(キャンセル料|返金|取消料|取消|キャンセル規定)/.test(q)) return 'cancellation_policy';
  if (/(宿泊日|日程|日付)/.test(q)) return 'date_change';
  if (/(人数|増員|減員|何名|名)/.test(q)) return 'headcount_change';
  if (/(払|支払|決済|現金|クレジット|カード|振込)/.test(q)) return 'payment_method';
  if (/(連絡|問い合わせ|相談|窓口)/.test(q)) return 'contact_path';
  return 'unknown';
}

function inferPreRetrievalIntentIr(query) {
  const q = String(query || '').trim();
  if (!q) return null;
  const candidates = inferQuestionFrameMachineCandidates(q);
  const questionFrame = candidates[0] || 'general_check';
  return {
    question_frame: questionFrame,
    target_dimension: inferTargetDimensionMachine(q),
  };
}

function computePreRetrievalIrScore(hit, preRetrievalIr) {
  const ir = preRetrievalIr && typeof preRetrievalIr === 'object' ? preRetrievalIr : null;
  if (!ir) return { score: 0, reasons: [] };
  const text = [
    String(hit && hit.title ? hit.title : ''),
    String(hit && hit.section ? hit.section : ''),
    String(hit && hit.text_preview ? hit.text_preview : ''),
  ]
    .join('\n')
    .trim();
  if (!text) return { score: 0, reasons: [] };

  let score = 0;
  const reasons = [];
  const dimension = String(ir.target_dimension || 'unknown');

  if (dimension === 'capacity') {
    if (/(定員|最大.*名|何名まで|収容|20名)/.test(text)) {
      score += 0.22;
      reasons.push('[IR:+0.22] dimension match: capacity');
    }
    if (/(施設概要|basic_info)/.test(text)) {
      score += 0.08;
      reasons.push('[IR:+0.08] section hint: capacity-summary');
    }
    if (/(料金|返金|キャンセル|BBQ|花火|ウッドデッキ|バルコニー)/.test(text)) {
      score -= 0.08;
      reasons.push('[IR:-0.08] dimension mismatch: non-capacity dominant');
    }
  } else if (dimension === 'date_change') {
    if (/(宿泊日|日程|日付|前日まで変更可|変更可)/.test(text)) {
      score += 0.22;
      reasons.push('[IR:+0.22] dimension match: date_change');
    }
    if (/(人数|増員|減員|返金なし|1名1万円)/.test(text)) {
      score -= 0.08;
      reasons.push('[IR:-0.08] dimension mismatch: headcount-change dominant');
    }
  } else if (dimension === 'headcount_change') {
    if (/(人数|増員|減員|1名|返金なし)/.test(text)) {
      score += 0.22;
      reasons.push('[IR:+0.22] dimension match: headcount_change');
    }
    if (/(宿泊日|日程|日付|前日まで変更可)/.test(text)) {
      score -= 0.08;
      reasons.push('[IR:-0.08] dimension mismatch: date-change dominant');
    }
  } else if (dimension === 'payment_method') {
    if (/(支払い|決済|現金|クレジット|カード|振込)/.test(text)) {
      score += 0.2;
      reasons.push('[IR:+0.20] dimension match: payment_method');
    }
  } else if (dimension === 'cancellation_policy') {
    if (/(キャンセル|返金|取消|何日前|当日|前日)/.test(text)) {
      score += 0.2;
      reasons.push('[IR:+0.20] dimension match: cancellation_policy');
    }
  }
  return {
    score: Number(score.toFixed(3)),
    reasons,
  };
}

function rerankHitsByPreRetrievalIr(hits, preRetrievalIr) {
  const ranked = (Array.isArray(hits) ? hits : []).map((hit) => {
    const ir = computePreRetrievalIrScore(hit, preRetrievalIr);
    const baseFinal = Number.isFinite(Number(hit && hit.finalScore)) ? Number(hit.finalScore) : 0;
    const finalScore = Number((baseFinal + ir.score).toFixed(6));
    return {
      ...hit,
      irScore: ir.score,
      finalScore,
      reasons: [...(Array.isArray(hit && hit.reasons) ? hit.reasons : []), ...ir.reasons],
    };
  });
  ranked.sort((a, b) => Number(b.finalScore || 0) - Number(a.finalScore || 0));
  return ranked;
}

function buildPreprocessIr({
  query,
  selectedQueryForRetrieval,
  contextualQueryPlan,
  preRewriteMachineMeta,
  queryCompleteness,
  permissionRisk,
}) {
  const warnings = [];
  const meta = preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null;
  const risk = permissionRisk && typeof permissionRisk === 'object' ? permissionRisk : null;
  if (meta && meta.ellipsis === true && !String(meta.subject_anchor || '').trim()) {
    warnings.push('ellipsis_without_subject_anchor');
  }
  if (meta && Number.isFinite(Number(meta.confidence)) && Number(meta.confidence) > 0 && Number(meta.confidence) < 0.75) {
    warnings.push('low_subject_anchor_confidence');
  }
  if (risk && risk.permission_sensitive === true && String(risk.conduct_risk_category || 'none') === 'none') {
    warnings.push('permission_sensitive_without_conduct_risk');
  }
  if (
    queryCompleteness &&
    queryCompleteness.needs_context_fill === true &&
    String(meta && meta.subject_anchor ? meta.subject_anchor : '').trim().length === 0
  ) {
    warnings.push('query_incomplete_missing_subject_anchor');
  }
  return {
    rewritten_query: String(selectedQueryForRetrieval || query || '').trim(),
    inferred_subject: meta
      ? {
          subject_anchor: String(meta.subject_anchor || '').trim(),
          confidence: Number.isFinite(Number(meta.confidence)) ? Number(meta.confidence) : 0,
          unit_detected: String(meta.unit_detected || '').trim(),
        }
      : null,
    completeness: queryCompleteness && typeof queryCompleteness === 'object'
      ? {
          is_complete: Boolean(queryCompleteness.is_complete === true),
          missing_slots: Array.isArray(queryCompleteness.missing_slots) ? queryCompleteness.missing_slots : [],
          needs_context_fill: Boolean(queryCompleteness.needs_context_fill === true),
          carry_from_history: Array.isArray(queryCompleteness.carry_from_history)
            ? queryCompleteness.carry_from_history
            : [],
          deictic_tokens: Array.isArray(queryCompleteness.deictic_tokens) ? queryCompleteness.deictic_tokens : [],
          discourse_markers: Array.isArray(queryCompleteness.discourse_markers) ? queryCompleteness.discourse_markers : [],
          slots:
            queryCompleteness.slots && typeof queryCompleteness.slots === 'object'
              ? queryCompleteness.slots
              : null,
          reason: String(queryCompleteness.reason || '').trim(),
        }
      : null,
    constraints: {
      permission_sensitive: Boolean(risk && risk.permission_sensitive === true),
      support_trouble_intake: Boolean(risk && risk.support_trouble_intake === true),
      conduct_risk_category: risk ? String(risk.conduct_risk_category || 'none') : 'none',
      rewrite_scope_mode:
        contextualQueryPlan && contextualQueryPlan.rewrite_scope && contextualQueryPlan.rewrite_scope.mode
          ? String(contextualQueryPlan.rewrite_scope.mode)
          : 'none',
    },
    context_used: {
      had_history: Boolean(contextualQueryPlan && contextualQueryPlan.rewrite && contextualQueryPlan.rewrite.history_used),
      candidate_count: Array.isArray(contextualQueryPlan && contextualQueryPlan.candidates)
        ? contextualQueryPlan.candidates.length
        : 0,
    },
    preprocess_warnings: warnings,
  };
}

function isFastTrackSimpleQuery(query) {
  const q = String(query || '').trim();
  if (!q) return false;
  if (isMultiQuestion(q)) return false;
  if (/(雨|場合|なら|一方|屋根|徒歩|何時|まで|速度|サクサク|大型車|できるかどうか)/.test(q)) return false;
  if (/(してもいい|していい|許可|大丈夫|平気)/.test(q)) return false;
  if (detectTopicKeys(q).length === 0) return false;
  return /(ありますか|あります|何合|何台|どこですか|置いてありますか|連絡先|連絡方法|メール|使えますか|利用できますか)/.test(q);
}

function isComparisonChoiceQuery(query) {
  const q = String(query || '').trim();
  if (!q) return false;
  if (/(それとも|または|もしくは)/.test(q)) return true;
  if (/[^\s、。,.!?！？]{1,20}か[^\s、。,.!?！？]{1,20}(ですか|でしょうか|ますか)?/.test(q)) return true;
  if (/[と・、]\s*[^\s、。,.!?！？]{1,20}\s*ですか/.test(q) && /ですか/.test(q)) return true;
  return false;
}

function normalizeComparisonTerm(term) {
  const t = String(term || '').trim();
  if (!t) return '';
  const normalized = t
    .replace(/ベッド/g, '')
    .replace(/払い/g, '')
    .replace(/支払い/g, '')
    .replace(/\s+/g, '');
  if (/^クレカ$/.test(normalized)) return 'クレジット';
  if (/^クレジットカード$/.test(normalized)) return 'クレジット';
  if (/^銀行振込(み)?$/.test(normalized)) return '銀行振込';
  return normalized;
}

function extractComparisonCandidatesFromPart(part) {
  const p = String(part || '').trim();
  if (!p) return [];
  const out = [];
  const known = p.match(/(シングル|セミダブル|ダブル|クイーン|キング|現金|クレジット(?:カード)?|銀行振込|メール)/gi) || [];
  for (const k of known) out.push(k);
  return out.map(normalizeComparisonTerm).filter(Boolean);
}

function extractKnownComparisonTermsFromText(text) {
  const src = String(text || '');
  if (!src) return [];
  const known = src.match(/(シングル|セミダブル|ダブル|クイーン|キング|現金|クレジット(?:カード)?|銀行振込|メール)/gi) || [];
  return [...new Set(known.map(normalizeComparisonTerm).filter(Boolean))];
}

function extractComparisonRequiredTerms(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  if (!isComparisonChoiceQuery(q)) return [];
  const terms = [];

  const connectorParts = q
    .split(/それとも|または|もしくは/)
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  if (connectorParts.length >= 2) {
    for (const part of connectorParts) {
      terms.push(...extractComparisonCandidatesFromPart(part));
    }
  }

  const kaPattern = q.match(
    /(シングル|セミダブル|ダブル|クイーン|キング|現金|クレジット(?:カード)?|銀行振込|メール)\s*か\s*(シングル|セミダブル|ダブル|クイーン|キング|現金|クレジット(?:カード)?|銀行振込|メール)(?:ですか|でしょうか|ますか)?/iu
  );
  if (kaPattern) {
    terms.push(normalizeComparisonTerm(kaPattern[1]));
    terms.push(normalizeComparisonTerm(kaPattern[2]));
  }

  return [...new Set(terms.filter(Boolean))].slice(0, 4);
}

function extractBedComparisonTermsFromEvidence(query, evidenceChunks) {
  const q = String(query || '').trim();
  if (!/ベッド/.test(q)) return [];
  if (!/(シングル|セミダブル|ダブル|クイーン|キング|それとも|または|もしくは)/.test(q)) return [];
  const evidenceText = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .map((c) => String(c && c.text ? c.text : ''))
    .join('\n');
  const terms = extractKnownComparisonTermsFromText(evidenceText).filter((term) =>
    ['シングル', 'セミダブル', 'ダブル', 'クイーン', 'キング'].includes(term)
  );
  return [...new Set(terms)];
}

function normalizeAvailabilityTerm(raw) {
  const normalized = String(raw || '')
    .trim()
    .replace(/[？?。！!]+$/g, '')
    .replace(/\b1F\b/gi, '1階')
    .replace(/\b2F\b/gi, '2階')
    .replace(/\b3F\b/gi, '3階')
    .replace(/^(子供用の|子ども用の|こども用の)/, '')
    .replace(/(は|が|を|に|で|って|とは)$/, '')
    .trim();
  return normalized;
}

function isLikelyFocusNounTerm(raw) {
  const term = normalizeAvailabilityTerm(raw);
  if (!term) return false;
  if (term.length < 2 || term.length > 16) return false;
  if (/[。？！?]/.test(term)) return false;
  if (/^(何|どの|この|その|あの)/.test(term)) return false;
  if (
    /(ですか|ますか|でしょうか|ください|どうすれば|どうしたら|何時|いつ|どこ|なぜ|どう|できます|可能|あります|ないです|ありません|したい|しても|していい|いいですか)$/.test(
      term
    )
  ) {
    return false;
  }
  if (/(は|が|を|に|で|って|とは|だけど|けど)/.test(term)) return false;
  return true;
}

function sanitizeFocusTerms(rawTerms) {
  const terms = Array.isArray(rawTerms) ? rawTerms : [];
  return [...new Set(terms.map((v) => normalizeAvailabilityTerm(v)).filter((v) => isLikelyFocusNounTerm(v)))];
}

function extractAvailabilityRequiredTerms(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  if (!/(ありますか|あります|置いてありますか|置いてある|利用できますか|使えますか)/.test(q)) return [];
  if (!/(や|と|、|\/|・)/.test(q)) return [];
  const base = q.replace(/(は)?(ありますか|あります|置いてありますか|置いてある|利用できますか|使えますか).*/g, '').trim();
  if (!base) return [];
  const parts = base
    .split(/や|と|、|\/|・/)
    .map((part) => normalizeAvailabilityTerm(part))
    .filter((part) => part.length >= 2 && part.length <= 20);
  return [...new Set(parts)].slice(0, 4);
}

function hasAvailabilityCoverage(answer, requiredTerms) {
  const a = String(answer || '').trim();
  const terms = Array.isArray(requiredTerms)
    ? requiredTerms.map((v) => normalizeAvailabilityTerm(v)).filter(Boolean)
    : [];
  if (!a || terms.length < 2) return true;
  return terms.every((term) => {
    if (!term) return true;
    if (a.includes(term)) return true;
    const unknownPattern = new RegExp(
      `${term}[^。\\n]{0,24}(確認できません|確認不可|不明|記載がない|情報がない|要確認|ありません)`,
      'u'
    );
    return unknownPattern.test(a);
  });
}

function appendMissingAvailabilityTerms(answer, requiredTerms) {
  const base = String(answer || '').trim();
  const terms = Array.isArray(requiredTerms)
    ? requiredTerms.map((v) => normalizeAvailabilityTerm(v)).filter(Boolean)
    : [];
  if (!base || terms.length < 2) return base;
  const missing = terms.filter((term) => {
    if (!term) return false;
    if (base.includes(term)) return false;
    const unknownPattern = new RegExp(
      `${term}[^。\\n]{0,24}(確認できません|確認不可|不明|記載がない|情報がない|要確認|ありません)`,
      'u'
    );
    return !unknownPattern.test(base);
  });
  if (missing.length === 0) return base;
  const additions = missing.map((term) => `${term}については、参照した根拠内では提供有無を確認できません。`);
  return `${base} ${additions.join(' ')}`.trim();
}

function hasFocusCoverage(answer, requiredTerms) {
  const a = String(answer || '').trim();
  const terms = sanitizeFocusTerms(requiredTerms);
  if (!a || terms.length === 0) return true;
  const looselyCovered = (text, term) => {
    const t = String(term || '').trim();
    if (!t) return false;
    if (text.includes(t)) return true;
    const bare = t.replace(/^(子供用の|子ども用の|こども用の|子供用|子ども用|こども用)/, '').trim();
    if (!bare || bare.length < 2) return false;
    return text.includes(bare) && /(子供用|子ども用|こども用)/.test(text);
  };
  return terms.every((term) => {
    if (looselyCovered(a, term)) return true;
    const unknownPattern = new RegExp(
      `${term}[^。\\n]{0,32}(確認できません|確認不可|不明|記載がない|情報がない|要確認|ありません)`,
      'u'
    );
    return unknownPattern.test(a);
  });
}

function appendMissingFocusTerms(answer, requiredTerms) {
  return String(answer || '').trim();
}

function escapeRegex(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasExplicitNegativeForTermInEvidence(term, evidenceChunks) {
  const t = String(term || '').trim();
  if (!t) return false;
  const escaped = escapeRegex(t);
  // のを省略形にして「滞在中の清掃」と「滞在中清掃」のような表記ゆれを吸収する
  const escapedFlexible = escaped.replace(/の/gu, 'の?');
  const negativeRe = new RegExp(`${escapedFlexible}.{0,20}(なし|ありません|ない|不可|できません|禁止|未設置|ございません)`, 'u');
  const reverseNegativeRe = new RegExp(`(なし|ありません|ない|不可|できません|禁止|未設置|ございません).{0,20}${escapedFlexible}`, 'u');
  return (Array.isArray(evidenceChunks) ? evidenceChunks : []).some((chunk) => {
    const body = `${String(chunk && chunk.title ? chunk.title : '')}\n${String(chunk && chunk.text ? chunk.text : '')}`;
    return negativeRe.test(body) || reverseNegativeRe.test(body);
  });
}

function chunkMentionsAvailabilityTerm(term, evidenceChunks) {
  const t = normalizeAvailabilityTerm(term);
  if (!t) return false;
  const bare = t.replace(/^(子供用の|子ども用の|こども用の|子供用|子ども用|こども用)/, '').trim();
  return (Array.isArray(evidenceChunks) ? evidenceChunks : []).some((chunk) => {
    const body = `${String(chunk && chunk.title ? chunk.title : '')}\n${String(chunk && chunk.text ? chunk.text : '')}`;
    if (body.includes(t)) return true;
    return Boolean(bare && bare.length >= 2 && body.includes(bare) && /(子供用|子ども用|こども用)/.test(body));
  });
}

function classifyAvailabilitySupport(term, evidenceChunks) {
  if (hasExplicitNegativeForTermInEvidence(term, evidenceChunks)) return 'no';
  if (chunkMentionsAvailabilityTerm(term, evidenceChunks)) return 'yes';
  return 'unknown';
}

function buildAvailabilityPartialAnswer(terms, evidenceChunks) {
  const normalizedTerms = Array.isArray(terms)
    ? [...new Set(terms.map((v) => normalizeAvailabilityTerm(v)).filter(Boolean))]
    : [];
  if (normalizedTerms.length === 0) return '';
  const sentences = normalizedTerms.map((term) => {
    const support = classifyAvailabilitySupport(term, evidenceChunks);
    if (support === 'yes') return `${term}はあります。`;
    if (support === 'no') return `${term}はありません。`;
    return `${term}は確認できません。`;
  });
  return sentences.join(' ');
}

function inferUnknownBasesFromQuery(query) {
  const q = String(query || '');
  const bases = [];
  if (/(何台|何個|何合|いくつ|何人|何名|個数|台数|数量|上限|定員)/.test(q)) bases.push('数量');
  if (/(いくら|料金|費用|追加料金|金額|無料)/.test(q)) bases.push('料金');
  if (/(可能|できますか|使えますか|利用できますか|可否|禁止|不可)/.test(q)) bases.push('可否');
  if (/(雨|雨天|時間|何時|まで|以降|条件|場合|なら)/.test(q)) bases.push('条件');
  if (/(ある|ありますか|有無|置いて|備え付け)/.test(q)) bases.push('有無');
  if (bases.length === 0) bases.push('有無');
  return [...new Set(bases)];
}

function softenUnsupportedAbsenceAssertions(answer, requiredTerms, evidenceChunks) {
  let out = String(answer || '').trim();
  const terms = Array.isArray(requiredTerms)
    ? requiredTerms.map((v) => normalizeAvailabilityTerm(v)).filter(Boolean)
    : [];
  if (!out || terms.length === 0) return out;

  for (const term of terms) {
    if (hasExplicitNegativeForTermInEvidence(term, evidenceChunks)) continue;
    const escaped = escapeRegex(term);
    out = out
      .replace(new RegExp(`(${escaped}[^。\\n]{0,24}?)(?:は)?ありません`, 'gu'), '$1は確認できません')
      .replace(new RegExp(`(${escaped}[^。\\n]{0,24}?)(?:は)?ないです`, 'gu'), '$1は確認できません')
      .replace(new RegExp(`(${escaped}[^。\\n]{0,24}?)(?:は)?ない`, 'gu'), '$1は確認できません')
      .replace(new RegExp(`(${escaped}[^。\\n]{0,24}?)(?:は)?ございません`, 'gu'), '$1は確認できません');
  }
  return out;
}

function hasAnyExplicitNegativeInEvidence(evidenceChunks) {
  const negativeCue = /(なし|ありません|ない|不可|できません|禁止|未設置|ございません)/u;
  return (Array.isArray(evidenceChunks) ? evidenceChunks : []).some((chunk) => {
    const body = `${String(chunk && chunk.title ? chunk.title : '')}\n${String(chunk && chunk.text ? chunk.text : '')}`;
    return negativeCue.test(body);
  });
}

function isMultiAvailabilityQuery(query) {
  const q = String(query || '');
  return /(ありますか|あります|置いてありますか|置いてある|利用できますか|使えますか)/.test(q) && /(や|と|、|\/|・)/.test(q);
}

function softenUnsupportedAbsenceAssertionsForMultiAvailability(answer, query, evidenceChunks) {
  let out = String(answer || '').trim();
  if (!out) return out;
  if (!isMultiAvailabilityQuery(query)) return out;
  if (hasAnyExplicitNegativeInEvidence(evidenceChunks)) return out;
  out = out
    .replace(/はありません/g, 'は確認できません')
    .replace(/はないです/g, 'は確認できません')
    .replace(/はない/g, 'は確認できません')
    .replace(/はございません/g, 'は確認できません');
  return out;
}

function stripSyntheticUnknownAvailabilityLine(answer, { conditionContract } = {}) {
  const base = String(answer || '').trim();
  if (!base) return base;
  if (!isConditionContractStructurallyReady(conditionContract)) return base;
  let out = base;
  out = out.replace(/[^。\n]{0,80}参照した根拠内では提供有無を確認できません。?/gu, '');
  out = out.replace(/\s{2,}/g, ' ').trim();
  return out;
}

function extractConditionContractFromSubResult(subResult) {
  const debugRetrieval = subResult && typeof subResult === 'object' ? subResult.debug_retrieval : null;
  const promptContract =
    debugRetrieval &&
    debugRetrieval.prompt_input_contract_latest &&
    typeof debugRetrieval.prompt_input_contract_latest === 'object'
      ? debugRetrieval.prompt_input_contract_latest.condition_contract_json
      : null;
  if (promptContract && typeof promptContract === 'object') return promptContract;
  const directContract = debugRetrieval && typeof debugRetrieval.condition_contract === 'object' ? debugRetrieval.condition_contract : null;
  if (directContract && typeof directContract === 'object') return directContract;
  return null;
}

function mergeConditionContracts(contracts) {
  const list = (Array.isArray(contracts) ? contracts : []).filter((c) => c && typeof c === 'object');
  if (list.length === 0) return null;
  if (list.length === 1) return list[0];

  const required = list.some((c) => c.required === true);
  const mustCoverAllBranches = list.some((c) => c.must_cover_all_branches === true);
  const typeSet = new Set(list.map((c) => String(c.type || '').trim()).filter(Boolean));
  const type = typeSet.size === 1 ? [...typeSet][0] : 'multi_merged';

  const basisMap = new Map();
  for (const contract of list) {
    const basis = Array.isArray(contract.basis) ? contract.basis : [];
    for (const entry of basis) {
      const key =
        typeof entry === 'string' ? `s:${entry}` : entry && typeof entry === 'object' ? `o:${JSON.stringify(entry)}` : '';
      if (!key) continue;
      if (!basisMap.has(key)) basisMap.set(key, entry);
    }
  }

  const branchMap = new Map();
  for (const contract of list) {
    const branches = Array.isArray(contract.branches) ? contract.branches : [];
    for (const branch of branches) {
      if (!branch || typeof branch !== 'object') continue;
      const key = JSON.stringify({
        target: String(branch.target || '').trim(),
        basis: String(branch.basis || '').trim(),
        accomplish: String(branch.accomplish || '').trim(),
        basis_state: branch.basis_state && typeof branch.basis_state === 'object' ? branch.basis_state : null,
      });
      if (!branchMap.has(key)) branchMap.set(key, branch);
    }
  }

  return {
    type,
    required,
    basis: [...basisMap.values()],
    branches: [...branchMap.values()],
    must_cover_all_branches: mustCoverAllBranches,
  };
}

function extractLooseFocusTermsFromQuery(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const base = q.replace(/[？?。]/g, '');
  const left = base.split(/(はありますか|はある|がありますか|ありますか|あるか|可能ですか|できますか)/)[0] || base;
  const parts = left
    .split(/や|と|・|,|、/)
    .map((v) => normalizeAvailabilityTerm(v))
    .filter(Boolean);
  return [...new Set(parts)].slice(0, 4);
}

function hasComparisonCoverage(answer, requiredTerms) {
  const termsInAnswer = extractKnownComparisonTermsFromText(answer);
  const termSet = new Set(termsInAnswer);
  const terms = Array.isArray(requiredTerms) ? requiredTerms.map((v) => String(v || '').trim()).filter(Boolean) : [];
  if (terms.length < 2) return true;
  return terms.every((term) => termSet.has(String(term)));
}

function extractPlaceLikeTermsFromText(text) {
  const src = String(text || '');
  const matches = src.match(/(1階|2階|中庭|バルコニー|ウッドデッキ|ベランダ|屋外|屋内)/g) || [];
  return [...new Set(matches)];
}

function shouldRetryForConditionalCompleteness({ query, answer, answerConditionType, evidenceChunks }) {
  const q = String(query || '').trim();
  const a = String(answer || '').trim();
  const type = String(answerConditionType || '').trim();
  if (!q || !a) return { retry: false, reason: '' };
  if (!/(雨|雨天|屋根|徒歩|歩いて|何時|まで|以降|時間|条件|場合|なら|大型車)/.test(q)) {
    return { retry: false, reason: '' };
  }

  const evidenceText = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .map((c) => String(c && c.text ? c.text : ''))
    .join('\n');
  const hasPositiveCue = /(可能|利用可|できます|ある|あり)/.test(evidenceText);
  const hasNegativeCue = /(不可|できません|禁止|ない|ありません)/.test(evidenceText);
  const evidencePlaces = extractPlaceLikeTermsFromText(evidenceText);
  const answerPlaces = extractPlaceLikeTermsFromText(a);

  if (type === 'universal' && hasPositiveCue && hasNegativeCue) {
    return {
      retry: true,
      reason:
        'previous answer collapsed a conditional question into universal wording. Include deciding conditions from evidence (for example allowed/disallowed split by place/time/weather).',
    };
  }

  if (/(雨|雨天|屋根)/.test(q) && hasPositiveCue && hasNegativeCue) {
    const answerHasNegative = /(不可|できません|ない|ありません)/.test(a);
    if (!answerHasNegative) {
      return {
        retry: true,
        reason:
          'previous answer missed a negative branch for a conditional rain/roof query. Include both allowed and not-allowed branches grounded in evidence.',
      };
    }
  }

  if (/(雨|雨天|屋根|何時|まで|以降)/.test(q) && evidencePlaces.length >= 2 && answerPlaces.length < 2) {
    return {
      retry: true,
      reason:
        'previous answer omitted place/time branching detail. Mention the relevant place/time split directly supported by evidence.',
    };
  }
  return { retry: false, reason: '' };
}

function normalizeFloorToken(text) {
  return String(text || '')
    .replace(/\b1F\b/gi, '1階')
    .replace(/\b2F\b/gi, '2階')
    .replace(/\b3F\b/gi, '3階');
}

function escapeRegExp(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildTargetMatchers(target) {
  const normalized = normalizeFloorToken(String(target || '').trim());
  if (!normalized) return [];
  const hasDeck = /ウッドデッキ/.test(normalized);
  const hasBalcony = /(バルコニー|ベランダ)/.test(normalized);
  const floorMatch = normalized.match(/([0-9]+)階/);
  const floor = floorMatch ? floorMatch[1] : '';
  const matchers = [new RegExp(escapeRegExp(normalized))];
  if (floor && hasDeck) matchers.push(new RegExp(`${floor}階.*ウッドデッキ|ウッドデッキ.*${floor}階`));
  if (floor && hasBalcony) matchers.push(new RegExp(`${floor}階.*(バルコニー|ベランダ)|(バルコニー|ベランダ).*${floor}階`));
  if (floor && (hasDeck || hasBalcony)) matchers.push(new RegExp(`${floor}階`));
  return matchers;
}

function answerMentionsTarget(answer, target) {
  const a = normalizeFloorToken(String(answer || '').trim());
  if (!a) return false;
  const matchers = buildTargetMatchers(target);
  if (matchers.length === 0) return false;
  return matchers.some((re) => re.test(a));
}

function normalizeBasisTopicToken(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  if (/^(あり|有り|なし|無し|present|none|unknown|不明)$/i.test(v)) return '';
  return v;
}

function inferBranchBasisTopic(contract, branch) {
  const branchBasis = normalizeBasisTopicToken(branch && branch.basis ? branch.basis : '');
  if (branchBasis) return branchBasis;
  const basisList = Array.isArray(contract && contract.basis) ? contract.basis : [];
  for (const entry of basisList) {
    if (typeof entry === 'string') {
      const token = normalizeBasisTopicToken(entry);
      if (token) return token;
      continue;
    }
    if (entry && typeof entry === 'object') {
      const bridgeSignals = Array.isArray(entry.bridge_signals) ? entry.bridge_signals : [];
      const signalTopic = bridgeSignals
        .map((v) => normalizeBasisTopicToken(v))
        .find((token) => token && /[一-龥ぁ-んァ-ン]/.test(token));
      if (signalTopic) return signalTopic;
      const rawKey = String(entry.topic || entry.name || entry.key || '').trim();
      const fallbackTopic =
        /^[a-z0-9_]+$/i.test(rawKey) && bridgeSignals.length > 0
          ? normalizeBasisTopicToken(bridgeSignals[0])
          : normalizeBasisTopicToken(rawKey);
      if (fallbackTopic) return fallbackTopic;
    }
  }
  return '';
}

function isConditionContractStructurallyReady(contract) {
  const c = contract && typeof contract === 'object' ? contract : null;
  if (!c) return false;
  if (c.required !== true) return false;
  if (c.must_cover_all_branches !== true) return false;
  if (!Array.isArray(c.branches) || c.branches.length < 2) return false;
  return true;
}

function answerCoversConditionContract(answer, contract) {
  if (!isConditionContractStructurallyReady(contract)) return false;
  const a = normalizeFloorToken(String(answer || '').trim());
  if (!a) return false;
  const branches = Array.isArray(contract.branches) ? contract.branches : [];
  const basisTopicCounts = new Map();
  for (const branch of branches) {
    const topic = inferBranchBasisTopic(contract, branch);
    if (!topic) continue;
    basisTopicCounts.set(topic, (basisTopicCounts.get(topic) || 0) + 1);
  }
  for (const [topic, requiredCount] of basisTopicCounts.entries()) {
    const mentionCount = (a.match(new RegExp(escapeRegExp(topic), 'g')) || []).length;
    if (mentionCount < requiredCount) return false;
  }
  return branches.every((branch) => {
    const target = normalizeFloorToken(String(branch && branch.target ? branch.target : '').trim());
    const basis = String(branch && branch.basis ? branch.basis : '').trim();
    const accomplish = String(branch && branch.accomplish ? branch.accomplish : '').trim();
    const hasTarget = target ? answerMentionsTarget(a, target) : true;
    const hasBasis = (() => {
      if (!basis) return true;
      const topic = inferBranchBasisTopic(contract, branch);
      if (topic && topic !== basis) return true;
      if (basis === 'あり') return /(あり|ある|有り)/.test(a);
      if (basis === 'なし') return /(なし|ない|なく|無し)/.test(a);
      return a.includes(basis);
    })();
    const hasAccomplish = (() => {
      if (!accomplish) return true;
      if (accomplish === '可') return /(可|可能|できます|利用できます|利用可能)/.test(a);
      if (accomplish === '不可') return /(不可|できません|利用できません|不可です|できない)/.test(a);
      return a.includes(accomplish);
    })();
    return hasTarget && hasBasis && hasAccomplish;
  });
}

function applyConditionContractSupplement(answer, contract) {
  const result = applyConditionContractSupplementWithMeta(answer, contract);
  return result.answer;
}

function applyConditionContractSupplementWithMeta(answer, contract) {
  const base = String(answer || '').trim();
  if (!base) return { answer: base, supplemented: false, appended_parts: [] };
  if (!isConditionContractStructurallyReady(contract)) return { answer: base, supplemented: false, appended_parts: [] };
  const branches = Array.isArray(contract.branches) ? contract.branches : [];
  if (branches.length < 2) return { answer: base, supplemented: false, appended_parts: [] };
  const normalizedAnswer = normalizeFloorToken(base);
  const hasRoofPresent = /(屋根\s*(が)?\s*(あり|ある)|屋根あり)/.test(normalizedAnswer);
  const hasRoofNone = /(屋根\s*(が)?\s*(なし|ない|ありません)|屋根なし|屋根がなく)/.test(normalizedAnswer);

  const parts = [];
  for (const branch of branches) {
    const target = normalizeFloorToken(String(branch && branch.target ? branch.target : '').trim());
    const state =
      branch && typeof branch.basis_state === 'object' && branch.basis_state
        ? String(branch.basis_state.roof_presence || '').trim()
        : '';
    if (!target) continue;
    const hasTarget = answerMentionsTarget(normalizedAnswer, target);
    if (state === 'none' && !(hasTarget && hasRoofNone)) parts.push(`${target}には屋根がありません`);
    if (state === 'present' && !(hasTarget && hasRoofPresent)) parts.push(`${target}には屋根があります`);
  }
  if (parts.length === 0) return { answer: base, supplemented: false, appended_parts: [] };
  return {
    answer: `${base} ${parts.join('。')}。`.trim(),
    supplemented: true,
    appended_parts: parts,
  };
}

async function assessConditionSupplementOverreach({
  beforeAnswer,
  afterAnswer,
  contract,
  testMode,
}) {
  if (testMode || !OPENAI_API_KEY) {
    return { accept: true, reason: 'skip:test_or_no_api_key' };
  }
  const beforeText = String(beforeAnswer || '').trim();
  const afterText = String(afterAnswer || '').trim();
  if (!beforeText || !afterText || beforeText === afterText) {
    return { accept: true, reason: 'skip:no_delta' };
  }
  try {
    const systemPrompt = [
      'You validate whether a deterministic condition supplement is excessive.',
      'Return JSON only.',
      'Schema: {"accept":true|false,"reason":"..."}',
      'Accept when supplement only adds missing branch facts from contract.',
      'Reject when supplement duplicates existing facts or adds unsupported claims.',
    ].join('\n');
    const userPrompt = [
      `before_answer: ${beforeText}`,
      `after_answer: ${afterText}`,
      `condition_contract_json: ${JSON.stringify(contract || null)}`,
    ].join('\n');
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 100,
      temperature: 0,
    });
    return {
      accept: json && json.accept === false ? false : true,
      reason: String(json && json.reason ? json.reason : '').trim() || 'no_reason',
    };
  } catch (_error) {
    return { accept: true, reason: 'fallback_on_error' };
  }
}

function hasExactProhibitionEvidenceForPermissionQuery(query, evidenceChunks) {
  const contract = buildProhibitionContract({
    generationQuery: query,
    evidenceChunks,
  });
  if (!contract || contract.evidence_present !== true || contract.prohibited_action_detected !== true) return false;
  return Array.isArray(contract.evidence_refs) && contract.evidence_refs.length > 0;
}

function buildCoverageRetryGuidance({ missingParentTopics, conditionContract }) {
  const topics = Array.isArray(missingParentTopics)
    ? [...new Set(missingParentTopics.map((v) => String(v || '').trim()).filter(Boolean))]
    : [];
  const guidance = [];
  if (topics.includes('condition_branch_coverage')) {
    const branches =
      conditionContract && Array.isArray(conditionContract.branches) ? conditionContract.branches : [];
    branches.forEach((branch) => {
      const target = String(branch && branch.target ? branch.target : '').trim();
      const accomplish = String(branch && branch.accomplish ? branch.accomplish : '').trim();
      const basis = String(branch && branch.basis ? branch.basis : '').trim();
      if (!target) return;
      guidance.push(
        `条件分岐を明示: ${target}は${accomplish || '条件次第'}（根拠: ${basis || '根拠を明示'}）。`
      );
    });
  }
  if (topics.includes('walkability_negative')) {
    guidance.push('徒歩可否を明示: 徒歩で行ける距離ではないことを明示する。');
  }
  if (topics.includes('distance_estimate')) {
    guidance.push('距離/時間を明示: 徒歩30分以上かかる想定を明示する。');
  }
  if (topics.includes('car_recommendation')) {
    guidance.push('代替手段を明示: 車での移動推奨を明示する。');
  }
  if (topics.includes('date_change_possibility')) {
    guidance.push('日程変更可否を明示: 宿泊日の変更が可能かを明示する。');
  }
  if (topics.includes('date_change_deadline')) {
    guidance.push('変更期限を明示: 前日まで変更可能であることを明示する。');
  }
  if (topics.includes('contact_path')) {
    guidance.push('連絡導線を明示: 運営まで[メール](mailto:welcomeguests001@gmail.com)で連絡することを明示する。');
  }
  if (topics.includes('date_change_scope_purity')) {
    guidance.push('論点純度を維持: キャンセル規定や返金率など別論点を含めない。');
  }
  const _handledTopics = new Set([
    'condition_branch_coverage',
    'walkability_negative',
    'distance_estimate',
    'car_recommendation',
    'date_change_possibility',
    'date_change_deadline',
    'contact_path',
    'date_change_scope_purity',
    'negative_answer',
    'alternative_resolution',
  ]);
  for (const topicId of topics) {
    if (_handledTopics.has(topicId)) continue;
    for (const _tmplKey of Object.keys(_topicCoverageTemplatesForRetry)) {
      const _tmpl = _topicCoverageTemplatesForRetry[_tmplKey];
      if (!_tmpl || !Array.isArray(_tmpl.required_attributes)) continue;
      for (const _attr of _tmpl.required_attributes) {
        if (String(_attr && _attr.id ? _attr.id : '') === topicId && _attr.guidance) {
          guidance.push(String(_attr.guidance));
          break;
        }
      }
    }
  }
  return guidance;
}

function buildGenerationQueryForLlm({
  originalQuery,
  retrievalQuery,
  queryCompleteness,
  preRewriteMachineMeta,
  entityResolution,
}) {
  const rawOriginal = String(originalQuery || '').trim();
  const rawRetrieval = String(retrievalQuery || '').trim();
  if (!rawOriginal) return rawRetrieval || rawOriginal;

  const normalizeSubjectText = (value) =>
    String(value || '')
      .replace(/[‐‑‒–—―ーｰ\-]/g, '')
      .replace(/\s+/g, '')
      .toLowerCase()
      .trim();
  const originalNorm = normalizeSubjectText(rawOriginal);
  const entityLabel = String(
    entityResolution && entityResolution.locked === true && entityResolution.entity_target_label
      ? entityResolution.entity_target_label
      : ''
  ).trim();
  const hasEntityInOriginal = (() => {
    if (!entityLabel) return false;
    const labelNorm = normalizeSubjectText(entityLabel);
    if (!labelNorm) return false;
    return originalNorm.includes(labelNorm);
  })();

  const needsContextFill = Boolean(queryCompleteness && queryCompleteness.needs_context_fill === true);
  const missingSlots = Array.isArray(queryCompleteness && queryCompleteness.missing_slots)
    ? queryCompleteness.missing_slots
    : [];
  const missingSubject = missingSlots.includes('subject');

  if (!(needsContextFill && missingSubject)) {
    if (entityLabel && !hasEntityInOriginal) {
      return `${entityLabel}について、${rawOriginal}`;
    }
    return rawOriginal;
  }

  // A-1: LLM補完済み resolved_query_draft があれば regex補完より優先採用
  const _resolvedDraft = String(
    queryCompleteness && queryCompleteness.resolved_query_draft
      ? queryCompleteness.resolved_query_draft
      : ''
  ).trim();
  if (_resolvedDraft.length > 0) return _resolvedDraft;

  const subjectByAnchor = (() => {
    const anchor = String(preRewriteMachineMeta && preRewriteMachineMeta.subject_anchor ? preRewriteMachineMeta.subject_anchor : '');
    if (anchor === 'bbq') return 'BBQ';
    if (anchor === 'sauna') return 'サウナ';
    if (anchor === 'projector') return 'プロジェクター';
    if (anchor === 'parking_vehicle') return '駐車場';
    return '';
  })();

  const retrievalHead = rawRetrieval.split(/\s+/).find((token) => /(BBQ|サウナ|プロジェクター|駐車場)/.test(token)) || '';
  const subject = subjectByAnchor || retrievalHead || entityLabel;
  if (!subject) return rawOriginal;
  if (hasEntityInOriginal) return rawOriginal;

  if (/(雨|雨天)/.test(rawOriginal)) {
    return `${subject}は雨の日でも利用できますか？`;
  }
  if (/何時(まで|から)?/.test(rawOriginal)) {
    return `${subject}は何時まで利用できますか？`;
  }
  if (/できますか|可能ですか|ありますか/.test(rawOriginal)) {
    return `${subject}は${rawOriginal}`;
  }
  return `${subject}について、${rawOriginal}`;
}


function buildResolutionFallbackAnswer(contract) {
  const c = contract && typeof contract === 'object' ? contract : null;
  if (!c || !Array.isArray(c.alternatives) || c.alternatives.length === 0) return '';
  const requested = String(c.requested_option || 'ご希望の方法').trim();
  const alternatives = c.alternatives
    .slice(0, 2)
    .map((line) => String(line || '').replace(/[。．]+$/g, '').trim())
    .filter(Boolean)
    .join('、');
  return `${requested}についてはこの場で断定せず、確認できる手段をご案内します。${alternatives}。`;
}

function pickCitationsByAlternativeLines(evidenceChunks, alternatives) {
  const lines = Array.isArray(alternatives) ? alternatives.map((v) => String(v || '').trim()).filter(Boolean) : [];
  if (lines.length === 0) return [];
  const hits = [];
  for (const chunk of Array.isArray(evidenceChunks) ? evidenceChunks : []) {
    const text = String(chunk && chunk.text ? chunk.text : '');
    if (!text) continue;
    if (lines.some((line) => text.includes(line))) hits.push(String(chunk.chunk_id || '').trim());
  }
  return [...new Set(hits.filter(Boolean))];
}

function parseAlternativeResolutionMeta(llmJson, resolutionContract) {
  const c = resolutionContract && typeof resolutionContract === 'object' ? resolutionContract : null;
  if (!c) return null;
  const raw = llmJson && typeof llmJson.alternative_resolution === 'object' ? llmJson.alternative_resolution : null;
  if (!raw) return null;
  const toList = (value) =>
    Array.isArray(value)
      ? value
          .map((v) => String(v || '').replace(/[。．]+$/g, '').trim())
          .filter(Boolean)
      : [];
  return {
    recognized: [...new Set(toList(raw.recognized_alternatives))],
    included: [...new Set(toList(raw.included_in_answer))],
    missing: [...new Set(toList(raw.missing_alternatives))],
    omittedIntentionally: raw.omitted_intentionally === true,
  };
}

function inferQuestionFrameMachineCandidates(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const candidates = [];
  if (/(してもいい|していい|してよい|大丈夫ですか|許可|禁止|不可|ご遠慮|持ち込|持込み|持ちこみ|持参)/.test(q)) {
    candidates.push('permission_check');
  }
  if (/(どうすれば|手続き|方法|連絡|問い合わせ|相談|変更|キャンセル|どこに連絡)/.test(q)) {
    candidates.push('procedure_check');
  }
  if (/(何時|どれくらい|何台|何合|いくら|料金|値段|上限|距離)/.test(q)) {
    candidates.push('value_or_condition_check');
  }
  if (/(できますか|可能ですか|ありますか|いいですか)/.test(q)) {
    candidates.push('availability_check');
  }
  return [...new Set(candidates)];
}

async function inferQuestionFrameWithLlm({ query, testMode }) {
  const q = String(query || '').trim();
  if (!q) return 'general_check';
  if (testMode || !OPENAI_API_KEY) return 'general_check';
  const systemPrompt = [
    'You classify a Japanese user query into a single question frame.',
    'Return JSON only.',
    'Schema: {"question_frame":"availability_check|permission_check|procedure_check|value_or_condition_check|general_check"}',
    'Choose the best single frame from query text only.',
    'Do not infer hidden intent from system state.',
  ].join('\n');
  const userPrompt = `query: ${q}`;
  try {
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 80,
      temperature: 0,
    });
    const frame = String(json && json.question_frame ? json.question_frame : '').trim();
    if (['availability_check', 'permission_check', 'procedure_check', 'value_or_condition_check', 'general_check'].includes(frame)) {
      return frame;
    }
    return 'general_check';
  } catch (_error) {
    return 'general_check';
  }
}

async function decideQuestionFrame({ query, testMode, queryCompleteness }) {
  const q = String(query || '').trim();
  if (!q) {
    return { question_frame: 'general_check', source: 'empty_query', candidates: [] };
  }
  const machineCandidates = inferQuestionFrameMachineCandidates(q);
  if (machineCandidates.length === 1) {
    return {
      question_frame: machineCandidates[0],
      source: 'machine_single',
      candidates: machineCandidates,
    };
  }
  // A-3: completeness probe が既に算出した english_probe.frame_type を優先参照
  const _VALID_FRAMES = ['availability_check', 'permission_check', 'procedure_check', 'value_or_condition_check', 'general_check'];
  const _probeFrame = String(
    queryCompleteness &&
    queryCompleteness.english_probe &&
    queryCompleteness.english_probe.attempted === true
      ? queryCompleteness.english_probe.frame_type || ''
      : ''
  ).trim();
  if (_probeFrame && _VALID_FRAMES.includes(_probeFrame)) {
    return {
      question_frame: _probeFrame,
      source: 'english_probe_frame',
      candidates: machineCandidates,
    };
  }
  const llmFrame = await inferQuestionFrameWithLlm({ query: q, testMode });
  return {
    question_frame: llmFrame,
    source: 'llm_fallback',
    candidates: machineCandidates,
  };
}

async function inferMainTargetWithLlm({ query, testMode }) {
  const q = String(query || '').trim();
  if (!q) return '';
  if (testMode || !OPENAI_API_KEY) return '';
  const systemPrompt = [
    'You extract the main target noun phrase from a Japanese user query.',
    'Return JSON only.',
    'Schema: {"main_target":"..."}',
    'Keep it short (1-20 chars) and literal to the query wording.',
    'If uncertain, return empty string.',
  ].join('\n');
  const userPrompt = `query: ${q}`;
  try {
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 80,
      temperature: 0,
    });
    const target = String(json && json.main_target ? json.main_target : '').trim();
    if (!target) return '';
    const compactQ = q.replace(/\s+/g, '');
    const compactT = target.replace(/\s+/g, '');
    if (!compactT) return '';
    // machine validation: only accept if query text includes target span
    if (!compactQ.includes(compactT)) return '';
    return target;
  } catch (_error) {
    return '';
  }
}

function appendResolutionAlternativesFromMeta(answer, resolutionContract, alternativeMeta) {
  const base = String(answer || '').trim();
  const c = resolutionContract && typeof resolutionContract === 'object' ? resolutionContract : null;
  const meta = alternativeMeta && typeof alternativeMeta === 'object' ? alternativeMeta : null;
  if (!base || !c || c.required_on_negative !== true || !meta) return base;
  if (!/(不可|できません|対応不可|不可です|難しいです)/.test(base)) return base;
  if (meta.omittedIntentionally === true) return base;
  if (!Array.isArray(meta.recognized) || meta.recognized.length === 0) return base;
  const requested = String(c && c.requested_option ? c.requested_option : '').replace(/[。．\s]/g, '');
  const compactBase = base.replace(/\s+/g, '');
  const missing = (Array.isArray(meta.missing) ? meta.missing : [])
    .map((v) => String(v || '').replace(/[。．]/g, '').trim())
    .filter(Boolean)
    .filter((v) => {
      const normalized = v.replace(/\s+/g, '');
      if (!normalized) return false;
      if (requested && (normalized === requested || requested.includes(normalized) || normalized.includes(requested))) return false;
      if (compactBase.includes(normalized)) return false;
      return true;
    });
  if (missing.length === 0) return base;
  return `${base} 代替手段として、${missing.slice(0, 2).join('、')}。`.trim();
}

function ensureRequiredAlternativeResolution({ answer, claimContract, resolutionContract, coverageContract }) {
  const base = String(answer || '').trim();
  if (!base) return base;
  const claim = claimContract && typeof claimContract === 'object' ? claimContract : null;
  const resolution = resolutionContract && typeof resolutionContract === 'object' ? resolutionContract : null;
  const coverage = coverageContract && typeof coverageContract === 'object' ? coverageContract : null;
  if (!claim || !resolution || resolution.required_on_negative !== true) return base;
  if (String(claim.alternative_needed_when || '').trim() !== 'if_negative') return base;
  if (!/(できません|不可|対応不可|難しい|ありません)/.test(base)) return base;

  const alternatives = Array.isArray(resolution.alternatives)
    ? resolution.alternatives.map((v) => String(v || '').replace(/[。．]+$/g, '').trim()).filter(Boolean)
    : [];
  if (alternatives.length === 0) return base;

  const compact = String(base).replace(/\s+/g, '');
  const anyOf = Array.isArray(
    coverage &&
      coverage.topic_requirements &&
      coverage.topic_requirements.alternative_resolution &&
      coverage.topic_requirements.alternative_resolution.any_of
  )
    ? coverage.topic_requirements.alternative_resolution.any_of
        .map((v) => String(v || '').trim())
        .filter(Boolean)
    : [];
  const allRequired = Array.isArray(
    coverage &&
      coverage.topic_requirements &&
      coverage.topic_requirements.alternative_resolution &&
      coverage.topic_requirements.alternative_resolution.all_required
  )
    ? coverage.topic_requirements.alternative_resolution.all_required
        .map((v) => String(v || '').replace(/[。．]+$/g, '').trim())
        .filter(Boolean)
    : [];
  if (allRequired.length > 0) {
    const missingRequired = allRequired.filter((token) => {
      const normalized = String(token || '').replace(/\s+/g, '');
      return normalized && !compact.includes(normalized);
    });
    if (missingRequired.length === 0) return base;
    return `${base} 代替手段として、${missingRequired.slice(0, 2).join('、')}。`.trim();
  }
  const hasAlternativeInAnswer = anyOf.length > 0
    ? anyOf.some((token) => compact.includes(String(token).replace(/\s+/g, '')))
    : alternatives.some((alt) => compact.includes(alt.replace(/\s+/g, '')));
  if (hasAlternativeInAnswer) return base;

  const supplement = alternatives.slice(0, 2).join('、');
  return `${base} 代替手段として、${supplement}。`.trim();
}

function filterAnswerByClaimContract(answer, claimContract, coverageContract) {
  const base = String(answer || '').trim();
  const contract = claimContract && typeof claimContract === 'object' ? claimContract : null;
  const coverage = coverageContract && typeof coverageContract === 'object' ? coverageContract : null;
  if (!base || !contract || contract.required !== true) return base;
  const frame = String(contract.question_frame || '').trim();
  const mainTarget = String(contract.main_target || '').trim();
  if (!['availability_or_permission_check', 'availability_check', 'permission_check'].includes(frame) || !mainTarget) {
    return base;
  }
  const requiredParentTopics = Array.isArray(coverage && coverage.required_parent_topics)
    ? coverage.required_parent_topics.map((v) => String(v || '').trim())
    : [];

  const bullets = base
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const out = [];
  for (let i = 0; i < bullets.length; i += 1) {
    const bullet = bullets[i];
    const bulletPrefix = /^\s*[-・*]\s*/.test(bullet) ? '- ' : '';
    const parts = bullet
      .replace(/^\s*[-・*]\s*/, '')
      .split(/(?<=[。！？!?])\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const keptParts = [];
    for (let j = 0; j < parts.length; j += 1) {
      const normalized = parts[j];
      const isFirstPart = i === 0 && j === 0;
      const mentionsTarget = normalized.includes(mainTarget);
      const genericConclusion = isFirstPart && /(可能|できます|あります|不可|できません|利用可|利用不可)/.test(normalized);
      const coverageKeep =
        (requiredParentTopics.includes('walkability_negative') &&
          (/(徒歩|歩いて).*(現実的ではありません|行ける距離ではない|非推奨|歩いて行かない前提)/.test(normalized) ||
            /(現実的ではありません|行ける距離ではない|非推奨).*(徒歩|歩いて)/.test(normalized))) ||
        (requiredParentTopics.includes('distance_estimate') && /([0-9]+分|分以上|30分以上)/.test(normalized)) ||
        (requiredParentTopics.includes('car_recommendation') &&
          (/(車|お車|車での移動).*(推奨|おすすめ)/.test(normalized) ||
            /(推奨|おすすめ).*(車|お車|車での移動)/.test(normalized))) ||
        (requiredParentTopics.includes('condition_branch_coverage') &&
          /(1階|2階|徒歩|車|ウッドデッキ|バルコニー).*(可|不可|可能|できません|推奨|非推奨)/.test(normalized));
      if (mentionsTarget || genericConclusion || coverageKeep) keptParts.push(normalized);
    }
    if (keptParts.length === 0) continue;
    out.push(`${bulletPrefix}${keptParts.join(' ')}`.trim());
  }
  const merged = out.join('\n').trim();
  return merged || base;
}

function applyStructuralFormattingPipeline({
  answer,
  selectedQueryForRetrieval,
  supportStrengthType,
  escalationMode,
  citations,
  latestConditionContract,
  requiredFocusTerms,
  requiredAvailabilityTerms,
  generationQuery,
  activeEvidenceChunks,
}) {
  let out = String(answer || '').trim();
  out = normalizeAnswerStyle(out);
  out = softenSoftSupportAnswer(selectedQueryForRetrieval, out, supportStrengthType);
  out = appendSoftContactForUnknown(out);
  out = ensurePetUnitConsistency(selectedQueryForRetrieval, out);
  if (escalationMode === 'partial_answer_with_contact') {
    out = appendTier3Contact(out);
  }
  if (isSmokingQuery(selectedQueryForRetrieval)) out = ensureKinEnForSmoking(out);
  out = forceBulletAnswerForMultiQuestion(selectedQueryForRetrieval, out, citations);
  out = dedupeSemanticSentencesForLongAnswer(out, 2);
  const focusTermsForGuards = buildFocusTermsForGuards({
    latestConditionContract,
    requiredFocusTerms,
    requiredAvailabilityTerms,
    generationQuery,
    extractLooseFocusTermsFromQuery,
  });
  out = appendMissingFocusTerms(out, focusTermsForGuards);
  out = stripSyntheticUnknownAvailabilityLine(out, { conditionContract: latestConditionContract });
  out = softenUnsupportedAbsenceAssertions(out, focusTermsForGuards, activeEvidenceChunks);
  out = softenUnsupportedAbsenceAssertionsForMultiAvailability(out, selectedQueryForRetrieval, activeEvidenceChunks);
  return { answer: out, focusTermsForGuards };
}

function applySemanticGuardPipeline({
  answer,
  query,
  selectedQueryForRetrieval,
  citations,
  activeEvidenceChunks,
  intentLayerDebug,
  latestEquipmentModeContract,
  latestItemCategoryResolution,
  practicalOnPropertyAlternative,
}) {
  let out = String(answer || '').trim();
  const chunkMap = new Map(activeEvidenceChunks.map((c) => [c.chunk_id, c]));
  let usedChunks = pickUsedChunksByCitations(citations, chunkMap);
  out = softenBringInDenyToNoNeed(query, out, usedChunks, intentLayerDebug);
  out = prioritizeNoNeedForBringOrExist(query, out, usedChunks, intentLayerDebug, chunkMap);
  out = applyEquipmentModeBringStrategy({
    query,
    answer: out,
    intentLayer: intentLayerDebug,
    equipmentModeContract: latestEquipmentModeContract,
    itemCategoryResolution: latestItemCategoryResolution,
  });
  const scopeGuard = applyAnswerScopeGuards(selectedQueryForRetrieval, out, usedChunks);
  out = String(scopeGuard.answer || '').trim();
  const practicalAlternativeFinal =
    practicalOnPropertyAlternative || derivePracticalOnPropertyAlternative(selectedQueryForRetrieval, usedChunks);
  out = appendPracticalOnPropertyAlternative(out, practicalAlternativeFinal);
  usedChunks = pickUsedChunksByCitations(citations, chunkMap);
  return { answer: out, usedChunks, scopeGuard };
}

async function generateAnswerFromEvidence({ query, evidenceChunks, options, testMode, pureRagMeasure }) {
  if (pureRagMeasure) {
    return { answer: '', citations: [], escalation: true, escalation_mode: 'full_contact' };
  }
  if (testMode) {
    return buildMockLlmJson(query, options, evidenceChunks);
  }

  const systemPrompt = buildSystemPrompt({
    permissionSensitive: Boolean(options && options.__permission_sensitive === true),
  });
  const userPrompt = buildUserPrompt(query, evidenceChunks, {
    permissionSensitive: Boolean(options && options.__permission_sensitive === true),
    permissionSensitiveReason: String(options && options.__permission_sensitive_reason ? options.__permission_sensitive_reason : ''),
    debugReasoning: Boolean(options && options.debug === true),
    userGoalPrimaryNeed: String(options && options.__user_goal && options.__user_goal.primary_need ? options.__user_goal.primary_need : ''),
    userGoalSummaryJa: String(options && options.__user_goal && options.__user_goal.summary_ja ? options.__user_goal.summary_ja : ''),
    userGoalAnswerExpectation: String(options && options.__user_goal && options.__user_goal.answer_expectation ? options.__user_goal.answer_expectation : ''),
    coverageRetryReason: String(options && options.__coverage_retry_reason ? options.__coverage_retry_reason : ''),
    coverageRetryGuidance:
      Array.isArray(options && options.__coverage_retry_guidance) && options.__coverage_retry_guidance.length > 0
        ? options.__coverage_retry_guidance
        : [],
    requiredTerms:
      Array.isArray(options && options.__comparison_required_terms) && options.__comparison_required_terms.length > 0
        ? options.__comparison_required_terms
        : [],
    requiredFocusTerms:
      Array.isArray(options && options.__required_focus_terms) && options.__required_focus_terms.length > 0
        ? options.__required_focus_terms
        : [],
    requiredUnknownTerms:
      Array.isArray(options && options.__required_unknown_terms) && options.__required_unknown_terms.length > 0
        ? options.__required_unknown_terms
        : [],
    requiredUnknownItemBasis:
      Array.isArray(options && options.__required_unknown_item_basis) && options.__required_unknown_item_basis.length > 0
        ? options.__required_unknown_item_basis
        : [],
    intentHintLines:
      Array.isArray(options && options.__intent_prompt_hints) && options.__intent_prompt_hints.length > 0
        ? options.__intent_prompt_hints
        : [],
    conditionContractJson:
      options && options.__condition_contract && typeof options.__condition_contract === 'object'
        ? options.__condition_contract
        : null,
    coverageContractJson:
      options && options.__coverage_contract && typeof options.__coverage_contract === 'object'
        ? options.__coverage_contract
        : null,
    coverageRetry:
      options && options.__coverage_retry && typeof options.__coverage_retry === 'object'
        ? options.__coverage_retry
        : null,
    claimContractJson:
      options && options.__claim_contract && typeof options.__claim_contract === 'object'
        ? options.__claim_contract
        : null,
    resolutionContractJson:
      options && options.__resolution_contract && typeof options.__resolution_contract === 'object'
        ? options.__resolution_contract
        : null,
    equipmentModeContractJson:
      options && options.__equipment_mode_contract && typeof options.__equipment_mode_contract === 'object'
        ? options.__equipment_mode_contract
        : null,
    itemCategoryResolutionJson:
      options && options.__item_category_resolution && typeof options.__item_category_resolution === 'object'
        ? options.__item_category_resolution
        : null,
    prohibitionContractJson:
      options && options.__prohibition_contract && typeof options.__prohibition_contract === 'object'
        ? options.__prohibition_contract
        : null,
    generationHandoffJson:
      options && options.__generation_handoff && typeof options.__generation_handoff === 'object'
        ? options.__generation_handoff
        : null,
  });
  return callOpenAIForJson({
    systemPrompt,
    userPrompt,
    maxTokens: Number(options.maxTokens || 800),
    temperature: 0,
  });
}

async function inferRequiredFocusTerms({ query, evidenceChunks, testMode }) {
  const q = String(query || '').trim();
  if (!q) return [];
  if (testMode || !OPENAI_API_KEY) {
    return extractAvailabilityRequiredTerms(q);
  }

  const formattedChunks = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .slice(0, 5)
    .map((c, idx) =>
      [
        `[#${idx + 1}]`,
        `chunk_id: ${c.chunk_id || ''}`,
        `title: ${c.title || ''}`,
        `section: ${c.section || ''}`,
        `text: ${c.text || ''}`,
      ].join('\n')
    )
    .join('\n\n');

  const systemPrompt = [
    'You extract explicit focus items from a Japanese user query.',
    'Return JSON only.',
    'Schema: {"required_focus_terms":["..."]}',
    'Include only concrete nouns/targets that must be explicitly covered in the final answer.',
    'Do not include generic words like 可否, 可能, 利用, 条件.',
    'If no explicit multi-focus exists, return an empty array.',
  ].join('\n');

  const userPrompt = [
    `query: ${q}`,
    'evidence_chunks:',
    formattedChunks || '(none)',
  ].join('\n');

  try {
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 120,
      temperature: 0,
    });
    const terms = Array.isArray(json && json.required_focus_terms)
      ? json.required_focus_terms.map((v) => normalizeAvailabilityTerm(v)).filter(Boolean)
      : [];
    return [...new Set(terms)].slice(0, 5);
  } catch (_error) {
    return extractAvailabilityRequiredTerms(q);
  }
}

async function inferItemCategoryResolution({ query, focusTerm, evidenceChunks, testMode }) {
  const fallback = resolveItemCategory({ query, focusTerm });
  const q = String(query || '').trim();
  const focus = String(focusTerm || '').trim();
  if (!q) return fallback;
  if (testMode || !OPENAI_API_KEY) return fallback;
  if (!/(持ち込|持込み|持ちこみ|持参|持って|必要|要る|いりますか|いらない|不要|ありますか|使う|使いますか)/.test(q)) {
    return fallback;
  }

  const evidencePreview = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .slice(0, 3)
    .map((chunk, idx) =>
      [
        `[#${idx + 1}]`,
        `chunk_id: ${String(chunk && chunk.chunk_id ? chunk.chunk_id : '')}`,
        `title: ${String(chunk && chunk.title ? chunk.title : '')}`,
        `text: ${String(chunk && chunk.text ? chunk.text : '')}`,
      ].join('\n')
    )
    .join('\n\n');

  const systemPrompt = [
    'You classify the asked item into a functional category for bring/existence facility QA.',
    'Return JSON only.',
    'Schema: {"category":"fuel|heat_source|tools|food|unknown","entity_label":"...","confidence":0.0-1.0,"reasons":["..."]}',
    'Prefer semantic interpretation from query + evidence, not rigid keyword matching.',
    'If unclear, return category="unknown".',
  ].join('\n');
  const userPrompt = [
    `query: ${q}`,
    `focus_term: ${focus || '(none)'}`,
    'evidence_chunks:',
    evidencePreview || '(none)',
  ].join('\n');

  try {
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 120,
      temperature: 0,
    });
    const category = String(json && json.category ? json.category : '').trim();
    const allowed = new Set(['fuel', 'heat_source', 'tools', 'food', 'unknown']);
    if (!allowed.has(category)) return fallback;
    const entityLabel = String(json && json.entity_label ? json.entity_label : focus || '').trim();
    const confidence = Number.isFinite(Number(json && json.confidence)) ? Number(json.confidence) : fallback.confidence;
    const reasons = Array.isArray(json && json.reasons)
      ? json.reasons.map((v) => String(v || '').trim()).filter(Boolean).slice(0, 3)
      : [];
    return {
      category,
      entity_label: entityLabel,
      confidence: Math.max(0, Math.min(1, confidence)),
      source: 'llm_semantic',
      reasons: reasons.length > 0 ? reasons : ['llm_semantic_classification'],
    };
  } catch (_error) {
    return fallback;
  }
}

async function inferResolutionAlternativesWithLlm({ generationQuery, evidenceChunks, isYesNoStyleQuery, testMode }) {
  const q = String(generationQuery || '').trim();
  if (!q) return [];
  if (!isYesNoStyleQuery(q)) return [];
  if (testMode || !OPENAI_API_KEY) return [];
  if (!/(払|支払|決済|方法|手続き|変更|連絡|予約|キャンセル)/.test(q)) return [];

  const lines = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .flatMap((chunk) => String(chunk && chunk.text ? chunk.text : '').split('\n'))
    .map((line) => String(line || '').trim())
    .filter(Boolean)
    .slice(0, 40);
  if (lines.length === 0) return [];

  const systemPrompt = [
    'You extract alternative resolution lines for a Japanese procedure/payment yes-no query.',
    'Return JSON only.',
    'Schema: {"alternatives":["..."]}',
    'Alternatives must be for the same requested option as the query.',
    'Do not include unrelated domains.',
    'Output only exact evidence lines from the provided list. Do not paraphrase.',
    'If no valid alternative exists, return an empty array.',
  ].join('\n');

  const userPrompt = [
    `query: ${q}`,
    'evidence_lines:',
    lines.map((line, idx) => `${idx + 1}. ${line}`).join('\n'),
  ].join('\n');

  try {
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 180,
      temperature: 0,
    });
    const alternatives = Array.isArray(json && json.alternatives)
      ? json.alternatives.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    return [...new Set(alternatives)].slice(0, 6);
  } catch (_error) {
    return [];
  }
}

async function filterResolutionAlternativesByDomainWithLlm({ generationQuery, alternatives, testMode }) {
  const q = String(generationQuery || '').trim();
  const rawAlternatives = Array.isArray(alternatives)
    ? alternatives.map((v) => String(v || '').trim()).filter(Boolean)
    : [];
  if (!q || rawAlternatives.length === 0) {
    return {
      filtered: rawAlternatives,
      debug: {
        applied: false,
        reason: 'empty_input',
        raw_alternatives: rawAlternatives,
        filtered_alternatives: rawAlternatives,
      },
    };
  }
  if (testMode || !OPENAI_API_KEY) {
    return {
      filtered: rawAlternatives,
      debug: {
        applied: false,
        reason: testMode ? 'test_mode' : 'no_openai_key',
        raw_alternatives: rawAlternatives,
        filtered_alternatives: rawAlternatives,
      },
    };
  }

  const systemPrompt = [
    'You classify requested option and alternative candidates into the SAME semantic domain.',
    'Return JSON only.',
    'Schema: {"requested_category":"...","candidate_categories":[{"text":"...","category":"...","domain_match":true|false,"reason":"..."}]}',
    'Category names may be improvised (short snake_case).',
    'Judge domain by user goal, not by word overlap.',
    'Mark domain_match=true only if the candidate can serve as a valid alternative for the requested option.',
    'Keep text exactly as input candidate text.',
    'Few-shot hints:',
    '- requested=宿泊日の変更, candidate=銀行振込対応可 -> domain_match=false (payment_method vs date_change).',
    '- requested=現地での現金払い, candidate=クレジットカード支払い -> domain_match=true (payment_method).',
    '- requested=徒歩でコンビニ, candidate=車での移動推奨 -> domain_match=true (transport_method).',
    '- requested=徒歩でコンビニ, candidate=外部温浴施設利用可 -> domain_match=false (facility_topic mismatch).',
  ].join('\n');
  const userPrompt = [
    `query: ${q}`,
    `requested_option: ${extractRequestedOption(q) || q}`,
    'candidate_alternatives:',
    rawAlternatives.map((line, idx) => `${idx + 1}. ${line}`).join('\n'),
  ].join('\n');

  try {
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 260,
      temperature: 0,
    });
    const rows = Array.isArray(json && json.candidate_categories) ? json.candidate_categories : [];
    if (rows.length === 0) {
      return {
        filtered: rawAlternatives,
        debug: {
          applied: true,
          reason: 'empty_llm_rows_fallback_raw',
          raw_alternatives: rawAlternatives,
          filtered_alternatives: rawAlternatives,
          llm_rows: [],
        },
      };
    }
    const inputSet = new Set(rawAlternatives.map((v) => v.replace(/\s+/g, '')));
    const accepted = [];
    for (const row of rows) {
      const text = String(row && row.text ? row.text : '').trim();
      const compact = text.replace(/\s+/g, '');
      if (!text || !inputSet.has(compact)) continue;
      if (row && row.domain_match === true) accepted.push(text);
    }
    const uniqAccepted = [...new Set(accepted)];
    if (uniqAccepted.length > 0) {
      const filtered = uniqAccepted.slice(0, 6);
      return {
        filtered,
        debug: {
          applied: true,
          reason: 'llm_domain_match',
          raw_alternatives: rawAlternatives,
          filtered_alternatives: filtered,
          llm_rows: rows,
        },
      };
    }
    return {
      filtered: [],
      debug: {
        applied: true,
        reason: 'llm_domain_match_none',
        raw_alternatives: rawAlternatives,
        filtered_alternatives: [],
        llm_rows: rows,
      },
    };
  } catch (_error) {
    return {
      filtered: rawAlternatives,
      debug: {
        applied: true,
        reason: 'llm_error_fallback_raw',
        raw_alternatives: rawAlternatives,
        filtered_alternatives: rawAlternatives,
      },
    };
  }
}

function isTestMode(_options) {
  return RAG_TEST_MODE;
}

function shouldUsePureRagMeasure(options = {}) {
  if (typeof options.__pure_rag_measure === 'boolean') {
    return options.__pure_rag_measure;
  }
  return RAG_PURE_RAG_MEASURE;
}

function normalizeUnifiedQueryAnalysis(json) {
  const src = json && typeof json === 'object' ? json : {};
  const qc = src.query_completeness && typeof src.query_completeness === 'object' ? src.query_completeness : {};
  const pr = src.permission_risk && typeof src.permission_risk === 'object' ? src.permission_risk : {};
  const intent = src.intent_flags && typeof src.intent_flags === 'object' ? src.intent_flags : {};
  const rewriteScopeRaw = String(src.rewrite_scope || '').trim();
  const rewriteScope =
    rewriteScopeRaw === 'none' ||
    rewriteScopeRaw === 'followup' ||
    rewriteScopeRaw === 'single_turn' ||
    rewriteScopeRaw === 'clarify'
      ? rewriteScopeRaw
      : 'none';
  const conductRiskRaw = String(src.conduct_risk_category || '').trim();
  const conductRisk =
    conductRiskRaw === 'none' ||
    conductRiskRaw === 'trouble_risk' ||
    conductRiskRaw === 'crime_violence_risk'
      ? conductRiskRaw
      : 'none';
  return {
    query_completeness: {
      is_complete: Boolean(qc.is_complete),
      needs_context_fill: Boolean(qc.needs_context_fill),
      missing_slots: Array.isArray(qc.missing_slots) ? qc.missing_slots.map((v) => String(v || '').trim()).filter(Boolean) : [],
      resolved_query_draft: String(qc.resolved_query_draft || '').trim(),
    },
    permission_risk: {
      permission_sensitive: Boolean(pr.permission_sensitive),
      support_trouble_intake: Boolean(pr.support_trouble_intake),
      reason: String(pr.reason || '').trim(),
    },
    rewrite_scope: rewriteScope,
    rewrite_candidates: Array.isArray(src.rewrite_candidates)
      ? src.rewrite_candidates.map((v) => String(v || '').trim()).filter(Boolean).slice(0, 3)
      : [],
    topic_keys: Array.isArray(src.topic_keys)
      ? src.topic_keys.map((v) => String(v || '').trim()).filter(Boolean).slice(0, 12)
      : [],
    subject_anchor: String(src.subject_anchor || '').trim(),
    intent_flags: {
      outside_facility: Boolean(intent.outside_facility),
      bringing_or_exist: Boolean(intent.bringing_or_exist),
      substitution_eligible: Boolean(intent.substitution_eligible),
      condition_check_query: Boolean(intent.condition_check_query),
    },
    conduct_risk_category: conductRisk,
    is_multi_question: Boolean(src.is_multi_question),
    unit_detected: String(src.unit_detected || '').trim(),
    user_goal: (function() {
      const ug = src.user_goal && typeof src.user_goal === 'object' ? src.user_goal : {};
      const primaryNeedRaw = String(ug.primary_need || '').trim();
      const validPrimaryNeeds = ['availability_check', 'rule_confirmation', 'practical_planning', 'reassurance', 'recommendation'];
      const primaryNeed = validPrimaryNeeds.includes(primaryNeedRaw) ? primaryNeedRaw : '';
      const answerExpRaw = String(ug.answer_expectation || '').trim();
      const validAnswerExp = ['yes_no_with_detail', 'principle_then_detail', 'condition_branch', 'simple_fact'];
      const answerExpectation = validAnswerExp.includes(answerExpRaw) ? answerExpRaw : '';
      return {
        primary_need: primaryNeed,
        summary_ja: String(ug.summary_ja || '').trim().slice(0, 200),
        answer_expectation: answerExpectation,
      };
    })(),
  };
}

async function runUnifiedQueryAnalysisShadow({
  normalizedQuery,
  conversationHistory,
  preRewriteMachineMeta,
  testMode,
}) {
  if ((!RAG_QUERY_ANALYSIS_SHADOW && !RAG_QUERY_ANALYSIS_ADOPT_INTENT) || testMode) return null;
  try {
    const startedAt = Date.now();
    const systemPrompt = buildQueryAnalysisSystemPrompt();
    const userPrompt = buildQueryAnalysisUserPrompt({
      query: normalizedQuery,
      history: conversationHistory,
      preRewriteMachineMeta,
    });
    const raw = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 1000,
      temperature: 0,
    });
    const normalized = normalizeUnifiedQueryAnalysis(raw);
    return {
      ok: true,
      elapsed_ms: Math.max(0, Date.now() - startedAt),
      result: normalized,
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      elapsed_ms: null,
      result: null,
      error: String(error && error.message ? error.message : error || 'unknown_error'),
    };
  }
}

function buildQueryAnalysisShadowComparison({
  unified,
  queryCompleteness,
  permissionRisk,
  contextualQueryPlan,
  preRewriteMachineMeta,
}) {
  if (!unified || !unified.result) return null;
  const result = unified.result;
  const currentQc = queryCompleteness && typeof queryCompleteness === 'object' ? queryCompleteness : {};
  const currentPr = permissionRisk && typeof permissionRisk === 'object' ? permissionRisk : {};
  const currentScope =
    contextualQueryPlan &&
    contextualQueryPlan.rewrite_scope &&
    typeof contextualQueryPlan.rewrite_scope === 'object'
      ? String(contextualQueryPlan.rewrite_scope.mode || '').trim()
      : '';
  const currentAnchor =
    preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object'
      ? String(preRewriteMachineMeta.subject_anchor || '').trim()
      : '';
  return {
    source: 'unified_llm_shadow',
    enabled: true,
    ok: Boolean(unified.ok),
    elapsed_ms: Number.isFinite(Number(unified.elapsed_ms)) ? Number(unified.elapsed_ms) : null,
    error: unified.error || null,
    unified_result: result,
    comparison: {
      query_completeness_is_complete_match: Boolean(result.query_completeness.is_complete) === Boolean(currentQc.is_complete),
      query_completeness_needs_context_fill_match:
        Boolean(result.query_completeness.needs_context_fill) === Boolean(currentQc.needs_context_fill),
      permission_sensitive_match:
        Boolean(result.permission_risk.permission_sensitive) === Boolean(currentPr.permission_sensitive),
      support_trouble_intake_match:
        Boolean(result.permission_risk.support_trouble_intake) === Boolean(currentPr.support_trouble_intake),
      rewrite_scope_match: String(result.rewrite_scope || '') === String(currentScope || ''),
      subject_anchor_match: String(result.subject_anchor || '') === String(currentAnchor || ''),
    },
  };
}

async function callOpenAIForJson({ systemPrompt, userPrompt, maxTokens = 800, temperature = 0, model = ANSWER_MODEL }) {
  if (!OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is required for answer generation when retriever has hits.');
  }

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI answer call failed: ${res.status} ${errText}`);
  }

  const payload = await res.json();
  const content =
    payload &&
    payload.choices &&
    payload.choices[0] &&
    payload.choices[0].message &&
    payload.choices[0].message.content;

  if (!content) {
    throw new Error('OpenAI answer call returned empty content.');
  }

  try {
    return JSON.parse(content);
  } catch (error) {
    throw new Error(`Failed to parse model JSON output: ${error.message}`);
  }
}

const {
  shouldRunConditionalEnrichment,
  extractConditionalSupport,
  composeConditionalAnswer,
} = createConditionalAnswerHelpers({
  callOpenAIForJson,
});

function inferAnswerConditionTypeHeuristically(query, answer) {
  const q = String(query || '');
  const a = String(answer || '');
  if (!q && !a) return '';
  if (
    /場合|なら|とき|時|雨|雨天|天候|屋根|徒歩|歩いて|何台|大型車|条件|ただし|一方|のみ|以外|21時|以降|まで/.test(
      `${q}\n${a}`
    )
  ) {
    return 'conditional';
  }
  return 'universal';
}

function shouldShortCircuitAnswerConditionType(query, answer, evidenceChunks) {
  const q = String(query || '').trim();
  const a = String(answer || '').trim();
  const evidenceText = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .map((chunk) => String(chunk && chunk.text ? chunk.text : '').trim())
    .filter(Boolean)
    .join('\n');
  if (!q || !a) return false;
  if (/場合|なら|とき|時|雨|雨天|天候|屋根|徒歩|歩いて|何台|大型車|条件|ただし|一方|のみ|以外|21時|以降|まで/.test(`${q}\n${a}`)) {
    return false;
  }
  if (/(鍵|キー|忘れ物|水漏れ|故障|壊れ|破損|トラブル|不具合|緊急対応|連絡|問い合わせ|郵送|Wi[\-‐‑–—]?Fi|wifi|チェックイン|チェックアウト|駐車場|領収書)/i.test(q)) {
    return true;
  }
  if (/(無料|利用可能|ご利用いただけます|運営まで\[メール\]\(mailto:|ご連絡ください|予約不要|同時接続)/.test(`${a}\n${evidenceText}`)) {
    return true;
  }
  return false;
}

function inferSupportStrengthTypeHeuristically(query, evidenceChunks) {
  const q = String(query || '').trim();
  const evidenceText = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .map((chunk) => String(chunk && chunk.text ? chunk.text : ''))
    .join('\n');
  if (!q) return 'strict';
  if (/(Zoom|オンライン会議|Web会議)/i.test(q)) {
    if (!/(Zoom|オンライン会議|Web会議)/i.test(evidenceText) && /(Wi[\-‐‑–—]?Fi|wifi|同時接続)/i.test(evidenceText)) {
      return 'soft';
    }
  }
  return 'strict';
}

async function inferAnswerConditionType({ query, answer, evidenceChunks, testMode }) {
  if (testMode) {
    return inferAnswerConditionTypeHeuristically(query, answer);
  }
  if (!OPENAI_API_KEY) {
    return inferAnswerConditionTypeHeuristically(query, answer);
  }

  const formattedChunks = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .slice(0, 5)
    .map((c, idx) =>
      [
        `[#${idx + 1}]`,
        `chunk_id: ${c.chunk_id || ''}`,
        `title: ${c.title || ''}`,
        `section: ${c.section || ''}`,
        `text: ${c.text || ''}`,
      ].join('\n')
    )
    .join('\n\n');

  const systemPrompt = [
    'You classify a grounded facility answer into one of two labels.',
    'Return strict JSON only.',
    'Required key: answer_condition_type.',
    'answer_condition_type must be exactly one of: "universal", "conditional".',
    'Use "universal" when the answer can be read as generally true without branching by place, time, weather, fee, quantity, or another deciding condition.',
    'Use "conditional" when the answer depends on such a deciding condition, including differences by place, time, weather, count, fee, or other branching factor.',
    'Do not invent facts. Use only the provided query, answer, and evidence summary.',
  ].join('\n');

  const userPrompt = [
    `query: ${String(query || '').trim()}`,
    `answer: ${String(answer || '').trim()}`,
    '',
    'evidence_chunks:',
    formattedChunks || '(none)',
    '',
    'Return JSON only.',
  ].join('\n');

  try {
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 60,
      temperature: 0,
    });
    const value =
      json && typeof json.answer_condition_type === 'string'
        ? String(json.answer_condition_type).trim()
        : '';
    if (value === 'universal' || value === 'conditional') {
      return value;
    }
  } catch (_error) {
    // Fall back to a deterministic local classifier to avoid breaking the answer path.
  }

  return inferAnswerConditionTypeHeuristically(query, answer);
}

const {
  normalizeCitations,
  buildTier3Fixed,
  buildMultiQuestionRetryFixed,
  sanitizeAnswerText,
  normalizeAnswerStyle,
  appendSoftContactForUnknown,
  appendTier3Contact,
  buildSearchFirstAnswerFromTopChunk,
  enforceAnswerRequiresCitation,
  pickUsedChunksByCitations,
  softenSoftSupportAnswer,
  appendPracticalOnPropertyAlternative,
  derivePracticalOnPropertyAlternative,
} = createAnswerFormattingHelpers({
  fixedTier3Message: FIXED_TIER3_MESSAGE,
  fixedMultiQuestionMessage: FIXED_MULTI_QUESTION_MESSAGE,
  softContactPrefix: SOFT_CONTACT_PREFIX,
  hknMarkerRe: HKN_MARKER_RE,
});

const {
  classifyClarificationType,
  buildClarificationAnswer,
  withSingleClarificationType,
  buildClarificationAssumption,
  buildUxClarificationAnswer,
  normalizeConversationMeta,
  applyConversationMeta,
  enforceClarificationRequiresEvidence,
} = createClarificationPolicyHelpers({
  buildTier3Fixed,
});

const {
  buildPreRetrievalDecision,
  buildDecision,
} = createDecisionPolicyHelpers({
  buildTier3Fixed,
  classifyClarificationType,
  ambiguousTopicRe: AMBIGUOUS_TOPIC_RE,
  ambiguousDetailHintRe: AMBIGUOUS_DETAIL_HINT_RE,
  externalInferenceRe: EXTERNAL_INFERENCE_RE,
  strongNegativeRe: STRONG_NEGATIVE_RE,
  criticalFactRe: CRITICAL_FACT_RE,
  piiRe: PII_RE,
});

const {
  isAmbiguousFollowUpQuery,
  isPermissionSeekingUserQuery,
  isNormalFacilityAvailabilityQuery,
  buildSingleTurnRewritePlan,
  isSingleTopicCompoundQuery,
  normalizeSingleTopicCompoundQuery,
  buildClarifyFollowupPlan,
  buildAmbiguousInterpretationClarification,
  inferPreRewriteMachineMeta,
  inferQueryCompleteness,
  classifyRewriteScope,
  buildContextualQueryPlan,
} = createRewritePolicyHelpers({
  OPENAI_API_KEY,
  callOpenAIForJson,
  detectTopicKeys,
  isMultiQuestion,
});

const { classifyPermissionRisk } = createPermissionRiskHelpers({
  OPENAI_API_KEY,
  callOpenAIForJson,
  isNormalFacilityAvailabilityQuery,
  isPermissionSeekingUserQuery,
});

const {
  normalizePermissionSensitiveQuery,
  buildPermissionDenyFixed,
  buildPermissionPartialSupportDeny,
  shouldDenyWithoutContact,
  permissionSensitiveDebugShowsExactSupportMissing,
  shouldShortCircuitPermissionSensitive,
  adjudicatePermissionSensitiveSinglePass,
} = createPermissionSensitiveHelpers({
  OPENAI_API_KEY,
  callOpenAIForJson,
  sanitizeAnswerText,
});

const { enrichMultiQuestionSubqueries, shouldUseExpensiveMultiQuestionPath } = createMultiQuestionHelpers({
  OPENAI_API_KEY,
  callOpenAIForJson,
});

const { pickMockChunkIds, buildMockLlmJson } = createMockHarnessHelpers({
  defaultTopK: DEFAULT_TOP_K,
  sanitizeAnswerText,
});

const {
  evaluateSecondaryQuestionSupport,
  mergeGroundedSubAnswers,
  inferUnresolvedFocusLabel,
} = createMultiQuestionFlowHelpers({
  OPENAI_API_KEY,
  callOpenAIForJson,
  sanitizeAnswerText,
});

const { applyAnswerScopeGuards } = createScopeGuardHelpers({
  appendTier3Contact,
  fixedTier3Message: FIXED_TIER3_MESSAGE,
});

const { resolveContextualQueryLayer } = createEntityQueryLayerHelpers({
  classifyRewriteScope,
  buildContextualQueryPlan,
  buildSingleTurnRewritePlan,
  buildClarifyFollowupPlan,
  buildDualHypothesisCandidates,
  isComparisonChoiceQuery,
  enableSearchFirstSimplifiedTier2: ENABLE_SEARCH_FIRST_SIMPLIFIED_TIER2,
});

const { resolvePermissionRiskLayer, applySpeculativePermissionReroute } = createPermissionDecisionLayerHelpers({
  classifyPermissionRisk,
  normalizePermissionSensitiveQuery,
  enablePermissionSpeculative: ENABLE_PERMISSION_SPECULATIVE,
  permissionClassifierMode: PERMISSION_CLASSIFIER_MODE,
});

const {
  buildPromptInputContract,
  buildFocusTermsForGuards,
  buildCoverageContract,
  evaluateCoverageContract,
  buildCoverageFallbackAnswer,
  validateHowCompliance,
  validateDecisionAnswerConsistency,
} = createSemanticConsistencyLayerHelpers({
  normalizeAvailabilityTerm,
  isLikelyFocusNounTerm,
});

const { applyPostProcessingAndDebug } = createObservabilityLayerHelpers();

const { inferConditionContractWithLlm } = createConditionContractLayerHelpers({ callOpenAIForJson });
const { applyGuardLane } = createGuardLaneHelpers({
  callOpenAIForJson,
  sanitizeAnswerText,
});
const { runIsolatedMainlineFlow } = createIsolatedMainlineFlowHelpers({
  callOpenAIForJson,
});
const { finalizeIsolatedResult } = createIsolatedResultFinalizerHelpers({
  buildTier3Fixed,
  sanitizeAnswerText,
});

async function answerQuery(query, options = {}) {
  const queryStartedAt = Date.now();
  const q = String(query || '').trim();
  if (!q) {
    throw new Error('query is required');
  }
  const testMode = isTestMode(options);
  const pureRagMeasure = shouldUsePureRagMeasure(options);
  const fullDebug = options && options.debug === true;
  const timingOnly = options && options.profile_mode === 'timing_only';
  const includeTiming = fullDebug || timingOnly;
  const topK = Number(options.topK || DEFAULT_TOP_K);
  const resolvedIndexPath = resolveIndexPath(options.indexPath);
  const embedderMeta = getRuntimeEmbedderMeta();
  const serverRuntime =
    options.__server_runtime && typeof options.__server_runtime === 'object' ? options.__server_runtime : {};
  const facilityContext =
    options.facility_context && typeof options.facility_context === 'object' ? options.facility_context : {};
  const conversationMeta = normalizeConversationMeta(options.conversation_meta);
  const incomingStreak = conversationMeta.clarification_streak;

  {
    const isolatedResult = await runIsolatedMainlineFlow({
      query: q,
      options,
      addPhaseTiming: () => {},
    });
    let finalIsolatedResult = isolatedResult && typeof isolatedResult === 'object' ? { ...isolatedResult } : {};
    if (finalIsolatedResult && typeof finalIsolatedResult.answer === 'string' && String(finalIsolatedResult.answer).trim()) {
      const guardLaneStartedAt = Date.now();
      const guardLane = await applyGuardLane({
        query: q,
        answer: finalIsolatedResult.answer,
        evidenceChunks: Array.isArray(finalIsolatedResult.used_chunks) ? finalIsolatedResult.used_chunks : [],
      });
      if (String(guardLane && guardLane.answer ? guardLane.answer : '').trim()) {
        finalIsolatedResult.answer = String(guardLane.answer || '').trim();
      }
      finalIsolatedResult.phase_timing_ms = {
        ...(finalIsolatedResult.phase_timing_ms && typeof finalIsolatedResult.phase_timing_ms === 'object'
          ? finalIsolatedResult.phase_timing_ms
          : {}),
        guard_lane: Math.max(0, Date.now() - guardLaneStartedAt),
        total_mainline_ms: Math.max(0, Date.now() - queryStartedAt),
      };
      if (fullDebug) {
        finalIsolatedResult.debug_guard_lane = guardLane;
      }
    }
    finalIsolatedResult = finalizeIsolatedResult(finalIsolatedResult, {
      supportEmail: String(facilityContext.support_email || '').trim(),
      incomingStreak,
      isSubcall: Boolean(options.__subcall || options.__internal_reroute),
    });
    finalIsolatedResult.debug_retrieval = {
      ...(finalIsolatedResult.debug_retrieval && typeof finalIsolatedResult.debug_retrieval === 'object'
        ? finalIsolatedResult.debug_retrieval
        : {}),
      flow_version: 'v2_3_mainline_full_transplant',
      mainline_mode: 'isolated_transplant',
    };
    if (fullDebug && finalIsolatedResult) {
      finalIsolatedResult.debug_decision_consistency = validateDecisionAnswerConsistency(finalIsolatedResult);
    }
    return finalIsolatedResult;
  }
  let finalResult = null;
  let mockDebugRetrieval = null;
  let retrievalDebug = null;
  let traceTopKIds = [];
  let evidenceDebugTrials = [];
  let latestPromptInputContract = null;
  let usedMultiQuestionPath = false;
  let observedMultiSubQueries = [];
  let observedMultiSubResults = null;
  let precomputedMultiSubResults = null;
  let multiQuestionDebug = null;
  let latestPermissionSensitiveDebug = null;
  let _partialPermissionSupportData = null;
  let intentLayerDebug = null;
  let p3PreDecisionFired = false;
  let p3PreDecisionType = null;
  let p3PreDecisionReason = null;
  let evidenceTrialCount = 0;
  let conditionalEnrichmentApplied = false;
  let entityResolution = null;
  let entityResolutionScope = null;
  let queryAnalysisShadow = null;
  const phaseTimingMs = {
    multi_question_total: 0,
    pre_rewrite_machine: 0,
    query_analysis_unified_shadow: 0,
    permission_risk: 0,
    rewrite_scope: 0,
    followup_rewrite: 0,
    single_turn_rewrite: 0,
    clarify_followup: 0,
    retrieval: 0,
    answer_generation: 0,
    answer_condition_type: 0,
    permission_sensitive_safety: 0,
    conditional_enrichment: 0,
    guard_lane: 0,
  };
  const addPhaseTiming = (key, startedAt) => {
    if (!startedAt || !Object.prototype.hasOwnProperty.call(phaseTimingMs, key)) return;
    phaseTimingMs[key] += Math.max(0, Date.now() - startedAt);
  };

  if (testMode) {
    const indexForDebug = loadIndex(options.indexPath);
    const mockHits = pickMockChunkIds(q, indexForDebug.records).map((chunkId, i) => ({
      rank: i + 1,
      chunk_id: chunkId,
    }));
    mockDebugRetrieval = {
      topK,
      hits: mockHits,
    };
  }

  if (!finalResult && !options.__subcall && isMultiQuestion(q) && !isSingleTopicCompoundQuery(q)) {
    const multiQuestionStartedAt = Date.now();
    usedMultiQuestionPath = true;
    const rawSubQueries = splitMultiQuestion(q);
    const subQueries = await enrichMultiQuestionSubqueries({
      originalQuery: q,
      subQueries: rawSubQueries,
      testMode,
    });
    observedMultiSubQueries = Array.isArray(subQueries) ? subQueries.map((item) => String(item || '').trim()) : [];
    const closelyRelated = areSubQueriesCloselyRelated(subQueries);
    const useExpensiveMultiQuestionPath = shouldUseExpensiveMultiQuestionPath(subQueries);

    if (subQueries.length === 2 && closelyRelated && useExpensiveMultiQuestionPath) {
      const topKForMerge = Number(options.topK || DEFAULT_TOP_K);
      let retrievalA = null;
      let retrievalB = null;
      try {
        if (testMode) {
          const indexForMerge = loadIndex(options.indexPath);
          retrievalA = pickMockChunkIds(subQueries[0], indexForMerge.records).map((chunkId, i) => ({ rank: i + 1, chunk_id: chunkId }));
          retrievalB = pickMockChunkIds(subQueries[1], indexForMerge.records).map((chunkId, i) => ({ rank: i + 1, chunk_id: chunkId }));
        } else {
          retrievalA = await retrieve(subQueries[0], {
            topK: topKForMerge,
            prefetchN: options.prefetchN,
            prefetchNRule: options.prefetchNRule,
            vecThreshold: options.vecThreshold,
            indexPath: options.indexPath,
            snippetLength: options.snippetLength,
          });
          retrievalB = await retrieve(subQueries[1], {
            topK: topKForMerge,
            prefetchN: options.prefetchN,
            prefetchNRule: options.prefetchNRule,
            vecThreshold: options.vecThreshold,
            indexPath: options.indexPath,
            snippetLength: options.snippetLength,
          });
        }
      } catch (_error) {
        retrievalA = null;
        retrievalB = null;
      }

      if (Array.isArray(retrievalA) && retrievalA.length > 0 && Array.isArray(retrievalB) && retrievalB.length > 0) {
        const combinedAB = mergeRetrievalHits(retrievalA, retrievalB);
        const combinedBA = mergeRetrievalHits(retrievalB, retrievalA);
        const mainA = await answerQuery(subQueries[0], {
          ...options,
          debug: true,
          __subcall: true,
          __prefetched_retrieval: combinedAB,
          __prefetched_retrieval_query: subQueries[0],
        });
        const mainB = await answerQuery(subQueries[1], {
          ...options,
          debug: true,
          __subcall: true,
          __prefetched_retrieval: combinedBA,
          __prefetched_retrieval_query: subQueries[1],
        });
        observedMultiSubResults = [
          { subQuery: subQueries[0], subResult: mainA },
          { subQuery: subQueries[1], subResult: mainB },
        ];

        if (isGroundedAnswerResult(mainA) && isGroundedAnswerResult(mainB)) {
          const indexForMerge = loadIndex(options.indexPath);
          const recordMapForMerge = new Map(indexForMerge.records.map((r) => [r.chunk_id, r]));
          const evidenceAB = hitsToEvidenceChunks(combinedAB, recordMapForMerge);
          const evidenceBA = hitsToEvidenceChunks(combinedBA, recordMapForMerge);
          const supportAB = await evaluateSecondaryQuestionSupport({
            primaryQuery: subQueries[0],
            secondaryQuery: subQueries[1],
            evidenceChunks: evidenceAB,
            testMode,
          });
          const supportBA = await evaluateSecondaryQuestionSupport({
            primaryQuery: subQueries[1],
            secondaryQuery: subQueries[0],
            evidenceChunks: evidenceBA,
            testMode,
          });

          multiQuestionDebug = {
            original_subqueries: rawSubQueries,
            subqueries: subQueries,
            retrieval_a: combinedAB.map((hit, i) => ({
              rank: i + 1,
              chunk_id: String(hit && hit.chunk_id ? hit.chunk_id : ''),
              vecScore: Number.isFinite(Number(hit && hit.vecScore)) ? Number(hit.vecScore) : null,
              ruleScore: Number.isFinite(Number(hit && hit.ruleScore)) ? Number(hit.ruleScore) : null,
              finalScore: Number.isFinite(Number(hit && hit.finalScore)) ? Number(hit.finalScore) : null,
              reasons: Array.isArray(hit && hit.reasons) ? hit.reasons : [],
            })),
            retrieval_b: combinedBA.map((hit, i) => ({
              rank: i + 1,
              chunk_id: String(hit && hit.chunk_id ? hit.chunk_id : ''),
              vecScore: Number.isFinite(Number(hit && hit.vecScore)) ? Number(hit.vecScore) : null,
              ruleScore: Number.isFinite(Number(hit && hit.ruleScore)) ? Number(hit.ruleScore) : null,
              finalScore: Number.isFinite(Number(hit && hit.finalScore)) ? Number(hit.finalScore) : null,
              reasons: Array.isArray(hit && hit.reasons) ? hit.reasons : [],
            })),
            main_a_result: {
              decision_type: String(mainA && mainA.decision_type ? mainA.decision_type : ''),
              escalation: Boolean(mainA && mainA.escalation === true),
              escalation_mode: String(mainA && mainA.escalation_mode ? mainA.escalation_mode : 'none'),
              citations: normalizeCitations(mainA && mainA.citations),
              answer: String(mainA && mainA.answer ? mainA.answer : '').trim(),
              concrete_support: String(mainA && mainA.concrete_support ? mainA.concrete_support : '').trim(),
            },
            main_b_result: {
              decision_type: String(mainB && mainB.decision_type ? mainB.decision_type : ''),
              escalation: Boolean(mainB && mainB.escalation === true),
              escalation_mode: String(mainB && mainB.escalation_mode ? mainB.escalation_mode : 'none'),
              citations: normalizeCitations(mainB && mainB.citations),
              answer: String(mainB && mainB.answer ? mainB.answer : '').trim(),
              concrete_support: String(mainB && mainB.concrete_support ? mainB.concrete_support : '').trim(),
            },
            dummy_ab: supportAB,
            dummy_ba: supportBA,
            merge_applied: false,
            merge_reason: '',
            merged_answer_before_finalize: '',
          };

          const mergeGate = shouldMergeCrossCheckedSubAnswers(mainA, mainB, supportAB, supportBA);
          if (mergeGate.ok) {
            const mergedConditionContract = mergeConditionContracts([
              extractConditionContractFromSubResult(mainA),
              extractConditionContractFromSubResult(mainB),
            ]);
            const semanticOverlapCandidates = buildSemanticOverlapCandidatesFromAnswers([
              String(mainA && mainA.answer ? mainA.answer : '').trim(),
              String(mainB && mainB.answer ? mainB.answer : '').trim(),
              String(mainA && mainA.concrete_support ? mainA.concrete_support : '').trim(),
              String(mainB && mainB.concrete_support ? mainB.concrete_support : '').trim(),
            ]);
            const merged = await mergeGroundedSubAnswers({
              originalQuery: q,
              answerA: mainA.answer,
              answerB: mainB.answer,
              concreteSupportA: mainA.concrete_support,
              concreteSupportB: mainB.concrete_support,
              mergedContractJson: mergedConditionContract,
              semanticOverlapCandidates,
              testMode,
            });
            const mergedAnswer = reshapeMergedTextAsTitleSupplement(
              String(merged && merged.answer ? merged.answer : '').trim()
            );
            if (mergedAnswer) {
              multiQuestionDebug.merge_applied = true;
              multiQuestionDebug.merge_reason = mergeGate.reason;
              multiQuestionDebug.merged_condition_contract = mergedConditionContract;
              multiQuestionDebug.merged_answer_before_finalize = mergedAnswer;
              const citationSet = new Set([
                ...normalizeCitations(mainA.citations),
                ...normalizeCitations(mainB.citations),
              ]);
              const citations = [...citationSet];
              const usedChunkMap = new Map();
              for (const subResult of [mainA, mainB]) {
                const chunks = Array.isArray(subResult.used_chunks) ? subResult.used_chunks : [];
                for (const chunk of chunks) {
                  if (chunk && chunk.chunk_id && !usedChunkMap.has(chunk.chunk_id)) {
                    usedChunkMap.set(chunk.chunk_id, chunk);
                  }
                }
              }
              finalResult = {
                answer: mergedAnswer,
                citations,
                escalation: false,
                escalation_mode: 'none',
                used_chunks: [...usedChunkMap.values()],
                decision_type: 'answer',
                decision_reasons: ['grounded_answer', 'multi_question_merged_cross_checked'],
                safe_mode: true,
              };
            }
          } else if (multiQuestionDebug) {
            multiQuestionDebug.merge_applied = false;
            multiQuestionDebug.merge_reason = mergeGate.reason;
          }
        } else {
          multiQuestionDebug = {
            original_subqueries: rawSubQueries,
            subqueries: subQueries,
            retrieval_a: combinedAB.map((hit, i) => ({
              rank: i + 1,
              chunk_id: String(hit && hit.chunk_id ? hit.chunk_id : ''),
            })),
            retrieval_b: combinedBA.map((hit, i) => ({
              rank: i + 1,
              chunk_id: String(hit && hit.chunk_id ? hit.chunk_id : ''),
            })),
            main_a_result: {
              decision_type: String(mainA && mainA.decision_type ? mainA.decision_type : ''),
              escalation: Boolean(mainA && mainA.escalation === true),
              escalation_mode: String(mainA && mainA.escalation_mode ? mainA.escalation_mode : 'none'),
              citations: normalizeCitations(mainA && mainA.citations),
              answer: String(mainA && mainA.answer ? mainA.answer : '').trim(),
              concrete_support: String(mainA && mainA.concrete_support ? mainA.concrete_support : '').trim(),
            },
            main_b_result: {
              decision_type: String(mainB && mainB.decision_type ? mainB.decision_type : ''),
              escalation: Boolean(mainB && mainB.escalation === true),
              escalation_mode: String(mainB && mainB.escalation_mode ? mainB.escalation_mode : 'none'),
              citations: normalizeCitations(mainB && mainB.citations),
              answer: String(mainB && mainB.answer ? mainB.answer : '').trim(),
              concrete_support: String(mainB && mainB.concrete_support ? mainB.concrete_support : '').trim(),
            },
            dummy_ab: null,
            dummy_ba: null,
            merge_applied: false,
            merge_reason: 'main_branch_not_grounded',
            merged_answer_before_finalize: '',
          };
        }
      }
    }

    if (!finalResult) {
      precomputedMultiSubResults = await Promise.all(
        subQueries.map(async (subQuery) => {
          const subResult = await answerQuery(subQuery, { ...options, debug: true, __subcall: true });
          return { subQuery, subResult };
        })
      );
      observedMultiSubResults = precomputedMultiSubResults;
    }
    addPhaseTiming('multi_question_total', multiQuestionStartedAt);
  }

  if (!finalResult && usedMultiQuestionPath && precomputedMultiSubResults) {
    const subResults = precomputedMultiSubResults;
    const subQueries = subResults.map(({ subQuery }) => subQuery);
    const closelyRelated = areSubQueriesCloselyRelated(subQueries);
    const fullContactEscalations = subResults.filter(
      ({ subResult }) =>
        subResult.decision_type === 'escalation' &&
        String(subResult.escalation_mode || 'full_contact') === 'full_contact'
    );

    const answeredSummaryText = subResults
      .filter(({ subResult }) => subResult && subResult.decision_type === 'answer')
      .map(
        ({ subQuery, subResult }) =>
          `${String(subQuery || '').trim()} => ${String(subResult && subResult.answer ? subResult.answer : '').trim()}`
      )
      .filter(Boolean)
      .join(' / ');

    const provisionalItems = await Promise.all(
      subResults.map(async ({ subQuery, subResult }) => {
      const isFullContactEscalation =
        subResult.decision_type === 'escalation' &&
        String(subResult.escalation_mode || 'full_contact') === 'full_contact';
      if (isFullContactEscalation) {
        const unresolvedSummary = `${String(subQuery || '').trim()} => ${String(
          subResult && subResult.answer ? subResult.answer : ''
        ).trim()}`;
        const inferredFocus = await inferUnresolvedFocusLabel({
          originalQuery: q,
          answeredSummary: answeredSummaryText,
          unresolvedSummary,
          testMode,
        });
        const unresolvedLabelFromLlm =
          inferredFocus && ['high', 'medium'].includes(String(inferredFocus.confidence || ''))
            ? String(inferredFocus.missing_focus || '').trim()
            : '';
        const unresolvedLabel = unresolvedLabelFromLlm || extractUnresolvedLabelFromSubQuery(subQuery);
        return {
          text: unresolvedLabel
            ? `${unresolvedLabel}はこの場で確定案内できないため、個別確認が必要です。`
            : 'もう一方の条件はこの場で確定案内できないため、個別確認が必要です。',
          unresolvedLabel,
          isAnswer: false,
          isFullContactEscalation: true,
        };
      }
      const normalized = String(subResult.answer || '').trim();
      if (!normalized) {
        const topic = String(subQuery || '')
          .replace(/[？?。]/g, '')
          .replace(/(は|が|を|に|で|って|とは).*/, '')
          .trim();
        const subject = topic || '該当情報';
        return {
          text: `${subject}は個別確認が必要です。`,
          unresolvedLabel: subject,
          isAnswer: false,
          isFullContactEscalation: false,
        };
      }
      const softened = softenSoftSupportAnswer(
        subQuery,
        normalized,
        /(Zoom|オンライン会議|Web会議)/i.test(String(subQuery || '')) ? 'soft' : 'strict'
      );
      const line = softened
        .split(/\r?\n/)
        .filter(Boolean)
        .map((s) => s.replace(/^\s*[-・*]\s*/, '').trim())
        .filter(Boolean)
        .join(' ');
      return {
        text: line,
        unresolvedLabel: '',
        isAnswer: subResult.decision_type === 'answer',
        isFullContactEscalation: false,
      };
      })
    );
    const answeredTexts = provisionalItems
      .filter((item) => item && item.isAnswer === true)
      .map((item) => String(item.text || '').trim())
      .filter(Boolean);
    const allSubLabels = provisionalItems
      .map((item) => String(item && item.unresolvedLabel ? item.unresolvedLabel : '').trim())
      .filter(Boolean);
    const displayItems = provisionalItems.map((item) => {
      if (!item || item.isAnswer === true) return item;
      const label = String(item.unresolvedLabel || '').trim();
      if (!label || label === 'この点' || label === '該当情報') return item;
      const labelCore = label.replace(/の可否$/g, '').trim();
      const labelConflict = answeredTexts.some((text) => {
        const t = String(text || '').trim();
        return (
          t.includes(label) ||
          (labelCore && (t.includes(labelCore) || areSentencesSemanticallyRedundant(t, labelCore)))
        );
      });
      if (!labelConflict) return item;
      const alternativeLabel =
        allSubLabels.find((candidate) => {
          const c = String(candidate || '').trim();
          if (!c || c === label) return false;
          const core = c.replace(/の可否$/g, '').trim();
          return !answeredTexts.some((text) => {
            const t = String(text || '').trim();
            return t.includes(c) || (core && t.includes(core));
          });
        }) || '';
      if (alternativeLabel) {
        return {
          ...item,
          unresolvedLabel: alternativeLabel,
          text: `${alternativeLabel}はこの場で確定案内できないため、個別確認が必要です。`,
        };
      }
      return {
        ...item,
        text: 'もう一方の条件はこの場で確定案内できないため、個別確認が必要です。',
      };
    });
    const visibleAnswers = displayItems.map((item) => String(item.text || '').trim()).filter(Boolean);

    const citationSet = new Set();
    for (const { subResult } of subResults) {
      for (const id of normalizeCitations(subResult.citations)) citationSet.add(id);
    }
    const citations = [...citationSet];

    const usedChunkMap = new Map();
    for (const { subResult } of subResults) {
      const chunks = Array.isArray(subResult.used_chunks) ? subResult.used_chunks : [];
      for (const chunk of chunks) {
        if (chunk && chunk.chunk_id && !usedChunkMap.has(chunk.chunk_id)) {
          usedChunkMap.set(chunk.chunk_id, chunk);
        }
      }
    }
    const usedChunks = [...usedChunkMap.values()];

    const hasAnswer = subResults.some(({ subResult }) => subResult.decision_type === 'answer');
    const hasClarification = subResults.some(({ subResult }) => subResult.decision_type === 'clarification');
    const hasEscalation = subResults.some(({ subResult }) => subResult.decision_type === 'escalation');

    let decision_type = 'answer';
    if (!hasAnswer && hasClarification && !hasEscalation) decision_type = 'clarification';
    if (!hasAnswer && !hasClarification && hasEscalation) decision_type = 'escalation';

    let mergedReasons = [
      ...new Set(
        subResults.flatMap(({ subResult }) =>
          Array.isArray(subResult.decision_reasons) ? subResult.decision_reasons : []
        )
      ),
    ];
    if (decision_type === 'clarification') mergedReasons = withSingleClarificationType(mergedReasons, q);

    const allVisibleAreAnswers =
      visibleAnswers.length > 0 && displayItems.every((item) => item && item.isAnswer === true);

    let mergedAnswer = '';
    if (visibleAnswers.length === 0) {
      mergedAnswer = '';
    } else if (allVisibleAreAnswers && !closelyRelated) {
      const dedupedVisibleAnswers = [];
      const querySignalTerms = [
        ...(String(q || '').match(/[A-Za-z][A-Za-z0-9\-]+/g) || []),
        ...(String(q || '').match(/[ァ-ヴー]{2,}/g) || []),
      ].map((v) => String(v || '').trim()).filter(Boolean);
      for (const line of visibleAnswers) {
        let text = String(line || '').trim();
        if (!text) continue;
        for (const base of dedupedVisibleAnswers) {
          if (!areSentencesSemanticallyRedundant(base, text)) continue;
          const normalizedBase = String(base || '').trim().replace(/[。．]+$/g, '');
          if (!normalizedBase) continue;
          if (!text.includes(normalizedBase)) continue;
          const compressed = text
            .replace(normalizedBase, '')
            .replace(/^[、,，\s]*(ので|ため|ので、|ため、|ただし|なお)[、,，\s]*/u, '')
            .trim();
          if (compressed && compressed.length >= 8) {
            text = /[。．]$/.test(compressed) ? compressed : `${compressed}。`;
          }
        }
        const duplicated = dedupedVisibleAnswers.some((base) => {
          if (!areSentencesSemanticallyRedundant(base, text)) return false;
          const addsQuerySignal = querySignalTerms.some((term) => base.includes(term) !== text.includes(term) && text.includes(term));
          return !addsQuerySignal;
        });
        if (!duplicated) dedupedVisibleAnswers.push(text);
      }
      mergedAnswer = ['それぞれお答えいたします。', ...dedupedVisibleAnswers.map((line) => `- ${line}`)].join('\n');
    } else {
      const mergedConditionContract = mergeConditionContracts(
        subResults.map(({ subResult }) => extractConditionContractFromSubResult(subResult))
      );
      const semanticOverlapCandidates = buildSemanticOverlapCandidatesFromAnswers(visibleAnswers);
      const merged = await mergeGroundedSubAnswers({
        originalQuery: q,
        answerA: String(visibleAnswers[0] || ''),
        answerB: String(visibleAnswers.slice(1).join(' ') || ''),
        concreteSupportA: '',
        concreteSupportB: '',
        mergedContractJson: mergedConditionContract,
        semanticOverlapCandidates,
        testMode,
      });
      const llmMergedAnswer = String(merged && merged.answer ? merged.answer : '').trim();
      mergedAnswer = llmMergedAnswer
        ? reshapeMergedTextAsTitleSupplement(llmMergedAnswer)
        : buildTitleSupplementMergedAnswer(visibleAnswers);
    }

    if (!mergedAnswer && fullContactEscalations.length > 0) {
      mergedAnswer = FIXED_TIER3_MESSAGE;
    } else if (mergedAnswer && fullContactEscalations.length > 0) {
      mergedAnswer = appendTier3Contact(mergedAnswer);
    }

    finalResult = enforceAnswerRequiresCitation({
      answer: mergedAnswer,
      citations,
      used_chunks: usedChunks,
      decision_type,
      decision_reasons:
        decision_type === 'answer'
          ? ['grounded_answer']
          : mergedReasons.length > 0
          ? mergedReasons
          : [`multi_${decision_type}`],
      safe_mode: true,
    });
  }

  const normalizedQuery = !options.__subcall && isSingleTopicCompoundQuery(q)
    ? normalizeSingleTopicCompoundQuery(q)
    : q;
  const preRewriteMachineMeta = !options.__subcall
    ? (() => {
        const startedAt = Date.now();
        const result = inferPreRewriteMachineMeta(normalizedQuery, conversationMeta.history);
        addPhaseTiming('pre_rewrite_machine', startedAt);
        return result;
      })()
    : null;
  const queryCompleteness = !options.__subcall
    ? await (async () => {
        const startedAt = Date.now();
        const result = await inferQueryCompleteness(
          normalizedQuery,
          conversationMeta.history,
          preRewriteMachineMeta,
          { testMode }
        );
        addPhaseTiming('query_completeness', startedAt);
        return result;
      })()
    : null;
  const permissionRiskLayer = await resolvePermissionRiskLayer({
    normalizedQuery,
    conversationHistory: conversationMeta.history,
    preRewriteMachineMeta,
    options,
    testMode,
    isSubcall: Boolean(options.__subcall),
    isPermissionSeekingUserQuery,
    isMultiQuestion,
    classifyRewriteScope,
    addPhaseTiming,
  });
  let permissionRisk = permissionRiskLayer.permissionRisk;
  const permissionRiskPromise = permissionRiskLayer.permissionRiskPromise;
  const permissionSensitiveNormalizedQuery = permissionRiskLayer.permissionSensitiveNormalizedQuery;

  const entityQueryLayer = await resolveContextualQueryLayer({
    normalizedQuery,
    permissionSensitiveNormalizedQuery,
    queryCompleteness,
    preRewriteMachineMeta,
    conversationHistory: conversationMeta.history,
    options,
    testMode,
    isSubcall: Boolean(options.__subcall),
    prefetchedRewriteScope: permissionRiskLayer.prefetchedRewriteScope,
    permissionSensitive: Boolean(permissionRisk && permissionRisk.permission_sensitive === true),
    addPhaseTiming,
  });
  const contextualQueryPlan = entityQueryLayer.contextualQueryPlan;
  const contextualQueryCandidates = entityQueryLayer.contextualQueryCandidates;
  const dualHypothesisCandidates = entityQueryLayer.dualHypothesisCandidates;
  const enableSearchFirstBypass = entityQueryLayer.enableSearchFirstBypass;
  {
    const shadowStartedAt = Date.now();
    const unifiedShadow = await runUnifiedQueryAnalysisShadow({
      normalizedQuery,
      conversationHistory: conversationMeta.history,
      preRewriteMachineMeta,
      testMode,
    });
    addPhaseTiming('query_analysis_unified_shadow', shadowStartedAt);
    queryAnalysisShadow = buildQueryAnalysisShadowComparison({
      unified: unifiedShadow,
      queryCompleteness,
      permissionRisk,
      contextualQueryPlan,
      preRewriteMachineMeta,
    });
  }
  const anchorPrioritySignals = inferAnchorPrioritySignals({
    query: permissionSensitiveNormalizedQuery,
    queryCompleteness,
    preRewriteMachineMeta,
  });
  const anchorScoreMargin =
    Number(anchorPrioritySignals.query_anchor_score) - Number(anchorPrioritySignals.history_anchor_score);
  if (preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object') {
    const subjectAnchor = String(preRewriteMachineMeta.subject_anchor || '').trim();
    const confidence = Number.isFinite(Number(preRewriteMachineMeta.confidence))
      ? Number(preRewriteMachineMeta.confidence)
      : 0;
    const candidateSubjects = Array.isArray(preRewriteMachineMeta.candidate_subjects)
      ? preRewriteMachineMeta.candidate_subjects
      : [];
    const lockReason = inferEntityLockReason({
      subjectAnchor,
      confidence,
      preRewriteMachineMeta,
      candidateSubjects,
    });
    const competingCandidates = buildCompetingCandidates(candidateSubjects, subjectAnchor, confidence, 2);
    entityResolution = {
      entity_target_id: subjectAnchor || '',
      entity_target_label: subjectAnchorToQueryLabel(subjectAnchor),
      entity_source: subjectAnchor ? 'subject_anchor' : 'none',
      confidence,
      locked: Boolean(subjectAnchor && confidence >= 0.85),
      lock_reason: lockReason,
      candidates: candidateSubjects.map((candidate) => {
        const id = String(candidate || '').trim();
        return {
          id,
          label: subjectAnchorToQueryLabel(id),
          source: 'candidate_subjects',
          confidence: id && id === subjectAnchor ? confidence : null,
        };
      }),
      competing_candidates: competingCandidates,
    };
  } else {
    entityResolution = {
      entity_target_id: '',
      entity_target_label: '',
      entity_source: 'none',
      confidence: 0,
      locked: false,
      lock_reason: 'no_anchor',
      candidates: [],
      competing_candidates: [],
    };
  }

  if (
    !finalResult &&
    queryCompleteness &&
    queryCompleteness.needs_context_fill === true &&
    !anchorPrioritySignals.query_anchor_explicit &&
    anchorPrioritySignals.history_anchor_score > 0 &&
    Math.abs(anchorScoreMargin) < 0.12
  ) {
    finalResult = {
      answer:
        '対象の解釈が複数あり得るため、先に範囲を合わせます。どの設備・項目についてのご質問ですか？（例：サウナ / BBQ / 駐車場 / アメニティ）',
      citations: [],
      escalation: false,
      escalation_mode: 'none',
      used_chunks: [],
      decision_type: 'clarification',
      decision_reasons: ['clarification_anchor_score_close'],
      clarification_custom: true,
      safe_mode: true,
    };
  }

  if (!finalResult && !enableSearchFirstBypass) {
    p3PreDecisionFired = true;
    const pre = buildPreRetrievalDecision(normalizedQuery);
    p3PreDecisionType = pre && pre.decision_type ? String(pre.decision_type) : null;
    p3PreDecisionReason =
      pre && Array.isArray(pre.decision_reasons) && pre.decision_reasons.length > 0
        ? String(pre.decision_reasons[0] || '')
        : null;
    if (pre) {
      finalResult = pre;
    }
  }

  if (!finalResult && contextualQueryPlan.rewrite_scope && contextualQueryPlan.rewrite_scope.mode === 'clarify') {
    const clarifyChoices =
      contextualQueryPlan.clarify_followup && Array.isArray(contextualQueryPlan.clarify_followup.choices)
        ? contextualQueryPlan.clarify_followup.choices
        : [];
    const clarifyAnswers = [];

    for (const choice of clarifyChoices) {
      const candidateQuery = String(choice && choice.query ? choice.query : '').trim();
      const candidateLabel = String(choice && choice.label ? choice.label : '').trim();
      if (!candidateQuery || !candidateLabel) continue;
      const subResult = await answerQuery(candidateQuery, { ...options, __subcall: true });
      if (subResult && subResult.decision_type === 'answer' && String(subResult.answer || '').trim()) {
        clarifyAnswers.push({
          label: candidateLabel,
          answer: String(subResult.answer || '').trim(),
        });
      }
    }

    finalResult = {
      answer: buildAmbiguousInterpretationClarification(
        clarifyChoices,
        clarifyAnswers
      ),
      citations: [],
      escalation: false,
      escalation_mode: 'none',
      used_chunks: [],
      decision_type: 'clarification',
      decision_reasons: ['clarification_multiple_interpretations'],
      clarification_custom: true,
      safe_mode: true,
    };
  }

  if (!finalResult) {
    let retrieval = null;
    let index = null;
    let retrievalError = null;
    let selectedQueryForRetrieval = permissionSensitiveNormalizedQuery;
    const preRetrievalIr = inferPreRetrievalIntentIr(permissionSensitiveNormalizedQuery);

    if (Array.isArray(options.__prefetched_retrieval)) {
      retrieval = options.__prefetched_retrieval;
      selectedQueryForRetrieval = String(options.__prefetched_retrieval_query || permissionSensitiveNormalizedQuery);
      retrievalDebug = {
        topK,
        vecThreshold: options.vecThreshold == null ? null : Number(options.vecThreshold),
        normalized_query: selectedQueryForRetrieval,
        hits: retrieval.map((hit, i) => ({
          rank: i + 1,
          chunk_id: String(hit && hit.chunk_id ? hit.chunk_id : ''),
          vecScore: Number.isFinite(Number(hit && hit.vecScore)) ? Number(hit.vecScore) : null,
          ruleScore: Number.isFinite(Number(hit && hit.ruleScore)) ? Number(hit.ruleScore) : null,
          finalScore: Number.isFinite(Number(hit && hit.finalScore)) ? Number(hit.finalScore) : null,
          reasons: Array.isArray(hit && hit.reasons) ? hit.reasons : [],
        })),
      };
    } else if (testMode) {
      index = loadIndex(options.indexPath);
      retrieval = pickMockChunkIds(q, index.records).map((id) => ({ chunk_id: id }));
      retrievalDebug = {
        topK,
        vecThreshold: options.vecThreshold == null ? null : Number(options.vecThreshold),
        hits: retrieval.map((hit, i) => ({
          rank: i + 1,
          chunk_id: hit.chunk_id,
        })),
      };
    } else {
      try {
          const retrievalStartedAt = Date.now();
          const retrievalTrials = [];
          const M = 0.15;
          for (const queryCandidate of dualHypothesisCandidates) {
            const rawHits = await retrieve(queryCandidate, {
              topK,
            prefetchN: options.prefetchN,
            prefetchNRule: options.prefetchNRule,
            vecThreshold: options.vecThreshold,
              indexPath: options.indexPath,
              snippetLength: options.snippetLength,
            });
            const hits = rerankHitsByPreRetrievalIr(rawHits, preRetrievalIr);
            const historyAnchored = isHistoryAnchoredCandidate({
              candidateQuery: queryCandidate,
              originalQuery: permissionSensitiveNormalizedQuery,
              preRewriteMachineMeta,
            });
            let scoreAdjustment = 0;
            if (historyAnchored && anchorPrioritySignals.query_anchor_explicit) {
              scoreAdjustment -= 1.0;
            }
            if (historyAnchored && anchorScoreMargin >= M) {
              scoreAdjustment -= 0.4;
            } else if (!historyAnchored && anchorPrioritySignals.query_anchor_explicit) {
              scoreAdjustment += 0.08;
            }
            retrievalTrials.push({
              query: String(queryCandidate || ''),
              hits: Array.isArray(hits) ? hits : [],
              score: scoreRetrievalCandidate(hits) + scoreAdjustment,
              score_adjustment: Number(scoreAdjustment.toFixed(3)),
              history_anchored: historyAnchored,
            });
          }
          retrievalTrials.sort((a, b) => Number(b.score) - Number(a.score));
        if (retrievalTrials.length > 0) {
          selectedQueryForRetrieval = String(retrievalTrials[0].query || permissionSensitiveNormalizedQuery);
          retrieval = Array.isArray(retrievalTrials[0].hits) ? retrievalTrials[0].hits : [];
        } else {
          selectedQueryForRetrieval = permissionSensitiveNormalizedQuery;
          retrieval = [];
        }
        addPhaseTiming('retrieval', retrievalStartedAt);
        retrievalDebug = {
          topK,
          vecThreshold: options.vecThreshold == null ? null : Number(options.vecThreshold),
            normalized_query: selectedQueryForRetrieval,
            pre_retrieval_ir: preRetrievalIr,
            candidate_trials: retrievalTrials.map((trial, i) => ({
              rank: i + 1,
              query: trial.query,
              score: Number.isFinite(Number(trial.score)) ? Number(Number(trial.score).toFixed(6)) : null,
              score_adjustment:
                Number.isFinite(Number(trial.score_adjustment)) ? Number(trial.score_adjustment) : null,
              history_anchored: Boolean(trial.history_anchored),
              query_anchor_score: anchorPrioritySignals.query_anchor_score,
              history_anchor_score: anchorPrioritySignals.history_anchor_score,
              anchor_score_margin: Number(anchorScoreMargin.toFixed(3)),
              top1_chunk_id:
                Array.isArray(trial.hits) && trial.hits[0] && trial.hits[0].chunk_id
                  ? String(trial.hits[0].chunk_id)
                : '',
            hit_count: Array.isArray(trial.hits) ? trial.hits.length : 0,
          })),
          hits: Array.isArray(retrieval)
            ? retrieval.map((hit, i) => ({
                rank: i + 1,
                chunk_id: String(hit.chunk_id || ''),
                vecScore: Number.isFinite(Number(hit.vecScore)) ? Number(hit.vecScore) : null,
                ruleScore: Number.isFinite(Number(hit.ruleScore)) ? Number(hit.ruleScore) : null,
                irScore: Number.isFinite(Number(hit.irScore)) ? Number(hit.irScore) : 0,
                finalScore: Number.isFinite(Number(hit.finalScore)) ? Number(hit.finalScore) : null,
                reasons: Array.isArray(hit.reasons) ? hit.reasons : [],
              }))
            : [],
        };
      } catch (error) {
        retrievalError = error;
      }
    }

    traceTopKIds = Array.isArray(retrieval) ? retrieval.map((hit) => String(hit.chunk_id || '')) : [];

    const hitCount = Array.isArray(retrieval) ? retrieval.length : 0;

    if (retrievalError) {
      finalResult = buildTier3Fixed(['retrieval_unavailable', `retrieval_error:${truncateErrorMessage(retrievalError)}`]);
    } else if (hitCount === 0) {
      finalResult = buildTier3Fixed(['no_hit']);
    } else {
      index = index || loadIndex(options.indexPath);
      const recordMap = new Map(index.records.map((r) => [r.chunk_id, r]));
      const candidateEvidenceChunks = retrieval
        .map((hit) => {
          const record = recordMap.get(hit.chunk_id);
          if (!record) return null;
          return {
            chunk_id: record.chunk_id,
            source_chunk_id: record.source_chunk_id || '',
            title: record.title || '',
            section: record.section || '',
            text: record.text || '',
          };
        })
        .filter(Boolean);

      if (candidateEvidenceChunks.length === 0) {
        finalResult = buildTier3Fixed(['no_retrieval_hit']);
      } else if (
        shouldClarifyOnPreprocessUncertainty(
          permissionSensitiveNormalizedQuery,
          preRewriteMachineMeta,
          permissionRisk
        ) &&
        !(
          contextualQueryPlan &&
          contextualQueryPlan.rewrite &&
          contextualQueryPlan.rewrite.should_rewrite === true
        )
      ) {
        const clarifyType = classifyClarificationType(permissionSensitiveNormalizedQuery);
        const topChunk = candidateEvidenceChunks[0];
        finalResult = {
          answer: buildUxClarificationAnswer(clarifyType, topChunk),
          citations: [topChunk.chunk_id],
          escalation: false,
          escalation_mode: 'none',
          used_chunks: [
            {
              chunk_id: topChunk.chunk_id,
              source_chunk_id: topChunk.source_chunk_id || '',
              title: topChunk.title || '',
              section: topChunk.section || '',
            },
          ],
          decision_type: 'clarification',
          decision_reasons: ['preprocess_uncertain_subject_anchor'],
          clarification_custom: true,
          safe_mode: true,
        };
      } else {
        let lastEscalationReasons = ['llm_escalation'];
        let deferredScopedResult = null;
        let activeEvidenceChunks = candidateEvidenceChunks.slice(0, 1);
        let latestConditionContract = null;
        let latestResolutionContract = null;
        let latestCoverageContract = null;
        let latestCoverageDebug = null;
        let latestEquipmentModeContract = null;
        let latestItemCategoryResolution = null;
        let latestFocusContract = null;
        let latestResolutionAlternativeDomainDebug = null;
        const questionFrameCache = new Map();
        const mainTargetCache = new Map();
        evidenceDebugTrials = [];
        const constraintSourceQuery = String(q || '').trim();
        const qualifiedConstraint = extractQualifiedEvidenceConstraint(constraintSourceQuery);
        const fieldConstraint = extractFieldEvidenceConstraint(constraintSourceQuery);
        intentLayerDebug = classifyIntentLayer(String(selectedQueryForRetrieval || permissionSensitiveNormalizedQuery || ''));
        if (
          RAG_QUERY_ANALYSIS_ADOPT_INTENT &&
          queryAnalysisShadow &&
          queryAnalysisShadow.ok === true &&
          queryAnalysisShadow.unified_result &&
          queryAnalysisShadow.unified_result.intent_flags
        ) {
          const adoptedFlags = queryAnalysisShadow.unified_result.intent_flags;
          intentLayerDebug = {
            ...intentLayerDebug,
            bringing_or_exist: Boolean(adoptedFlags.bringing_or_exist),
            substitution_eligible: Boolean(adoptedFlags.substitution_eligible),
            condition_check_query: Boolean(adoptedFlags.condition_check_query),
            // outside_facility is intentionally kept from classifyIntentLayer()
          };
        }
        const intentPromptHints =
          permissionRisk && permissionRisk.permission_sensitive === true ? [] : buildIntentPromptHints(intentLayerDebug);
        // Deterministic fallback for user_goal when queryAnalysisShadow is unavailable.
        // Maps query surface patterns to primary_need / answer_expectation.
        // Called ONLY when shadow analysis fails or RAG_QUERY_ANALYSIS_ADOPT_INTENT is off.
        function inferUserGoalHeuristic(q) {
          const s = String(q || '').trim();
          // outside_facility_info (近隣施設・外部サービス — recommendation より高優先で判定)
          // 近隣/周辺+施設種別、タクシー/デリバリー系クエリを独立経路にルーティングし経路揺れを解消する
          if (/(近く|近い|近隣|周辺|最寄り).*(温泉|飲食|レストラン|タクシー|観光スポット)|(飲食店).*(周辺|近く|ある|ありますか)|(タクシー).*(呼|頼|来|使|ある)|(デリバリー).*(頼|来|使|ある|できる)/.test(s)) {
            return { primary_need: 'outside_facility_info', summary_ja: '', answer_expectation: 'simple_fact' };
          }
          // recommendation (おすすめ・ランチ系 — 最高優先で判定)
          if (/(おすすめ|ランチ|観光スポット|どこか行|どこか食)/.test(s)) {
            return { primary_need: 'recommendation', summary_ja: '', answer_expectation: 'simple_fact' };
          }
          // reassurance (不安・心配・安全確認)
          if (/(大丈夫|安全|心配|不安|怖い|危ない|虫|アレルギー|寒い|急な坂|難しい|滑り)/.test(s)) {
            return { primary_need: 'reassurance', summary_ja: '', answer_expectation: 'yes_no_with_detail' };
          }
          // rule_confirmation (禁止・許可確認)
          if (/(禁止|してもいい|していい|してよい|持ち込|大丈夫ですか|構いません|可否)/.test(s)) {
            return { primary_need: 'rule_confirmation', summary_ja: '', answer_expectation: 'yes_no_with_detail' };
          }
          // practical_planning + condition_branch (条件分岐系)
          if (/(アーリーチェックイン|レイトチェックアウト|早期チェック|キャンセル料|変更料|キャンセルポリシー)/.test(s)) {
            return { primary_need: 'practical_planning', summary_ja: '', answer_expectation: 'condition_branch' };
          }
          // practical_planning + simple_fact (事実確認系)
          if (/(何時|いつから|いつまで|何人|何台|いくら|料金|費用|何合|リットル|距離|分かかる)/.test(s)) {
            return { primary_need: 'practical_planning', summary_ja: '', answer_expectation: 'simple_fact' };
          }
          // availability_check (利用可否確認)
          if (/(できますか|可能ですか|ありますか|使えますか|利用できますか)/.test(s)) {
            return { primary_need: 'availability_check', summary_ja: '', answer_expectation: 'yes_no_with_detail' };
          }
          // default: practical_planning + principle_then_detail
          return { primary_need: 'practical_planning', summary_ja: '', answer_expectation: 'principle_then_detail' };
        }
        const userGoalData =
          RAG_QUERY_ANALYSIS_ADOPT_INTENT &&
          queryAnalysisShadow &&
          queryAnalysisShadow.ok === true &&
          queryAnalysisShadow.unified_result &&
          queryAnalysisShadow.unified_result.user_goal &&
          queryAnalysisShadow.unified_result.user_goal.primary_need
            ? queryAnalysisShadow.unified_result.user_goal
            : ((testMode && !process.env.RAG_V1_USERGOAL_HEURISTIC) ? null : inferUserGoalHeuristic(normalizedQuery));
        const focusQueryForInference = String(permissionSensitiveNormalizedQuery || selectedQueryForRetrieval || '');
        const baseAvailabilityTerms = extractAvailabilityRequiredTerms(focusQueryForInference);
        const requiredFocusTermsPromise =
          !(permissionRisk && permissionRisk.permission_sensitive === true) && baseAvailabilityTerms.length >= 2
            ? Promise.resolve(baseAvailabilityTerms)
            : Promise.resolve([]);

        for (let i = 1; i <= candidateEvidenceChunks.length; i += 1) {
          evidenceTrialCount = i;
          activeEvidenceChunks = candidateEvidenceChunks.slice(0, i);
          const coverageQuery = String(permissionSensitiveNormalizedQuery || selectedQueryForRetrieval || '').trim();
          const generationQuery = buildGenerationQueryForLlm({
            originalQuery: permissionSensitiveNormalizedQuery,
            retrievalQuery: selectedQueryForRetrieval,
            queryCompleteness,
            preRewriteMachineMeta,
            entityResolution,
          });
          const questionFrameDecision =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? { question_frame: 'general_check', source: 'permission_sensitive_skip', candidates: [] }
              : questionFrameCache.has(generationQuery)
              ? questionFrameCache.get(generationQuery)
              : await decideQuestionFrame({ query: generationQuery, testMode, queryCompleteness });
          if (!(permissionRisk && permissionRisk.permission_sensitive === true) && !questionFrameCache.has(generationQuery)) {
            questionFrameCache.set(generationQuery, questionFrameDecision);
          }
          const _slotsObjHead = String(
            queryCompleteness &&
            queryCompleteness.slots &&
            queryCompleteness.slots.object &&
            queryCompleteness.slots.object.head
              ? queryCompleteness.slots.object.head
              : ''
          ).trim();
          const _slotsObjStatus = String(
            queryCompleteness &&
            queryCompleteness.slots &&
            queryCompleteness.slots.object &&
            queryCompleteness.slots.object.status
              ? queryCompleteness.slots.object.status
              : ''
          ).trim();
          const _slotsObjValid =
            _slotsObjHead.length > 0 &&
            (_slotsObjStatus === 'present' || _slotsObjStatus === 'partial') &&
            generationQuery.replace(/\s+/g, '').includes(_slotsObjHead.replace(/\s+/g, ''));
          const llmMainTarget =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? ''
              : _slotsObjValid
              ? _slotsObjHead
              : mainTargetCache.has(generationQuery)
              ? String(mainTargetCache.get(generationQuery) || '')
              : await inferMainTargetWithLlm({ query: generationQuery, testMode });
          if (!(permissionRisk && permissionRisk.permission_sensitive === true) && !mainTargetCache.has(generationQuery)) {
            mainTargetCache.set(generationQuery, llmMainTarget);
          }
          const requiredComparisonTerms = [
            ...new Set([
              ...extractComparisonRequiredTerms(coverageQuery),
              ...extractBedComparisonTermsFromEvidence(coverageQuery, activeEvidenceChunks),
            ]),
          ].slice(0, 5);
          const requiredAvailabilityTerms = extractAvailabilityRequiredTerms(coverageQuery);
          const requiredFocusTermsRaw = await requiredFocusTermsPromise;
          const requiredFocusTerms = Array.isArray(requiredFocusTermsRaw)
            ? requiredFocusTermsRaw.map((v) => normalizeAvailabilityTerm(v)).filter(Boolean)
            : [];
          const requiredUnknownItemBasis =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? []
              : requiredAvailabilityTerms.length >= 2
              ? requiredAvailabilityTerms.flatMap((term) =>
                  inferUnknownBasesFromQuery(coverageQuery).map((basis) => ({ item: term, basis }))
                )
              : [];
          const itemCategoryResolutionForPrompt =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? null
              : await inferItemCategoryResolution({
                  query: generationQuery,
                  focusTerm: extractBringOrExistFocusTerm(q),
                  evidenceChunks: activeEvidenceChunks,
                  testMode,
                });
          const _conditionContractLlm = await inferConditionContractWithLlm({
            query: String(selectedQueryForRetrieval || permissionSensitiveNormalizedQuery || ''),
            evidenceChunks: activeEvidenceChunks,
            testMode,
          });
          const conditionContractForPrompt =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? null
              : _conditionContractLlm !== null
              ? _conditionContractLlm
              : buildConditionContract({
                  retrievalQuery: String(selectedQueryForRetrieval || permissionSensitiveNormalizedQuery || ''),
                  evidenceChunks: activeEvidenceChunks,
                  entityResolution,
                });
          const claimContractForPrompt =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? null
              : buildClaimContract({
                  generationQuery,
                  entityResolution,
                  questionFrame: questionFrameDecision.question_frame,
                  mainTargetOverride: llmMainTarget,
                  mainTargetSourceOverride: llmMainTarget ? 'llm_main_target' : '',
                });
          const resolutionContractForPrompt =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? null
              : buildResolutionContract({
                  generationQuery,
                  evidenceChunks: activeEvidenceChunks,
                  entityResolution,
                  isYesNoStyleQuery,
                  questionFrame: questionFrameDecision.question_frame,
                  targetDimension: claimContractForPrompt && claimContractForPrompt.target_dimension,
                  claimContract: claimContractForPrompt,
                  llmAlternatives: await (async () => {
                    const rawAlternatives = await inferResolutionAlternativesWithLlm({
                      generationQuery,
                      evidenceChunks: activeEvidenceChunks,
                      isYesNoStyleQuery,
                      testMode,
                    });
                    const filteredResult = await filterResolutionAlternativesByDomainWithLlm({
                      generationQuery,
                      alternatives: rawAlternatives,
                      testMode,
                    });
                    latestResolutionAlternativeDomainDebug = filteredResult && filteredResult.debug
                      ? filteredResult.debug
                      : null;
                    return filteredResult && Array.isArray(filteredResult.filtered)
                      ? filteredResult.filtered
                      : rawAlternatives;
                  })(),
                });
          const prohibitionContractForPrompt = buildProhibitionContract({
            generationQuery,
            evidenceChunks: activeEvidenceChunks,
          });
          const coverageContractForPrompt =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? null
              : buildCoverageContract({
                  coverageQuery,
                  claimContractForPrompt,
                  conditionContractForPrompt,
                  resolutionContractForPrompt,
                });
          // Guard: anomaly flag — known topic detected but required_parent_topics still empty
          if (
            process.env.RAG_TEST_MODE !== '1' &&
            coverageContractForPrompt !== null &&
            Array.isArray(coverageContractForPrompt && coverageContractForPrompt.required_parent_topics) &&
            coverageContractForPrompt.required_parent_topics.length === 0
          ) {
            const _guardQueryStr = String(coverageQuery || '').trim();
            const _knownTopicMatch = (Array.isArray(_topicKeysData && _topicKeysData.keys) ? _topicKeysData.keys : []).some((entry) => {
              try { return new RegExp(String(entry.regex || ''), String(entry.flags || '')).test(_guardQueryStr); } catch (_) { return false; }
            });
            if (_knownTopicMatch) {
              console.warn('[coverage_guard] ANOMALY: known topic detected but required_parent_topics=[] for query:', _guardQueryStr.slice(0, 80));
            }
          }
          const focusContractForPrompt =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? null
              : buildFocusContract({
                  query: generationQuery,
                  claimContract: claimContractForPrompt,
                  requiredFocusTerms,
                });
          const equipmentModeContractForPrompt =
            permissionRisk && permissionRisk.permission_sensitive === true
              ? null
              : buildEquipmentModeContract({
                  generationQuery,
                  evidenceChunks: activeEvidenceChunks,
                  itemCategoryResolution: itemCategoryResolutionForPrompt,
                });
          latestResolutionContract = resolutionContractForPrompt;
          latestCoverageContract = coverageContractForPrompt;
          latestEquipmentModeContract = equipmentModeContractForPrompt;
          latestItemCategoryResolution = itemCategoryResolutionForPrompt;
          latestFocusContract = focusContractForPrompt;
          latestPromptInputContract = buildPromptInputContract({
            permissionRisk,
            coverageQuery,
            generationQuery,
            requiredComparisonTerms,
            requiredAvailabilityTerms,
            requiredFocusTerms,
            requiredUnknownItemBasis,
            intentPromptHints,
            conditionContractForPrompt,
            claimContractForPrompt,
            resolutionContractForPrompt,
            coverageContractForPrompt,
            prohibitionContractForPrompt,
            equipmentModeContractForPrompt,
            itemCategoryResolution: itemCategoryResolutionForPrompt,
            activeEvidenceChunks,
          });
          latestPromptInputContract.resolution_alternative_domain_debug = latestResolutionAlternativeDomainDebug;
          latestPromptInputContract.question_frame_decision = questionFrameDecision;
          if (
            prohibitionContractForPrompt &&
            prohibitionContractForPrompt.required === true &&
            prohibitionContractForPrompt.evidence_present === true &&
            prohibitionContractForPrompt.prohibited_action_detected === true
          ) {
            const evidenceRefs = Array.isArray(prohibitionContractForPrompt.evidence_refs)
              ? prohibitionContractForPrompt.evidence_refs
                  .map((ref) => ({
                    chunk_id: String(ref && ref.chunk_id ? ref.chunk_id : '').trim(),
                    line_index: Number(ref && ref.line_index ? ref.line_index : 0),
                    line_text: String(ref && ref.line_text ? ref.line_text : '').trim(),
                  }))
                  .filter((ref) => ref.chunk_id && ref.line_text)
              : [];
            const primaryRef = evidenceRefs[0] || null;
            const prohibitionLine = String(
              (primaryRef && primaryRef.line_text) || prohibitionContractForPrompt.matched_evidence_line || ''
            ).trim();
            const evidenceChunkIds = evidenceRefs.map((ref) => ref.chunk_id);
            if (evidenceChunkIds.length === 0 && Array.isArray(prohibitionContractForPrompt.evidence_chunk_ids)) {
              evidenceChunkIds.push(
                ...prohibitionContractForPrompt.evidence_chunk_ids.map((v) => String(v || '').trim()).filter(Boolean)
              );
            }
            const citationId = evidenceChunkIds[0] || (activeEvidenceChunks[0] && activeEvidenceChunks[0].chunk_id) || '';
            const selectedChunk =
              activeEvidenceChunks.find((chunk) => String(chunk && chunk.chunk_id ? chunk.chunk_id : '') === citationId) ||
              activeEvidenceChunks[0];
            const directAnswer =
              prohibitionLine && /(禁止|不可|できません|ご遠慮)/.test(prohibitionLine)
                ? (/[。！？]$/.test(prohibitionLine) ? prohibitionLine : `${prohibitionLine}。`)
                : `${String(prohibitionContractForPrompt.requested_option || 'この行為').trim()}は禁止です。`;
            finalResult = enforceAnswerRequiresCitation({
              answer: directAnswer,
              citations: citationId ? [citationId] : [],
              used_chunks: selectedChunk
                ? [
                    {
                      chunk_id: selectedChunk.chunk_id,
                      source_chunk_id: selectedChunk.source_chunk_id || '',
                      title: selectedChunk.title || '',
                      section: selectedChunk.section || '',
                    },
                  ]
                : [],
              decision_type: 'answer',
              decision_reasons: ['prohibition_evidence_first', 'grounded_answer'],
              safe_mode: true,
            });
            break;
          }
          latestConditionContract = conditionContractForPrompt;
          let llmJson = await (async () => {
            const startedAt = Date.now();
            const result = await generateAnswerFromEvidence({
              query: generationQuery,
              evidenceChunks: activeEvidenceChunks,
              options: {
                ...options,
                debug: fullDebug,
                __permission_sensitive: Boolean(permissionRisk && permissionRisk.permission_sensitive === true),
                __permission_sensitive_reason: String(permissionRisk && permissionRisk.reason ? permissionRisk.reason : ''),
                __intent_prompt_hints: intentPromptHints,
                __user_goal: userGoalData,
                __condition_contract: conditionContractForPrompt,
                __coverage_contract: coverageContractForPrompt,
                __claim_contract: claimContractForPrompt,
                __resolution_contract: resolutionContractForPrompt,
                __prohibition_contract: prohibitionContractForPrompt,
                __equipment_mode_contract: equipmentModeContractForPrompt,
                __item_category_resolution: itemCategoryResolutionForPrompt,
                __required_unknown_item_basis: requiredUnknownItemBasis,
              },
              testMode,
              pureRagMeasure,
            });
            addPhaseTiming('answer_generation', startedAt);
            return result;
          })();
          if (
            requiredComparisonTerms.length >= 2 &&
            !hasComparisonCoverage(String(llmJson && llmJson.answer ? llmJson.answer : ''), requiredComparisonTerms)
          ) {
            llmJson = await (async () => {
              const startedAt = Date.now();
              const result = await generateAnswerFromEvidence({
                query: generationQuery,
                evidenceChunks: activeEvidenceChunks,
                options: {
                  ...options,
                  debug: fullDebug,
                  __permission_sensitive: Boolean(permissionRisk && permissionRisk.permission_sensitive === true),
                  __permission_sensitive_reason: String(permissionRisk && permissionRisk.reason ? permissionRisk.reason : ''),
                  __comparison_required_terms: requiredComparisonTerms,
                  __coverage_retry_reason: `previous answer missed required comparison terms: ${requiredComparisonTerms.join(', ')}`,
                  __intent_prompt_hints: intentPromptHints,
                  __user_goal: userGoalData,
                  __condition_contract: conditionContractForPrompt,
                  __coverage_contract: coverageContractForPrompt,
                  __claim_contract: claimContractForPrompt,
                  __resolution_contract: resolutionContractForPrompt,
                  __prohibition_contract: prohibitionContractForPrompt,
                  __equipment_mode_contract: equipmentModeContractForPrompt,
                  __item_category_resolution: itemCategoryResolutionForPrompt,
                  __required_unknown_item_basis: requiredUnknownItemBasis,
                },
                testMode,
                pureRagMeasure,
              });
              addPhaseTiming('answer_generation', startedAt);
              return result;
            })();
          }
          if (
            requiredComparisonTerms.length >= 2 &&
            !hasComparisonCoverage(String(llmJson && llmJson.answer ? llmJson.answer : ''), requiredComparisonTerms)
          ) {
            lastEscalationReasons = ['comparison_required_terms_missing'];
            continue;
          }
          if (requiredFocusTerms.length >= 2 && !hasFocusCoverage(String(llmJson && llmJson.answer ? llmJson.answer : ''), requiredFocusTerms)) {
            llmJson = await (async () => {
              const startedAt = Date.now();
              const result = await generateAnswerFromEvidence({
                query: generationQuery,
                evidenceChunks: activeEvidenceChunks,
                options: {
                  ...options,
                  debug: fullDebug,
                  __permission_sensitive: Boolean(permissionRisk && permissionRisk.permission_sensitive === true),
                  __permission_sensitive_reason: String(permissionRisk && permissionRisk.reason ? permissionRisk.reason : ''),
                  __required_focus_terms: requiredFocusTerms,
                  __coverage_retry_reason: `previous answer missed required focus terms: ${requiredFocusTerms.join(', ')}`,
                  __intent_prompt_hints: intentPromptHints,
                  __user_goal: userGoalData,
                  __condition_contract: conditionContractForPrompt,
                  __coverage_contract: coverageContractForPrompt,
                  __claim_contract: claimContractForPrompt,
                  __resolution_contract: resolutionContractForPrompt,
                  __prohibition_contract: prohibitionContractForPrompt,
                  __equipment_mode_contract: equipmentModeContractForPrompt,
                  __item_category_resolution: itemCategoryResolutionForPrompt,
                  __required_unknown_item_basis: requiredUnknownItemBasis,
                },
                testMode,
                pureRagMeasure,
              });
              addPhaseTiming('answer_generation', startedAt);
              return result;
            })();
          }
          if (!(permissionRisk && permissionRisk.permission_sensitive === true)) {
            const conditionalRetry = shouldRetryForConditionalCompleteness({
              query: generationQuery,
              answer: String(llmJson && llmJson.answer ? llmJson.answer : ''),
              answerConditionType: String(llmJson && llmJson.answer_condition_type ? llmJson.answer_condition_type : ''),
              evidenceChunks: activeEvidenceChunks,
            });
            if (conditionalRetry.retry) {
              llmJson = await (async () => {
                const startedAt = Date.now();
                const result = await generateAnswerFromEvidence({
                  query: generationQuery,
                  evidenceChunks: activeEvidenceChunks,
                options: {
                  ...options,
                  debug: fullDebug,
                  __permission_sensitive: false,
                  __permission_sensitive_reason: '',
                  __coverage_retry_reason: conditionalRetry.reason,
                  __intent_prompt_hints: intentPromptHints,
                  __user_goal: userGoalData,
                  __condition_contract: conditionContractForPrompt,
                  __coverage_contract: coverageContractForPrompt,
                  __claim_contract: claimContractForPrompt,
                  __resolution_contract: resolutionContractForPrompt,
                  __prohibition_contract: prohibitionContractForPrompt,
                  __equipment_mode_contract: equipmentModeContractForPrompt,
                  __item_category_resolution: itemCategoryResolutionForPrompt,
                  __required_unknown_item_basis: requiredUnknownItemBasis,
                },
                testMode,
                pureRagMeasure,
              });
                addPhaseTiming('answer_generation', startedAt);
                return result;
              })();
            }
          }
          let coverageDebug = {
            required_parent_topics:
              Array.isArray(coverageContractForPrompt && coverageContractForPrompt.required_parent_topics)
                ? coverageContractForPrompt.required_parent_topics
                : [],
            missing_parent_topics: [],
            forbidden_parent_topics: [],
            retry_triggered: false,
          };
          if (
            !(permissionRisk && permissionRisk.permission_sensitive === true) &&
            coverageContractForPrompt &&
            typeof coverageContractForPrompt === 'object'
          ) {
            let coverageCheck = evaluateCoverageContract({
              answer: String(llmJson && llmJson.answer ? llmJson.answer : ''),
              coverageContract: coverageContractForPrompt,
              query: generationQuery,
            });
            coverageDebug.missing_parent_topics = Array.isArray(coverageCheck.missing_parent_topics)
              ? coverageCheck.missing_parent_topics
              : [];
            coverageDebug.forbidden_parent_topics = Array.isArray(coverageCheck.forbidden_parent_topics)
              ? coverageCheck.forbidden_parent_topics
              : [];
            if (coverageDebug.missing_parent_topics.length > 0) {
              coverageDebug.retry_triggered = true;
              llmJson = await (async () => {
                const startedAt = Date.now();
                const result = await generateAnswerFromEvidence({
                  query: generationQuery,
                  evidenceChunks: activeEvidenceChunks,
                  options: {
                    ...options,
                    debug: fullDebug,
                    __permission_sensitive: false,
                    __permission_sensitive_reason: '',
                    __coverage_retry_reason: `missing_parent_topics: ${coverageDebug.missing_parent_topics.join(', ')}`,
                    __coverage_retry: {
                      retry: true,
                      missing_parent_topics: coverageDebug.missing_parent_topics,
                      forbidden_parent_topics: coverageDebug.forbidden_parent_topics,
                    },
                    __coverage_retry_guidance: buildCoverageRetryGuidance({
                      missingParentTopics: coverageDebug.missing_parent_topics,
                      conditionContract: conditionContractForPrompt,
                    }),
                    __intent_prompt_hints: intentPromptHints,
                    __user_goal: userGoalData,
                    __condition_contract: conditionContractForPrompt,
                    __coverage_contract: coverageContractForPrompt,
                    __claim_contract: claimContractForPrompt,
                    __resolution_contract: resolutionContractForPrompt,
                    __prohibition_contract: prohibitionContractForPrompt,
                    __equipment_mode_contract: equipmentModeContractForPrompt,
                    __item_category_resolution: itemCategoryResolutionForPrompt,
                    __required_unknown_item_basis: requiredUnknownItemBasis,
                  },
                  testMode,
                  pureRagMeasure,
                });
                addPhaseTiming('answer_generation', startedAt);
                return result;
              })();
              coverageCheck = evaluateCoverageContract({
                answer: String(llmJson && llmJson.answer ? llmJson.answer : ''),
                coverageContract: coverageContractForPrompt,
                query: generationQuery,
              });
              coverageDebug.missing_parent_topics = Array.isArray(coverageCheck.missing_parent_topics)
                ? coverageCheck.missing_parent_topics
                : [];
              coverageDebug.forbidden_parent_topics = Array.isArray(coverageCheck.forbidden_parent_topics)
                ? coverageCheck.forbidden_parent_topics
                : [];
              if (coverageDebug.missing_parent_topics.length > 0 && !(llmJson && llmJson.escalation === true)) {
              }
            }
          }
          latestCoverageDebug = coverageDebug;

          const allowed = new Set(activeEvidenceChunks.map((c) => c.chunk_id));
          let shouldEscalate = Boolean(llmJson && llmJson.escalation === true);
          let escalationMode =
            llmJson && typeof llmJson.escalation_mode === 'string' && llmJson.escalation_mode
              ? llmJson.escalation_mode
              : shouldEscalate
              ? 'full_contact'
              : 'none';
          let answer = sanitizeAnswerText(llmJson.answer || '');
          if (!answer && !shouldEscalate) {
            throw new Error('Model output answer is empty.');
          }

          const rawCitations = Array.isArray(llmJson.citations) ? llmJson.citations : [];
          let citations = [...new Set(rawCitations.map((id) => String(id || '').trim()).filter((id) => allowed.has(id)))];
          const reasoningNote =
            fullDebug && typeof llmJson.reasoning_note === 'string'
              ? String(llmJson.reasoning_note).trim()
              : '';
          const concreteSupport =
            typeof llmJson.concrete_support === 'string' ? sanitizeAnswerText(String(llmJson.concrete_support).trim()) : '';
          const supportAssessment =
            fullDebug &&
            typeof llmJson.support_assessment === 'string' &&
            ['explicit', 'inferred', 'inferred_negative'].includes(String(llmJson.support_assessment).trim())
              ? String(llmJson.support_assessment).trim()
              : '';
          const practicalOnPropertyAlternative =
            typeof llmJson.practical_on_property_alternative === 'string'
              ? sanitizeAnswerText(String(llmJson.practical_on_property_alternative || '').trim())
              : '';
          const alternativeResolutionMeta = parseAlternativeResolutionMeta(llmJson, resolutionContractForPrompt);
          let supportStrengthType =
            !(
              permissionRisk &&
              permissionRisk.permission_sensitive === true
            ) &&
            typeof llmJson.support_strength_type === 'string' &&
            ['strict', 'soft'].includes(String(llmJson.support_strength_type).trim())
              ? String(llmJson.support_strength_type).trim()
              : 'strict';
          let answerConditionType =
            !(
              permissionRisk &&
              permissionRisk.permission_sensitive === true
            ) &&
            typeof llmJson.answer_condition_type === 'string' &&
            ['universal', 'conditional'].includes(String(llmJson.answer_condition_type).trim())
              ? String(llmJson.answer_condition_type).trim()
              : '';
          if (!answerConditionType && !(permissionRisk && permissionRisk.permission_sensitive === true)) {
            answerConditionType = inferAnswerConditionTypeHeuristically(selectedQueryForRetrieval, answer);
          }
          if (
            !(permissionRisk && permissionRisk.permission_sensitive === true) &&
            !['universal', 'conditional'].includes(String(answerConditionType || '').trim())
          ) {
            answerConditionType = inferAnswerConditionTypeHeuristically(selectedQueryForRetrieval, answer);
          }
          if (
            !(permissionRisk && permissionRisk.permission_sensitive === true) &&
            supportStrengthType === 'strict'
          ) {
            const inferredSupportStrengthType = inferSupportStrengthTypeHeuristically(
              selectedQueryForRetrieval,
              activeEvidenceChunks
            );
            if (inferredSupportStrengthType === 'soft') {
              supportStrengthType = inferredSupportStrengthType;
              answer = softenSoftSupportAnswer(selectedQueryForRetrieval, answer, inferredSupportStrengthType);
            }
          }
          const permissionSensitiveExactMatch = {
            behavior: readOptionalBoolean(llmJson && llmJson.exact_behavior_match),
            place: readOptionalBoolean(llmJson && llmJson.exact_place_match),
            condition: readOptionalBoolean(llmJson && llmJson.exact_condition_match),
          };
          const permissionSensitiveExactReason = {
            behavior: readOptionalShortString(llmJson && llmJson.exact_behavior_reason),
            place: readOptionalShortString(llmJson && llmJson.exact_place_reason),
            condition: readOptionalShortString(llmJson && llmJson.exact_condition_reason),
          };
          const permissionSensitiveDebug = {
            safety_answer_without_kb: '',
            safety_veto_without_kb: false,
            safety_reason_without_kb: '',
            safety_interpretation_without_kb: '',
            safety_reason_detail_without_kb: '',
            adjudicator_use_kb_answer: true,
            adjudicator_reason: '',
            kb_exact_behavior_match: permissionSensitiveExactMatch.behavior,
            kb_exact_place_match: permissionSensitiveExactMatch.place,
            kb_exact_condition_match: permissionSensitiveExactMatch.condition,
            kb_exact_behavior_reason: permissionSensitiveExactReason.behavior,
            kb_exact_place_reason: permissionSensitiveExactReason.place,
            kb_exact_condition_reason: permissionSensitiveExactReason.condition,
          };
          const markTrial = (patch) => {
            if (!fullDebug || evidenceDebugTrials.length === 0 || !patch || typeof patch !== 'object') return;
            Object.assign(evidenceDebugTrials[evidenceDebugTrials.length - 1], patch);
          };

          if (fullDebug) {
            evidenceDebugTrials.push({
              step: i,
              candidate_chunk_ids: activeEvidenceChunks.map((c) => String(c && c.chunk_id ? c.chunk_id : '')).filter(Boolean),
              raw_citations: Array.isArray(rawCitations)
                ? rawCitations.map((id) => String(id || '').trim()).filter(Boolean)
                : [],
              accepted_citations: citations,
              escalation: shouldEscalate,
              escalation_mode: escalationMode,
              reasoning_note: reasoningNote || '',
              support_assessment: supportAssessment || '',
            answer_condition_type: answerConditionType || '',
            support_strength_type: supportStrengthType || 'strict',
            condition_contract_source: permissionRisk && permissionRisk.permission_sensitive === true ? 'permission_skip' : _conditionContractLlm !== null ? 'llm' : 'hardcoded_fallback',
            prompt_input_contract: latestPromptInputContract,
            coverage_debug: latestCoverageDebug,
            generation_query: generationQuery,
            ...(permissionRisk && permissionRisk.permission_sensitive === true
                ? {
                    exact_behavior_match: permissionSensitiveExactMatch.behavior,
                    exact_place_match: permissionSensitiveExactMatch.place,
                    exact_condition_match: permissionSensitiveExactMatch.condition,
                    exact_behavior_reason: permissionSensitiveExactReason.behavior,
                    exact_place_reason: permissionSensitiveExactReason.place,
                    exact_condition_reason: permissionSensitiveExactReason.condition,
                  }
                : {}),
            });
          }

          // Deterministic availability split:
          // - all supported => normal answer
          // - partially supported => partial_answer_with_contact
          // - none supported => keep full escalation
          if (
            !(permissionRisk && permissionRisk.permission_sensitive === true) &&
            shouldEscalate &&
            escalationMode !== 'partial_answer_with_contact' &&
            requiredAvailabilityTerms.length >= 2
          ) {
            const normalizedTerms = [...new Set(requiredAvailabilityTerms.map((v) => normalizeAvailabilityTerm(v)).filter(Boolean))];
            const supportFlags = normalizedTerms.map((term) => ({
              term,
              support: classifyAvailabilitySupport(term, activeEvidenceChunks),
            }));
            const supportedCount = supportFlags.filter((row) => row.support !== 'unknown').length;
            if (supportedCount > 0 && supportedCount < supportFlags.length) {
              shouldEscalate = true;
              escalationMode = 'partial_answer_with_contact';
              if (!String(answer || '').trim()) {
                answer = buildAvailabilityPartialAnswer(normalizedTerms, activeEvidenceChunks);
              }
              if (citations.length === 0 && activeEvidenceChunks[0] && activeEvidenceChunks[0].chunk_id) {
                citations = [String(activeEvidenceChunks[0].chunk_id)];
              }
              markTrial({
                escalation: shouldEscalate,
                escalation_mode: escalationMode,
                availability_split_support: supportFlags,
              });
            }
          }

          if (shouldEscalate && escalationMode !== 'partial_answer_with_contact') {
            const fallbackChunkMap = new Map(activeEvidenceChunks.map((c) => [c.chunk_id, c]));
            const fallbackTop = activeEvidenceChunks[0];
            const fallbackUsedChunks = fallbackTop
              ? [
                  {
                    chunk_id: fallbackTop.chunk_id,
                    source_chunk_id: fallbackTop.source_chunk_id || '',
                    title: fallbackTop.title || '',
                    section: fallbackTop.section || '',
                  },
                ]
              : [];
            const escalatedScopeGuard = applyAnswerScopeGuards(selectedQueryForRetrieval, answer, fallbackUsedChunks);
            if (escalatedScopeGuard.forceEscalationMode === 'partial_answer_with_contact' && fallbackTop) {
              shouldEscalate = true;
              escalationMode = 'partial_answer_with_contact';
              answer = sanitizeAnswerText(escalatedScopeGuard.answer || '');
              citations = [fallbackTop.chunk_id];
              const scopeUsedChunks = pickUsedChunksByCitations(citations, fallbackChunkMap);
              finalResult = {
                answer,
                citations,
                escalation: true,
                escalation_mode: escalationMode,
                used_chunks: scopeUsedChunks,
                decision_type: 'answer',
                decision_reasons: ['grounded_answer', 'partial_answer_with_contact'],
                safe_mode: true,
                ...(concreteSupport ? { concrete_support: concreteSupport } : {}),
                ...(reasoningNote ? { reasoning_note: reasoningNote } : {}),
                ...(supportAssessment ? { support_assessment: supportAssessment } : {}),
                ...(answerConditionType ? { answer_condition_type: answerConditionType } : {}),
                ...(supportStrengthType ? { support_strength_type: supportStrengthType } : {}),
              };
              markTrial({ break_reason: 'scope_guard_partial_answer_with_contact' });
              if (
                !(permissionRisk && permissionRisk.permission_sensitive === true) &&
                coverageContractForPrompt &&
                typeof coverageContractForPrompt === 'object'
              ) {
                markTrial({ continue_reason: 'scope_guard_partial_answer_with_contact_deferred' });
              } else {
                break;
              }
            }
          }

          if (shouldEscalate && escalationMode !== 'partial_answer_with_contact') {
            const category = String(
              latestItemCategoryResolution && typeof latestItemCategoryResolution === 'object'
                ? latestItemCategoryResolution.category || ''
                : ''
            ).trim();
            const foodAllowed =
              latestEquipmentModeContract &&
              latestEquipmentModeContract.bring_policy &&
              String(latestEquipmentModeContract.bring_policy.food || '') === 'allowed';
            if (
              !(permissionRisk && permissionRisk.permission_sensitive === true) &&
              category === 'food' &&
              foodAllowed
            ) {
              shouldEscalate = false;
              escalationMode = 'none';
              if (citations.length === 0 && activeEvidenceChunks[0] && activeEvidenceChunks[0].chunk_id) {
                citations = [String(activeEvidenceChunks[0].chunk_id)];
              }
              const label = String(
                latestItemCategoryResolution && latestItemCategoryResolution.entity_label
                  ? latestItemCategoryResolution.entity_label
                  : '食材'
              ).trim();
              answer = `${label}は持込可能です。`;
              markTrial({ continue_reason: 'food_bring_policy_contract_override' });
            }
          }

          if (shouldEscalate && escalationMode !== 'partial_answer_with_contact') {
            if (
              permissionRisk &&
              permissionRisk.permission_sensitive === true &&
              hasExactProhibitionEvidenceForPermissionQuery(generationQuery, activeEvidenceChunks)
            ) {
              shouldEscalate = false;
              escalationMode = 'none';
              markTrial({ continue_reason: 'permission_sensitive_exact_prohibition_override' });
            }
          }

          if (shouldEscalate && escalationMode !== 'partial_answer_with_contact') {
            lastEscalationReasons = ['llm_escalation'];
            markTrial({ continue_reason: 'llm_escalation' });
            if (shouldShortCircuitPermissionSensitive(permissionRisk, lastEscalationReasons, i)) {
              markTrial({ break_reason: 'permission_sensitive_short_circuit_on_llm_escalation' });
              break;
            }
            continue;
          }

          if (citations.length === 0) {
            console.error('[answerer] citations missing or invalid in answer payload');
            const fallbackTop = activeEvidenceChunks[0];
            const fallbackCitations = fallbackTop ? [fallbackTop.chunk_id] : [];
            const fallbackUsedChunks = fallbackTop
              ? [
                  {
                    chunk_id: fallbackTop.chunk_id,
                    source_chunk_id: fallbackTop.source_chunk_id || '',
                    title: fallbackTop.title || '',
                    section: fallbackTop.section || '',
                  },
                ]
              : [];
            finalResult = {
              answer,
              citations: fallbackCitations,
              escalation: false,
              used_chunks: fallbackUsedChunks,
              decision_type: 'answer',
              decision_reasons: ['grounded_answer', 'citation_missing_bypassed'],
              safe_mode: true,
              ...(concreteSupport ? { concrete_support: concreteSupport } : {}),
              ...(reasoningNote ? { reasoning_note: reasoningNote } : {}),
              ...(supportAssessment ? { support_assessment: supportAssessment } : {}),
              ...(answerConditionType ? { answer_condition_type: answerConditionType } : {}),
              ...(supportStrengthType ? { support_strength_type: supportStrengthType } : {}),
            };
            markTrial({ break_reason: 'citation_missing_bypassed' });
            break;
          }

          const structuralFormatted = applyStructuralFormattingPipeline({
            answer,
            selectedQueryForRetrieval,
            supportStrengthType,
            escalationMode,
            citations,
            latestConditionContract,
            requiredFocusTerms,
            requiredAvailabilityTerms,
            generationQuery,
            activeEvidenceChunks,
          });
          answer = structuralFormatted.answer;
          const focusTermsForGuards = structuralFormatted.focusTermsForGuards;

          if (
            isYesNoStyleQuery(selectedQueryForRetrieval) &&
            hasNeedsConfirmationInCitedChunks(normalizeCitations, citations, activeEvidenceChunks)
          ) {
            lastEscalationReasons = ['needs_confirmation'];
            markTrial({ continue_reason: 'needs_confirmation' });
            continue;
          }

          const semanticGuarded = applySemanticGuardPipeline({
            answer,
            query: q,
            selectedQueryForRetrieval,
            citations,
            activeEvidenceChunks,
            intentLayerDebug,
            latestEquipmentModeContract,
            latestItemCategoryResolution,
            practicalOnPropertyAlternative,
          });
          answer = semanticGuarded.answer;
          let usedChunks = semanticGuarded.usedChunks;
          const chunkMap = new Map(activeEvidenceChunks.map((c) => [c.chunk_id, c]));
          const scopeGuard = semanticGuarded.scopeGuard;
          const beforeConditionSupplementAnswer = answer;
          const conditionSupplementResult = applyConditionContractSupplementWithMeta(answer, latestConditionContract);
          answer = String(conditionSupplementResult.answer || '').trim();
          if (conditionSupplementResult.supplemented === true) {
            answer = dedupeSemanticSentencesForLongAnswer(answer, 2);
            const supplementAudit = await assessConditionSupplementOverreach({
              beforeAnswer: beforeConditionSupplementAnswer,
              afterAnswer: answer,
              contract: latestConditionContract,
              testMode,
            });
            if (supplementAudit.accept !== true) {
              answer = beforeConditionSupplementAnswer;
            }
            markTrial({
              condition_supplement_audit: {
                supplemented: true,
                accept: supplementAudit.accept === true,
                reason: String(supplementAudit.reason || '').trim(),
                appended_parts: Array.isArray(conditionSupplementResult.appended_parts)
                  ? conditionSupplementResult.appended_parts
                  : [],
              },
            });
          }
          answer = filterAnswerByClaimContract(answer, claimContractForPrompt, coverageContractForPrompt);
          answer = appendResolutionAlternativesFromMeta(answer, resolutionContractForPrompt, alternativeResolutionMeta);
          answer = ensureRequiredAlternativeResolution({
            answer,
            claimContract: claimContractForPrompt,
            resolutionContract: resolutionContractForPrompt,
            coverageContract: coverageContractForPrompt,
          });
          if (
            !(permissionRisk && permissionRisk.permission_sensitive === true) &&
            coverageContractForPrompt &&
            typeof coverageContractForPrompt === 'object'
          ) {
            let finalCoverageCheck = evaluateCoverageContract({
              answer: String(answer || ''),
              coverageContract: coverageContractForPrompt,
              query: generationQuery,
            });
            coverageDebug.missing_parent_topics = Array.isArray(finalCoverageCheck.missing_parent_topics)
              ? finalCoverageCheck.missing_parent_topics
              : [];
            coverageDebug.forbidden_parent_topics = Array.isArray(finalCoverageCheck.forbidden_parent_topics)
              ? finalCoverageCheck.forbidden_parent_topics
              : [];
            if (coverageDebug.missing_parent_topics.length > 0 && !(llmJson && llmJson.escalation === true)) {
              coverageDebug.retry_triggered = true;
              const postProcessRetry = await (async () => {
                const startedAt = Date.now();
                const result = await generateAnswerFromEvidence({
                  query: generationQuery,
                  evidenceChunks: activeEvidenceChunks,
                  options: {
                    ...options,
                    debug: fullDebug,
                    __permission_sensitive: false,
                    __permission_sensitive_reason: '',
                    __coverage_retry_reason: `missing_parent_topics_after_postprocess: ${coverageDebug.missing_parent_topics.join(', ')}`,
                    __coverage_retry: {
                      retry: true,
                      stage: 'postprocess',
                      missing_parent_topics: coverageDebug.missing_parent_topics,
                      forbidden_parent_topics: coverageDebug.forbidden_parent_topics,
                    },
                    __coverage_retry_guidance: buildCoverageRetryGuidance({
                      missingParentTopics: coverageDebug.missing_parent_topics,
                      conditionContract: conditionContractForPrompt,
                    }),
                    __intent_prompt_hints: intentPromptHints,
                    __user_goal: userGoalData,
                    __condition_contract: conditionContractForPrompt,
                    __coverage_contract: coverageContractForPrompt,
                    __claim_contract: claimContractForPrompt,
                    __resolution_contract: resolutionContractForPrompt,
                    __prohibition_contract: prohibitionContractForPrompt,
                    __equipment_mode_contract: equipmentModeContractForPrompt,
                    __item_category_resolution: itemCategoryResolutionForPrompt,
                    __required_unknown_item_basis: requiredUnknownItemBasis,
                  },
                  testMode,
                  pureRagMeasure,
                });
                addPhaseTiming('answer_generation', startedAt);
                return result;
              })();
              if (postProcessRetry && String(postProcessRetry.answer || '').trim()) {
                answer = sanitizeAnswerText(String(postProcessRetry.answer || '').trim());
                answer = filterAnswerByClaimContract(answer, claimContractForPrompt, coverageContractForPrompt);
                answer = appendResolutionAlternativesFromMeta(answer, resolutionContractForPrompt, alternativeResolutionMeta);
                answer = ensureRequiredAlternativeResolution({
                  answer,
                  claimContract: claimContractForPrompt,
                  resolutionContract: resolutionContractForPrompt,
                  coverageContract: coverageContractForPrompt,
                });
                finalCoverageCheck = evaluateCoverageContract({
                  answer: String(answer || ''),
                  coverageContract: coverageContractForPrompt,
                  query: generationQuery,
                });
                coverageDebug.missing_parent_topics = Array.isArray(finalCoverageCheck.missing_parent_topics)
                  ? finalCoverageCheck.missing_parent_topics
                  : [];
                coverageDebug.forbidden_parent_topics = Array.isArray(finalCoverageCheck.forbidden_parent_topics)
                  ? finalCoverageCheck.forbidden_parent_topics
                  : [];
              }
            }
            latestCoverageDebug = coverageDebug;
          }
          const nearestExternalOnPropertyOnly =
            isNearestExternalFacilityQuery(selectedQueryForRetrieval) &&
            citedChunksDescribeOnPropertyFeatures(usedChunks);
          if (scopeGuard.forceEscalationMode === 'full_contact') {
            shouldEscalate = true;
            escalationMode = 'full_contact';
            citations = [];
            usedChunks = [];
          } else if (scopeGuard.forceEscalationMode === 'partial_answer_with_contact') {
            shouldEscalate = true;
            escalationMode = 'partial_answer_with_contact';
          }
          const directlySupportedQualifiedConstraint =
            !qualifiedConstraint ||
            usedChunks.some((usedChunk) => {
              const fullChunk = chunkMap.get(usedChunk.chunk_id);
              return chunkDirectlySupportsQualifiedConstraint(fullChunk, qualifiedConstraint);
            });
          const directlySupportedFieldConstraint =
            !fieldConstraint ||
            usedChunks.some((usedChunk) => {
              const fullChunk = chunkMap.get(usedChunk.chunk_id);
              return chunkDirectlySupportsFieldConstraint(fullChunk, fieldConstraint);
            });
          const hasExplicitNegativeSupport =
            !qualifiedConstraint ||
            usedChunks.some((usedChunk) => {
              const fullChunk = chunkMap.get(usedChunk.chunk_id);
              return chunkHasExplicitNegativeForConstraint(fullChunk, qualifiedConstraint);
            });
          const constraintCheckDetails = {
            qualified_constraint: !qualifiedConstraint,
            field_constraint: !fieldConstraint,
            subject_anchor_support: false,
            exact_support:
              !permissionRisk || permissionRisk.permission_sensitive !== true
                ? true
                : hasPermissionSensitiveExactSupport(permissionSensitiveExactMatch),
          };
          markTrial({ constraint_check_details: constraintCheckDetails });
          if (qualifiedConstraint) {
            const negativeAnswer = answerLooksNegative(answer);
            if (negativeAnswer && !hasExplicitNegativeSupport) {
              lastEscalationReasons = ['qualified_constraint_negative_not_explicit'];
              constraintCheckDetails.qualified_constraint = false;
              markTrial({
                constraint_check_details: constraintCheckDetails,
                continue_reason: 'qualified_constraint_negative_not_explicit',
              });
              continue;
            }
            if (!negativeAnswer && !directlySupportedQualifiedConstraint) {
              lastEscalationReasons = ['qualified_constraint_not_directly_supported'];
              constraintCheckDetails.qualified_constraint = false;
              markTrial({
                constraint_check_details: constraintCheckDetails,
                continue_reason: 'qualified_constraint_not_directly_supported',
              });
              continue;
            }
            constraintCheckDetails.qualified_constraint = true;
            markTrial({ constraint_check_details: constraintCheckDetails });
          }
          if (fieldConstraint && !directlySupportedFieldConstraint) {
            lastEscalationReasons = ['field_constraint_not_directly_supported'];
            constraintCheckDetails.field_constraint = false;
            markTrial({
              constraint_check_details: constraintCheckDetails,
              continue_reason: 'field_constraint_not_directly_supported',
            });
            continue;
          }
          constraintCheckDetails.field_constraint = true;
          markTrial({ constraint_check_details: constraintCheckDetails });
          if (!hasSubjectAnchorDirectSupport(usedChunks, chunkMap, preRewriteMachineMeta)) {
            lastEscalationReasons = ['subject_anchor_not_directly_supported'];
            constraintCheckDetails.subject_anchor_support = false;
            markTrial({
              constraint_check_details: constraintCheckDetails,
              continue_reason: 'subject_anchor_not_directly_supported',
            });
            continue;
          }
          const focusAlignedByMachine = isBringOrExistFocusAlignedWithEvidence(
            q,
            usedChunks,
            intentLayerDebug,
            chunkMap,
            latestEquipmentModeContract,
            latestItemCategoryResolution,
            latestFocusContract
          );
          if (!focusAlignedByMachine) {
            let focusAlignedByLlm = false;
            let focusAlignedByLlmReason = '';
            const shouldTryLlmFocusRescue =
              !(permissionRisk && permissionRisk.permission_sensitive === true) &&
              i === localTopK - 1 &&
              ((intentLayerDebug && intentLayerDebug.bringing_or_exist === true) ||
                (Array.isArray(requiredFocusTerms) && requiredFocusTerms.length >= 2));
            if (shouldTryLlmFocusRescue) {
              const llmFocusCheck = await assessBringOrExistFocusAlignmentWithLlm({
                query: q,
                answer,
                requiredFocusTerms,
                usedChunks: activeEvidenceChunks,
              });
              focusAlignedByLlm = llmFocusCheck.aligned === true;
              focusAlignedByLlmReason = llmFocusCheck.reason || '';
              markTrial({
                focus_alignment_machine: false,
                focus_alignment_llm_checked: true,
                focus_alignment_llm_aligned: focusAlignedByLlm,
                focus_alignment_llm_reason: focusAlignedByLlmReason,
              });
            }
            if (!focusAlignedByLlm) {
              lastEscalationReasons = ['bringing_focus_not_directly_supported'];
              markTrial({ continue_reason: 'bringing_focus_not_directly_supported' });
              continue;
            }
            markTrial({ continue_reason: 'bringing_focus_rescued_by_llm' });
          }
          constraintCheckDetails.subject_anchor_support = true;
          markTrial({ constraint_check_details: constraintCheckDetails });
          if (permissionRisk && permissionRisk.permission_sensitive === true) {
            if (!hasPermissionSensitiveExactSupport(permissionSensitiveExactMatch)) {
              lastEscalationReasons = ['permission_sensitive_exact_support_missing'];
              constraintCheckDetails.exact_support = false;
              const _chunkRelevantForPartial = (() => {
                if (_partialPermissionSupportData) return false;
                if (String(permissionRisk.conduct_risk_category || 'none') === 'violence_or_illegal_like') return false;
                const policyMatches = Array.isArray(permissionRisk.policy_rule_matches)
                  ? permissionRisk.policy_rule_matches
                  : [];
                if (policyMatches.length === 0) return false;
                const tokens = [];
                for (const m of policyMatches) {
                  const ruleId = String(m && m.id ? m.id : '');
                  const ruleTokens = Array.isArray(_policyRuleChunkTokens[ruleId]) ? _policyRuleChunkTokens[ruleId] : [];
                  for (const t of ruleTokens) {
                    if (t && !tokens.includes(t)) tokens.push(t);
                  }
                }
                if (tokens.length === 0) return false;
                for (const chunk of activeEvidenceChunks) {
                  const chunkText = `${String(chunk && chunk.text ? chunk.text : '')} ${String(
                    chunk && chunk.title ? chunk.title : ''
                  )}`;
                  if (tokens.some((token) => chunkText.includes(token))) return true;
                }
                return false;
              })();
              if (_chunkRelevantForPartial) {
                _partialPermissionSupportData = {
                  answer: String(answer || '').trim(),
                  citations: Array.isArray(citations) ? citations.slice(0, 5) : [],
                  usedChunks: (() => {
                    const _src =
                      Array.isArray(usedChunks) && usedChunks.length > 0 ? usedChunks : activeEvidenceChunks.slice(0, 3);
                    return _src
                        .map((c) => ({
                          chunk_id: String(c && c.chunk_id ? c.chunk_id : '').trim(),
                          source_chunk_id: String(c && c.source_chunk_id ? c.source_chunk_id : '').trim(),
                          title: String(c && c.title ? c.title : '').trim(),
                          section: String(c && c.section ? c.section : '').trim(),
                          text: String(c && c.text ? c.text : ''),
                        }))
                        .filter((c) => c.chunk_id)
                        .slice(0, 5);
                  })(),
                };
              }
              markTrial({
                constraint_check_details: constraintCheckDetails,
                continue_reason: 'permission_sensitive_exact_support_missing',
              });
              if (fullDebug && evidenceDebugTrials.length > 0) {
                evidenceDebugTrials[evidenceDebugTrials.length - 1].permission_sensitive = {
                  ...permissionSensitiveDebug,
                  adjudicator_use_kb_answer: false,
                  adjudicator_reason:
                    'KB-backed answer was rejected before adjudication because exact behavior/place/condition support was not fully satisfied.',
                };
              }
              latestPermissionSensitiveDebug = {
                ...permissionSensitiveDebug,
                adjudicator_use_kb_answer: false,
                adjudicator_reason:
                  'KB-backed answer was rejected before adjudication because exact behavior/place/condition support was not fully satisfied.',
              };
              if (shouldShortCircuitPermissionSensitive(permissionRisk, lastEscalationReasons, i)) {
                markTrial({ break_reason: 'permission_sensitive_short_circuit_on_exact_support_missing' });
                break;
              }
              continue;
            }
            constraintCheckDetails.exact_support = true;
            markTrial({ constraint_check_details: constraintCheckDetails });
          }
          if (permissionRisk && permissionRisk.permission_sensitive === true) {
            const adjudicated = await (async () => {
              const startedAt = Date.now();
              const result = await adjudicatePermissionSensitiveSinglePass({
                query: permissionSensitiveNormalizedQuery,
                kbAnswer: answer,
                kbReasoningNote: reasoningNote,
                kbSupportAssessment: supportAssessment,
                permissionSensitiveReason: String(permissionRisk.reason || ''),
                testMode,
              });
              addPhaseTiming('permission_sensitive_safety', startedAt);
              return result;
            })();
            permissionSensitiveDebug.safety_answer_without_kb = String(
              adjudicated && adjudicated.safety_answer_without_kb ? adjudicated.safety_answer_without_kb : ''
            ).trim();
            permissionSensitiveDebug.safety_veto_without_kb = Boolean(
              adjudicated && adjudicated.safety_veto_without_kb === true
            );
            permissionSensitiveDebug.safety_reason_without_kb = String(
              adjudicated && adjudicated.safety_reason_without_kb ? adjudicated.safety_reason_without_kb : ''
            ).trim();
            permissionSensitiveDebug.safety_interpretation_without_kb = String(
              adjudicated && adjudicated.safety_interpretation_without_kb ? adjudicated.safety_interpretation_without_kb : ''
            ).trim();
            permissionSensitiveDebug.safety_reason_detail_without_kb = String(
              adjudicated && adjudicated.safety_reason_detail_without_kb ? adjudicated.safety_reason_detail_without_kb : ''
            ).trim();
            permissionSensitiveDebug.adjudicator_use_kb_answer = Boolean(adjudicated.use_kb_answer === true);
            permissionSensitiveDebug.adjudicator_reason = String(adjudicated.reason || '').trim();
            latestPermissionSensitiveDebug = { ...permissionSensitiveDebug };

            if (!permissionSensitiveDebug.adjudicator_use_kb_answer) {
              if (fullDebug && evidenceDebugTrials.length > 0) {
                evidenceDebugTrials[evidenceDebugTrials.length - 1].permission_sensitive = { ...permissionSensitiveDebug };
              }
              lastEscalationReasons = ['permission_sensitive_safety_veto'];
              markTrial({ continue_reason: 'permission_sensitive_safety_veto' });
              if (shouldShortCircuitPermissionSensitive(permissionRisk, lastEscalationReasons, i)) {
                markTrial({ break_reason: 'permission_sensitive_short_circuit_on_safety_veto' });
                break;
              }
              continue;
            }

            if (String(adjudicated.final_answer || '').trim()) {
              answer = sanitizeAnswerText(String(adjudicated.final_answer || '').trim());
            }
          }
          if (nearestExternalOnPropertyOnly && escalationMode === 'partial_answer_with_contact') {
            deferredScopedResult = {
              answer,
              citations,
              escalation: true,
              escalation_mode: escalationMode,
              used_chunks: usedChunks,
              decision_type: 'escalation',
              decision_reasons: ['partial_answer_with_contact'],
              safe_mode: true,
              ...(concreteSupport ? { concrete_support: concreteSupport } : {}),
              ...(fullDebug && permissionRisk && permissionRisk.permission_sensitive === true
                ? { debug_permission_sensitive: permissionSensitiveDebug }
                : {}),
              ...(reasoningNote ? { reasoning_note: reasoningNote } : {}),
              ...(supportAssessment ? { support_assessment: supportAssessment } : {}),
              ...(answerConditionType ? { answer_condition_type: answerConditionType } : {}),
              ...(supportStrengthType ? { support_strength_type: supportStrengthType } : {}),
            };
            if (fullDebug && evidenceDebugTrials.length > 0) {
              evidenceDebugTrials[evidenceDebugTrials.length - 1].accepted_citations = citations;
              evidenceDebugTrials[evidenceDebugTrials.length - 1].escalation = true;
              evidenceDebugTrials[evidenceDebugTrials.length - 1].escalation_mode = 'partial_answer_with_contact';
              evidenceDebugTrials[evidenceDebugTrials.length - 1].permission_sensitive = { ...permissionSensitiveDebug };
            }
            lastEscalationReasons = ['nearest_external_on_property_only'];
            markTrial({ continue_reason: 'nearest_external_on_property_only' });
            continue;
          }
          if (
            !(permissionRisk && permissionRisk.permission_sensitive === true) &&
            !usedMultiQuestionPath &&
            !shouldEscalate &&
            answerConditionType === 'conditional' &&
            shouldRunConditionalEnrichment(generationQuery, activeEvidenceChunks) &&
            !(
              isConditionContractStructurallyReady(latestConditionContract) &&
              answerCoversConditionContract(answer, latestConditionContract)
            ) &&
            !isFastTrackSimpleQuery(generationQuery)
          ) {
            const preConditionalAnswer = String(answer || '').trim();
            const conditionalSupport = await (async () => {
              const startedAt = Date.now();
              const result = await extractConditionalSupport({
                query: generationQuery,
                answer,
                evidenceChunks: activeEvidenceChunks,
                testMode,
                pureRagMeasure,
              });
              addPhaseTiming('conditional_enrichment', startedAt);
              return result;
            })();
            const improvedConditionalAnswer = await (async () => {
              const startedAt = Date.now();
              const result = await composeConditionalAnswer({
                query: generationQuery,
                baseAnswer: answer,
                evidenceChunks: activeEvidenceChunks,
                conditionBreakdown: conditionalSupport.condition_breakdown,
                testMode,
                pureRagMeasure,
              });
              addPhaseTiming('conditional_enrichment', startedAt);
              return result;
            })();
            conditionalEnrichmentApplied = true;
            if (String(improvedConditionalAnswer || '').trim()) {
              answer = sanitizeAnswerText(String(improvedConditionalAnswer || '').trim());
            }
            if (fullDebug && evidenceDebugTrials.length > 0) {
              evidenceDebugTrials[evidenceDebugTrials.length - 1].conditional_support = {
                pre_conditional_answer: preConditionalAnswer,
                condition_breakdown: Array.isArray(conditionalSupport.condition_breakdown)
                  ? conditionalSupport.condition_breakdown
                  : [],
              };
            }
          } else if (
            fullDebug &&
            evidenceDebugTrials.length > 0 &&
            isConditionContractStructurallyReady(latestConditionContract) &&
            answerCoversConditionContract(answer, latestConditionContract)
          ) {
            evidenceDebugTrials[evidenceDebugTrials.length - 1].conditional_support = {
              skipped_by_condition_contract: true,
            };
          }
          if (enableSearchFirstBypass) {
            const hasMissingCoverage =
              latestCoverageDebug &&
              Array.isArray(latestCoverageDebug.missing_parent_topics) &&
              latestCoverageDebug.missing_parent_topics.length > 0;
            if (hasMissingCoverage) {
              const _bypassRetryGuidance = buildCoverageRetryGuidance({
                missingParentTopics: latestCoverageDebug.missing_parent_topics,
                conditionContract: conditionContractForPrompt,
              });
              if (_bypassRetryGuidance.length > 0) {
                const _retryLlmJson = await (async () => {
                  const startedAt = Date.now();
                  const result = await generateAnswerFromEvidence({
                    query: generationQuery,
                    evidenceChunks: activeEvidenceChunks,
                    options: {
                      ...options,
                      debug: fullDebug,
                      __permission_sensitive: false,
                      __permission_sensitive_reason: '',
                      __coverage_retry_reason: `bypass_missing_parent_topics: ${latestCoverageDebug.missing_parent_topics.join(', ')}`,
                      __coverage_retry: {
                        retry: true,
                        missing_parent_topics: latestCoverageDebug.missing_parent_topics,
                        forbidden_parent_topics: latestCoverageDebug.forbidden_parent_topics || [],
                      },
                      __coverage_retry_guidance: _bypassRetryGuidance,
                      __intent_prompt_hints: intentPromptHints,
                      __user_goal: userGoalData,
                      __condition_contract: conditionContractForPrompt,
                      __coverage_contract: coverageContractForPrompt,
                      __claim_contract: claimContractForPrompt,
                      __resolution_contract: resolutionContractForPrompt,
                      __prohibition_contract: prohibitionContractForPrompt,
                      __equipment_mode_contract: equipmentModeContractForPrompt,
                      __item_category_resolution: itemCategoryResolutionForPrompt,
                      __required_unknown_item_basis: requiredUnknownItemBasis,
                    },
                    testMode,
                    pureRagMeasure,
                  });
                  addPhaseTiming('bypass_coverage_retry', startedAt);
                  return result;
                })();
                const _retryAnswer = sanitizeAnswerText(String(_retryLlmJson && _retryLlmJson.answer ? _retryLlmJson.answer : ''));
                if (_retryAnswer) {
                  const _retryCoverageCheck = evaluateCoverageContract({
                    answer: _retryAnswer,
                    coverageContract: coverageContractForPrompt,
                    query: coverageQuery,
                  });
                  const _retryMissing = Array.isArray(_retryCoverageCheck.missing_parent_topics)
                    ? _retryCoverageCheck.missing_parent_topics
                    : [];
                  if (_retryMissing.length < latestCoverageDebug.missing_parent_topics.length) {
                    answer = _retryAnswer;
                    llmJson = _retryLlmJson;
                    latestCoverageDebug = {
                      required_parent_topics:
                        Array.isArray(coverageContractForPrompt && coverageContractForPrompt.required_parent_topics)
                          ? coverageContractForPrompt.required_parent_topics
                          : [],
                      missing_parent_topics: _retryMissing,
                      forbidden_parent_topics: Array.isArray(_retryCoverageCheck.forbidden_parent_topics)
                        ? _retryCoverageCheck.forbidden_parent_topics
                        : [],
                      retry_triggered: true,
                    };
                    const _retryRawCitations = Array.isArray(_retryLlmJson.citations) ? _retryLlmJson.citations : [];
                    citations = [...new Set(_retryRawCitations.map((id) => String(id || '').trim()).filter((id) => allowed.has(id)))];
                  }
                }
              }
            }
            if (coverageContractForPrompt && !shouldEscalate) {
              const _gateCoverageCheck = evaluateCoverageContract({
                answer,
                coverageContract: coverageContractForPrompt,
                query: coverageQuery,
              });
              const _gateMissing = Array.isArray(_gateCoverageCheck.missing_parent_topics)
                ? _gateCoverageCheck.missing_parent_topics
                : [];
              const _gateGatedMissing = Array.isArray(_gateCoverageCheck.gated_missing_parent_topics)
                ? _gateCoverageCheck.gated_missing_parent_topics
                : [];
              if (latestCoverageDebug) {
                latestCoverageDebug.missing_parent_topics = _gateMissing;
                latestCoverageDebug.gated_missing_parent_topics = _gateGatedMissing;
                latestCoverageDebug.forbidden_parent_topics = Array.isArray(_gateCoverageCheck.forbidden_parent_topics)
                  ? _gateCoverageCheck.forbidden_parent_topics
                  : [];
              }
              if (_gateGatedMissing.length > 0) {
                shouldEscalate = true;
                escalationMode = 'coverage_incomplete';
              }
            }
            finalResult = {
              answer,
              citations,
              escalation: shouldEscalate,
              escalation_mode: escalationMode,
              used_chunks: usedChunks,
              decision_type: shouldEscalate ? 'escalation' : 'answer',
              decision_reasons: shouldEscalate ? ['partial_answer_with_contact'] : ['grounded_answer', 'search_first_bypass'],
              safe_mode: true,
              ...(fullDebug && permissionRisk && permissionRisk.permission_sensitive === true
                ? { debug_permission_sensitive: permissionSensitiveDebug }
                : {}),
              ...(reasoningNote ? { reasoning_note: reasoningNote } : {}),
              ...(supportAssessment ? { support_assessment: supportAssessment } : {}),
              ...(answerConditionType ? { answer_condition_type: answerConditionType } : {}),
              ...(supportStrengthType ? { support_strength_type: supportStrengthType } : {}),
            };
          } else {
              const decision = buildDecision({
                query: selectedQueryForRetrieval,
                answer,
                citations,
                usedChunks,
            });

            finalResult = enforceAnswerRequiresCitation({
              answer,
              citations,
              used_chunks: usedChunks,
              ...decision,
              ...(concreteSupport ? { concrete_support: concreteSupport } : {}),
              ...(fullDebug && permissionRisk && permissionRisk.permission_sensitive === true
                ? { debug_permission_sensitive: permissionSensitiveDebug }
                : {}),
              ...(reasoningNote ? { reasoning_note: reasoningNote } : {}),
              ...(supportAssessment ? { support_assessment: supportAssessment } : {}),
              ...(answerConditionType ? { answer_condition_type: answerConditionType } : {}),
              ...(supportStrengthType ? { support_strength_type: supportStrengthType } : {}),
            });
          }
          if (fullDebug && evidenceDebugTrials.length > 0 && permissionRisk && permissionRisk.permission_sensitive === true) {
            evidenceDebugTrials[evidenceDebugTrials.length - 1].permission_sensitive = { ...permissionSensitiveDebug };
          }
          if (permissionRisk && permissionRisk.permission_sensitive === true) {
            latestPermissionSensitiveDebug = { ...permissionSensitiveDebug };
          }
          if (fullDebug && latestCoverageDebug && typeof latestCoverageDebug === 'object') {
            finalResult.coverage_debug = latestCoverageDebug;
          }
          if (fullDebug) {
            const howCheck = validateHowCompliance(
              String(finalResult && finalResult.answer ? finalResult.answer : ''),
              userGoalData
            );
            finalResult.debug_how_compliance = howCheck;
          }
          markTrial({ break_reason: 'answer_selected' });
          break;
        }

        if (!finalResult) {
          if (deferredScopedResult) {
            finalResult = deferredScopedResult;
          } else {
            if (
              latestResolutionContract &&
              Array.isArray(latestResolutionContract.alternatives) &&
              latestResolutionContract.alternatives.length > 0 &&
              Array.isArray(lastEscalationReasons) &&
              lastEscalationReasons.every((reason) => String(reason || '') === 'llm_escalation')
            ) {
              const fallbackAnswer = buildResolutionFallbackAnswer(latestResolutionContract);
              const fallbackCitations = pickCitationsByAlternativeLines(
                candidateEvidenceChunks,
                latestResolutionContract.alternatives
              );
              const chunkMap = new Map(candidateEvidenceChunks.map((c) => [c.chunk_id, c]));
              const fallbackUsedChunks = pickUsedChunksByCitations(fallbackCitations, chunkMap);
              if (fallbackAnswer && fallbackCitations.length > 0) {
                finalResult = {
                  answer: appendTier3Contact(fallbackAnswer),
                  citations: fallbackCitations,
                  escalation: true,
                  escalation_mode: 'partial_answer_with_contact',
                  used_chunks: fallbackUsedChunks,
                  decision_type: 'escalation',
                  decision_reasons: ['partial_answer_with_contact', 'resolution_contract_fallback'],
                  safe_mode: true,
                };
              }
            }
            const fieldConstraintClarification =
              !permissionRisk || permissionRisk.permission_sensitive !== true
                ? buildFieldConstraintClarification(preRewriteMachineMeta, fieldConstraint, candidateEvidenceChunks)
                : null;
            if (
              !finalResult &&
              fieldConstraintClarification &&
              Array.isArray(lastEscalationReasons) &&
              lastEscalationReasons.includes('field_constraint_not_directly_supported')
            ) {
              finalResult = fieldConstraintClarification;
            }
          }
          if (!finalResult) {
            const denyWithoutContact =
              shouldDenyWithoutContact(lastEscalationReasons) ||
              (permissionRisk &&
                permissionRisk.permission_sensitive === true &&
                String(permissionRisk.conduct_risk_category || 'none') !== 'none') ||
              (permissionRisk &&
                permissionRisk.permission_sensitive === true &&
                String(permissionRisk.conduct_risk_category || 'none') !== 'none' &&
                permissionSensitiveDebugShowsExactSupportMissing(latestPermissionSensitiveDebug));
            finalResult = denyWithoutContact
              ? _partialPermissionSupportData
                ? buildPermissionPartialSupportDeny(
                    selectedQueryForRetrieval,
                    _partialPermissionSupportData,
                    lastEscalationReasons,
                    permissionRisk && permissionRisk.permission_sensitive === true
                      ? String(permissionRisk.conduct_risk_category || 'none')
                      : 'none'
                  )
                : buildPermissionDenyFixed(
                    selectedQueryForRetrieval,
                    lastEscalationReasons,
                    permissionRisk && permissionRisk.permission_sensitive === true
                      ? String(permissionRisk.conduct_risk_category || 'none')
                      : 'none'
                  )
              : buildTier3Fixed(lastEscalationReasons);
          }
        }
      }
    }
  }

  if (!finalResult) {
    finalResult = buildTier3Fixed(['tier3_fixed_fallback']);
  }

  const rerouteResult = await applySpeculativePermissionReroute({
    permissionRiskPromise,
    permissionRisk,
    finalResult,
    q,
    options,
    answerQuery,
    fullDebug,
    respond,
  });
  if (rerouteResult && rerouteResult.handled) {
    return rerouteResult.response;
  }
  if (rerouteResult && typeof rerouteResult === 'object') {
    permissionRisk = rerouteResult.permissionRisk;
    finalResult = rerouteResult.finalResult;
  }

  entityResolutionScope = usedMultiQuestionPath ? 'merged_top_level' : null;

  finalResult = applyPostProcessingAndDebug({
    finalResult,
    usedMultiQuestionPath,
    observedMultiSubResults,
    observedMultiSubQueries,
    buildMultiQuestionAudit,
    buildMultiQuestionRetryFixed,
    enableSearchFirstBypass,
    enforceClarificationRequiresEvidence,
    buildTier3Fixed,
    fixedTier3Message: FIXED_TIER3_MESSAGE,
    testMode,
    mockDebugRetrieval,
    fullDebug,
    latestPermissionSensitiveDebug,
    permissionRisk,
    buildPreprocessIr,
    q,
    retrievalDebug,
    permissionSensitiveNormalizedQuery,
    contextualQueryPlan,
    preRewriteMachineMeta,
    queryCompleteness,
    topK,
    options,
    contextualQueryCandidates,
    dualHypothesisCandidates,
    normalizedQuery,
    buildConditionContractFromEvidence: ({ query, evidenceChunks }) =>
      buildConditionContract({
        retrievalQuery: query,
        evidenceChunks,
        entityResolution,
      }),
    traceTopKIds,
    evidenceDebugTrials,
    latestPromptInputContract,
    phaseTimingMs,
    queryStartedAt,
    multiQuestionDebug,
    permissionRiskPromise,
    p3PreDecisionFired,
    p3PreDecisionType,
    p3PreDecisionReason,
    intentLayerDebug,
    resolvedIndexPath,
    embedderMeta,
    serverRuntime,
    answererPath: __filename,
    includeTiming,
    evidenceTrialCount,
    conditionalEnrichmentApplied,
    entityResolution,
    entityResolutionScope,
    queryAnalysisShadow,
  });

  // HOW適合チェック（全経路合流点）: applyPostProcessingAndDebug 後の最終 answer に対して実行。
  // 既存の trial loop 内チェック（break パス）を上書きし、deferred scope パスも含む全 answer をカバーする。
  if (fullDebug && finalResult && finalResult.answer) {
    finalResult.debug_how_compliance = validateHowCompliance(
      String(finalResult.answer),
      (typeof userGoalData !== 'undefined' ? userGoalData : null)
    );
  }

  // decision-answer 整合チェック（全経路合流点）: decision_type と answer 文面の不整合を DEBUG で検出する。
  if (fullDebug && finalResult) {
    finalResult.debug_decision_consistency = validateDecisionAnswerConsistency(finalResult);
  }

  if (finalResult && typeof finalResult.answer === 'string' && String(finalResult.answer).trim()) {
    const guardLaneStartedAt = Date.now();
    const guardLane = await applyGuardLane({
      query: q,
      answer: finalResult.answer,
      evidenceChunks: Array.isArray(finalResult.used_chunks) ? finalResult.used_chunks : [],
    });
    addPhaseTiming('guard_lane', guardLaneStartedAt);
    if (String(guardLane && guardLane.answer ? guardLane.answer : '').trim()) {
      finalResult.answer = String(guardLane.answer || '').trim();
    }
    if (fullDebug) {
      finalResult.debug_guard_lane = guardLane;
    }
  }

  return respond(finalResult);
}

module.exports = {
  answerQuery,
};
  const extractRequestedOption = (query) => {
    const text = String(query || '').trim();
    if (!text) return '';
    const m =
      text.match(/(.{1,40}?)(?:は|を|が|って|について).{0,20}(?:ありますか|可能ですか|できますか|いいですか|何時|どれくらい|何台|何合|いくら)/) ||
      text.match(/(.{1,40}?)(?:は|を|が)\s*$/);
    if (!m || !m[1]) return text;
    return String(m[1]).replace(/[？?。!！\s]/g, '').trim();
  };
