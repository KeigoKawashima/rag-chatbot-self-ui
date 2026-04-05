function extractQueryTargetLabel(query) {
  const q = String(query || '').trim();
  if (!q) return '';
  const m =
    q.match(/(.{1,40}?)(?:は|を|が|って|について).{0,20}(?:ありますか|可能ですか|できますか|いいですか|何時|どれくらい|何台|何合|いくら)/) ||
    q.match(/(.{1,40}?)(?:は|を|が)\s*$/);
  if (!m || !m[1]) return '';
  return String(m[1]).replace(/[？?。!！\s]/g, '').trim();
}

function inferQuestionFrame(query) {
  const q = String(query || '');
  if (/(してもいい|していい|してよい|大丈夫ですか|禁止|不可|ご遠慮|持ち込|持込み|持ちこみ|持参)/.test(q)) {
    return 'permission_check';
  }
  if (/(できますか|可能ですか|ありますか|いいですか)/.test(q)) return 'availability_check';
  if (/(何時|どれくらい|何台|何合|いくら|料金|値段|上限|距離)/.test(q)) return 'value_or_condition_check';
  if (/(どうすれば|手続き|方法|連絡|変更|キャンセル)/.test(q)) return 'procedure_check';
  return 'general_check';
}

function inferTargetDimension(query) {
  const q = String(query || '').trim();
  if (!q) return 'unknown';
  if (/(キャンセル料|返金|取消料|取消|キャンセル規定)/.test(q)) return 'cancellation_policy';
  if (/(宿泊日|日程|日付)/.test(q)) return 'date_change';
  if (/(人数|増員|減員|名)/.test(q)) return 'headcount_change';
  if (/(払|支払|決済|現金|クレジット|カード|振込)/.test(q)) return 'payment_method';
  if (/(連絡|問い合わせ|相談|窓口)/.test(q)) return 'contact_path';
  return 'unknown';
}

function buildClaimContract({
  generationQuery,
  entityResolution,
  questionFrame,
  mainTargetOverride,
  mainTargetSourceOverride,
}) {
  const q = String(generationQuery || '').trim();
  if (!q) return null;
  const entity =
    entityResolution && typeof entityResolution === 'object' ? entityResolution : null;
  const entityLabel = String(entity && entity.entity_target_label ? entity.entity_target_label : '').trim();
  const entityLocked = Boolean(entity && entity.locked === true);
  const regexMainTarget = extractQueryTargetLabel(q) || '';
  const inferredMainTarget = entityLocked && entityLabel ? entityLabel : regexMainTarget;
  const inferredMainTargetSource =
    entityLocked && entityLabel
      ? 'entity_resolution_locked'
      : regexMainTarget
      ? 'generation_query_regex'
      : 'fallback_empty';
  const overrideTarget = String(mainTargetOverride || '').trim();
  const mainTarget = overrideTarget || inferredMainTarget;
  const mainTargetSource =
    String(mainTargetSourceOverride || '').trim() ||
    (overrideTarget ? 'llm_main_target' : inferredMainTargetSource);
  const frame = String(questionFrame || inferQuestionFrame(q)).trim() || 'general_check';
  const isAvailabilityLike = ['availability_or_permission_check', 'availability_check', 'permission_check'].includes(frame);
  const isProcedureLike = frame === 'procedure_check';
  const intentGoalType = isAvailabilityLike
    ? 'action_permission'
    : isProcedureLike
    ? 'info_explanation'
    : 'general_information';
  const requestedRole = isAvailabilityLike ? 'goal_means' : 'goal_core';
  const alternativeNeededWhen = isAvailabilityLike ? 'if_negative' : 'never';
  const targetDimension = inferTargetDimension(q);
  return {
    required: true,
    question_frame: frame,
    main_target: mainTarget,
    main_target_source: mainTargetSource,
    intent_goal_type: intentGoalType,
    requested_role: requestedRole,
    alternative_needed_when: alternativeNeededWhen,
    target_dimension: targetDimension,
    allowed_relations: ['direct_answer', 'required_condition', 'requested_alternative'],
    blocked_relations: ['adjacent_feature'],
    enforce_relation_filtering: true,
  };
}

function buildResolutionContract({
  generationQuery,
  evidenceChunks,
  entityResolution: _entityResolution,
  isYesNoStyleQuery,
  llmAlternatives,
  questionFrame,
  targetDimension,
  claimContract,
}) {
  const q = String(generationQuery || '').trim();
  if (!q || !isYesNoStyleQuery(q)) return null;
  const claim = claimContract && typeof claimContract === 'object' ? claimContract : null;
  if (claim && String(claim.alternative_needed_when || '').trim() === 'never') return null;
  const frame = String(questionFrame || inferQuestionFrame(q)).trim() || 'general_check';
  if (frame !== 'procedure_check' && !/(払|支払|決済|方法|手続き|変更|連絡|予約|キャンセル)/.test(q)) return null;

  const requestedOption = extractQueryTargetLabel(q) || q;
  const dimension = String(targetDimension || inferTargetDimension(q)).trim() || 'unknown';
  const dimensionFilter =
    dimension === 'date_change'
      ? /(宿泊日|日程|日付|変更)/
    : dimension === 'headcount_change'
      ? /(人数|増員|減員|名|変更)/
    : dimension === 'payment_method'
      ? /(払|支払|決済|現金|クレジット|カード|振込)/
    : dimension === 'cancellation_policy'
      ? /(キャンセル料|返金|取消|キャンセル規定|発生|当日|前日|日数|何日前)/
      : null;
  const dimensionBlockFilter =
    dimension === 'date_change'
      ? /(人数|増員|減員|名|キャンセル規定|返金|キャンセル料)/
      : dimension === 'headcount_change'
      ? /(宿泊日|日程|日付|キャンセル規定|返金|キャンセル料)/
      : null;
  const domainFilter =
    /(払|支払|決済|現金|クレジット|カード|振込)/.test(q)
      ? /(払|支払|決済|現金|クレジット|カード|振込)/
      : /(方法|手続き|変更|連絡|予約|キャンセル)/.test(q)
      ? /(方法|手続き|変更|連絡|予約|キャンセル|対応)/
      : null;
  const lines = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .flatMap((chunk) => String(chunk && chunk.text ? chunk.text : '').split('\n'))
    .map((line) => line.trim())
    .filter(Boolean);

  const llmCandidates = Array.isArray(llmAlternatives)
    ? llmAlternatives
        .map((line) => String(line || '').trim())
        .filter(Boolean)
        .slice(0, 6)
    : [];
  if (llmCandidates.length > 0) {
    const supported = llmCandidates.filter((candidate) => {
      const normalizedCandidate = candidate.replace(/[。．]/g, '').trim();
      if (!normalizedCandidate) return false;
      if (dimensionFilter && !dimensionFilter.test(normalizedCandidate)) return false;
      if (dimensionBlockFilter && dimensionBlockFilter.test(normalizedCandidate)) return false;
      return lines.some((line) => {
        const normalizedLine = line.replace(/[。．]/g, '').trim();
        if (dimensionFilter && !dimensionFilter.test(normalizedLine)) return false;
        if (dimensionBlockFilter && dimensionBlockFilter.test(normalizedLine)) return false;
        return normalizedLine === normalizedCandidate || normalizedLine.includes(normalizedCandidate);
      });
    });
    const uniqSupported = [...new Set(supported)].slice(0, 3);
    if (uniqSupported.length > 0) {
      return {
        required_on_negative: true,
        requested_option: requestedOption,
        alternatives: uniqSupported,
      };
    }
  }

  const alternatives = [];
  for (const line of lines) {
    if (/(不可|できません|禁止|ご遠慮|対応不可)/.test(line)) continue;
    if (!/(対応可|可能|利用可|原則|必須|要.*連絡|連絡.*必須|可)/.test(line)) continue;
    if (domainFilter && !domainFilter.test(line)) continue;
    if (dimensionFilter && !dimensionFilter.test(line)) continue;
    if (dimensionBlockFilter && dimensionBlockFilter.test(line)) continue;
    alternatives.push(line);
  }
  const uniq = [...new Set(alternatives)].slice(0, 3);
  if (uniq.length === 0) return null;
  return {
    required_on_negative: true,
    requested_option: requestedOption,
    alternatives: uniq,
  };
}

function buildProhibitionContract({ generationQuery, evidenceChunks }) {
  const q = String(generationQuery || '').trim();
  if (!q) return null;
  const looksPermissionCheck = /(してもいい|していい|してよい|いいですか|可能ですか|できますか|大丈夫ですか)/.test(q);
  if (!looksPermissionCheck) return null;

  const requestedOption = extractQueryTargetLabel(q) || q;
  const normalizedRequested = String(requestedOption || '')
    .replace(/[？?。!！\s]/g, '')
    .trim();
  const evidenceRefs = [];
  (Array.isArray(evidenceChunks) ? evidenceChunks : []).forEach((chunk) => {
    const chunkId = String(chunk && chunk.chunk_id ? chunk.chunk_id : '').trim();
    const lines = String(chunk && chunk.text ? chunk.text : '')
      .split('\n')
      .map((line) => line.trim());
    lines.forEach((line, idx) => {
      if (!line) return;
      if (!/(禁止|不可|できません|ご遠慮)/.test(line)) return;
      const normalizedLine = line.replace(/[？?。!！\s]/g, '');
      if (!normalizedRequested || !normalizedLine.includes(normalizedRequested)) return;
      evidenceRefs.push({
        chunk_id: chunkId,
        line_index: idx + 1,
        line_text: line,
      });
    });
  });
  if (evidenceRefs.length === 0) return null;
  const evidenceChunkIds = [...new Set(evidenceRefs.map((ref) => String(ref.chunk_id || '').trim()).filter(Boolean))];
  const matchedLine = String(evidenceRefs[0].line_text || '').trim();

  return {
    required: true,
    query_intent: 'permission_check',
    prohibited_action_detected: true,
    evidence_present: true,
    evidence_refs: evidenceRefs,
    evidence_chunk_ids: [...new Set(evidenceChunkIds)],
    routing_policy: 'prohibition_evidence_first',
    fallback_if_no_evidence: 'normal_decision',
    requested_option: requestedOption,
    matched_evidence_line: matchedLine,
  };
}

function buildConditionContract({
  retrievalQuery,
  evidenceChunks,
  entityResolution: _entityResolution,
}) {
  const q = String(retrievalQuery || '').trim();
  const lines = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .flatMap((chunk) => String(chunk && chunk.text ? chunk.text : '').split('\n'))
    .map((line) => line.trim())
    .filter(Boolean);

  const hasRainRoofQuery = /(雨|雨天|屋根)/.test(q);
  const hasBbqQuery = /(BBQ|バーベキュー)/i.test(q);
  const hasWalkQuery = /(徒歩|歩いて|歩ける)/.test(q);
  const hasConvenienceStoreQuery = /(コンビニ|スーパー)/.test(q);
  const hasLargeCarQuery = /(大型車|駐車場|何台)/.test(q);

  if (hasRainRoofQuery && hasBbqQuery) {
    const firstRoofNone = lines.find((line) => /1階.*屋根なし/.test(line));
    const firstRainNg = lines.find((line) => /1階.*雨天.*BBQ.*不可|雨天時の1階.*BBQ.*不可/.test(line));
    const secondRoofYes = lines.find((line) => /2階.*屋根あり/.test(line));
    const secondRainOk = lines.find((line) => /2階.*雨天.*BBQ.*可能|雨天時も2階.*BBQ可能|雨の日でも2階.*BBQ可能/.test(line));
    const branches = [];
    if (firstRoofNone || firstRainNg) {
      branches.push({
        target: '1Fウッドデッキ',
        basis: firstRoofNone ? 'なし' : '屋根条件で制限あり',
        accomplish: '不可',
      });
    }
    if (secondRoofYes || secondRainOk) {
      branches.push({
        target: '2Fバルコニー',
        basis: secondRoofYes ? 'あり' : '屋根条件で利用可',
        accomplish: '可',
      });
    }
    if (branches.length > 0) {
      return {
        type: 'conditional_feasibility',
        required: true,
        basis: [
          {
            key: 'roof_presence',
            why_it_matters: '雨天時に雨を避けられるかがBBQ可否を左右するため',
            bridge_signals: ['雨', '雨天', '天候', '屋根', '濡れる'],
          },
        ],
        branches: branches.map((branch) => ({
          target: branch.target,
          basis: branch.basis,
          basis_state: {
            roof_presence: branch.basis === 'あり' ? 'present' : branch.basis === 'なし' ? 'none' : 'mixed',
          },
          accomplish: branch.accomplish,
        })),
        must_cover_all_branches: true,
      };
    }
  }

  if (hasWalkQuery && hasConvenienceStoreQuery) {
    const hasWalkFar = lines.some((line) => /徒歩30分以上|徒歩で行ける距離ではない|歩いて行かない前提|徒歩移動.*非推奨/.test(line));
    const hasCarRecommend = lines.some((line) => /車での移動推奨|車.*推奨/.test(line));
    const branches = [];
    if (hasWalkFar) {
      branches.push({
        target: '徒歩',
        basis: '30分以上・非推奨',
        accomplish: '不可',
      });
    }
    if (hasCarRecommend) {
      branches.push({
        target: '車',
        basis: '推奨',
        accomplish: '可',
      });
    }
    if (branches.length > 0) {
      return {
        required: true,
        basis: ['移動手段'],
        branches,
        must_cover_all_branches: true,
      };
    }
  }

  if (hasLargeCarQuery) {
    const hasFive = lines.find((line) => /駐車場5台|5台/.test(line));
    const branches = [];
    if (hasFive) {
      branches.push({
        target: '駐車台数',
        basis: '上限',
        accomplish: '5台',
      });
    }
    if (/(大型車)/.test(q)) {
      branches.push({
        target: '大型車',
        basis: '車種依存',
        accomplish: '要確認',
      });
    }
    if (branches.length > 0) {
      return {
        required: true,
        basis: ['車種'],
        branches,
        must_cover_all_branches: true,
      };
    }
  }

  return null;
}

function buildEquipmentModeContract({ generationQuery, evidenceChunks, itemCategoryResolution }) {
  const q = String(generationQuery || '').trim();
  const itemCategory =
    itemCategoryResolution && typeof itemCategoryResolution === 'object'
      ? String(itemCategoryResolution.category || 'unknown').trim()
      : 'unknown';
  const itemLabel =
    itemCategoryResolution && typeof itemCategoryResolution === 'object'
      ? String(itemCategoryResolution.entity_label || '').trim()
      : '';
  const lines = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
    .flatMap((chunk) => String(chunk && chunk.text ? chunk.text : '').split('\n'))
    .map((line) => line.trim())
    .filter(Boolean);
  const wholeText = lines.join('\n');
  const isBbqRelatedQuery = /(BBQ|バーベキュー|炭|薪|ガスボンベ|炭火グリル|食材)/i.test(q);
  const isBbqRelatedEvidence = /(BBQ|バーベキュー|炭|薪|ガス式|炭火グリル|食材)/i.test(wholeText);
  if (!isBbqRelatedQuery && !isBbqRelatedEvidence) return null;

  const mode_type = /BBQ方式\s*[:：]\s*ガス式|ガス式/.test(wholeText)
    ? 'gas'
    : /BBQグリル備付|追加レンタル不要/.test(wholeText)
    ? 'gas'
    : /BBQ方式\s*[:：]\s*炭|炭火/.test(wholeText)
    ? 'charcoal'
    : /BBQ方式\s*[:：]\s*電気|電気式/.test(wholeText)
    ? 'electric'
    : 'unknown';

  const fuelNeedExplicitNoNeed = /炭は不要|薪は不要|ガスボンベは不要|燃料.*持参する必要はありません|燃料.*不要/.test(wholeText);
  const isFuelLikeCategory = itemCategory === 'fuel' || itemCategory === 'heat_source';
  const fuel_need = fuelNeedExplicitNoNeed || (mode_type === 'gas' && isFuelLikeCategory) ? 'no_need' : 'unknown';

  const userFuelProhibited = /炭火グリル.*(持込|持込み|持ちこみ).*(禁止|不可)|燃料.*(持込|持込み|持ちこみ).*(禁止|不可)/.test(
    wholeText
  );
  const user_fuel_allowed = userFuelProhibited || (mode_type === 'gas' && isFuelLikeCategory) ? 'prohibited' : 'unknown';

  const bring_policy = {
    food: /(食材).*(持込|持込み|持ちこみ).*(可|可能|制)|食材持込制/.test(wholeText) ? 'allowed' : 'unknown',
    fuel: userFuelProhibited || fuel_need === 'no_need' ? 'prohibited' : 'unknown',
    tools: /BBQ設備.*宿泊料金に含まれて|BBQ設備.*含まれて/.test(wholeText) ? 'facility_provided' : 'unknown',
  };

  return {
    item_category: {
      category: itemCategory || 'unknown',
      entity_label: itemLabel,
    },
    equipment_mode: {
      mode_type,
      fuel_need,
      user_fuel_allowed,
    },
    bring_policy,
  };
}

module.exports = {
  buildClaimContract,
  buildResolutionContract,
  buildProhibitionContract,
  buildConditionContract,
  buildEquipmentModeContract,
};
