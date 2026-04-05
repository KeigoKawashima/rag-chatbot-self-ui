function createSemanticConsistencyLayerHelpers({
  normalizeAvailabilityTerm,
  isLikelyFocusNounTerm,
}) {
  function normalizeText(value) {
    return String(value || '').replace(/\s+/g, '').trim();
  }

  function unique(values) {
    return [...new Set((Array.isArray(values) ? values : []).filter(Boolean))];
  }

  function buildCoverageContract({
    conditionContractForPrompt,
    resolutionContractForPrompt,
    claimContractForPrompt,
    coverageQuery,
  }) {
    const requiredParentTopics = [];
    const topicRequirements = {};

    const resolution = resolutionContractForPrompt && typeof resolutionContractForPrompt === 'object'
      ? resolutionContractForPrompt
      : null;
    const claim = claimContractForPrompt && typeof claimContractForPrompt === 'object'
      ? claimContractForPrompt
      : null;
    const frame = String(claim && claim.question_frame ? claim.question_frame : '').trim();
    const alternativeNeededWhen = String(claim && claim.alternative_needed_when ? claim.alternative_needed_when : '').trim();
    const shouldRequireNegativeAlternative =
      resolution &&
      resolution.required_on_negative === true &&
      (
        alternativeNeededWhen === 'if_negative' ||
        ['availability_or_permission_check', 'availability_check', 'permission_check'].includes(frame)
      );

    if (shouldRequireNegativeAlternative) {
      requiredParentTopics.push('negative_answer');
      const alternatives = Array.isArray(resolution.alternatives)
        ? resolution.alternatives.map((v) => String(v || '').trim()).filter(Boolean)
        : [];
      if (alternatives.length > 0) {
        requiredParentTopics.push('alternative_resolution');
      }
      const keywordSet = new Set();
      for (const alt of alternatives) {
        const normalized = String(alt || '').trim();
        if (!normalized) continue;
        if (normalized.length <= 30) keywordSet.add(normalized.replace(/[。．]/g, ''));
        const known = normalized.match(/(クレジットカード|銀行振込|事前連絡|メール|公式LINE)/g) || [];
        for (const token of known) keywordSet.add(String(token));
      }
      if (alternatives.length > 0) {
        topicRequirements.alternative_resolution = {
          any_of: [...keywordSet],
          all_required: alternatives.map((v) => String(v || '').replace(/[。．]/g, '').trim()).filter(Boolean),
        };
      }
    }

    const condition = conditionContractForPrompt && typeof conditionContractForPrompt === 'object'
      ? conditionContractForPrompt
      : null;
    if (condition && condition.required === true && Array.isArray(condition.branches) && condition.branches.length > 0) {
      const queryText = String(coverageQuery || '').trim();
      const strictConditionCoverage =
        /(歩いて行ける距離|距離|何分|何時間|30分|雨の日|雨天|屋根|大型車)/.test(queryText);
      if (strictConditionCoverage) {
        requiredParentTopics.push('condition_branch_coverage');
        topicRequirements.condition_branch_coverage = {
          branch_targets: condition.branches
            .map((branch) => String(branch && branch.target ? branch.target : '').trim())
            .filter(Boolean),
        };
      }

      const branches = condition.branches;
      const hasWalkNegative = branches.some((branch) => {
        const target = String(branch && branch.target ? branch.target : '');
        const basis = String(branch && branch.basis ? branch.basis : '');
        const accomplish = String(branch && branch.accomplish ? branch.accomplish : '');
        return /徒歩/.test(target) && (/(不可)/.test(accomplish) || /(非推奨|難しい|現実的ではない)/.test(basis));
      });
      const hasDistanceEstimate = branches.some((branch) => {
        const target = String(branch && branch.target ? branch.target : '');
        const basis = String(branch && branch.basis ? branch.basis : '');
        return /徒歩/.test(target) && /([0-9]+分|分以上|30分以上)/.test(basis);
      });
      const hasCarRecommendation = branches.some((branch) => {
        const target = String(branch && branch.target ? branch.target : '');
        const basis = String(branch && branch.basis ? branch.basis : '');
        return /車/.test(target) && /(推奨)/.test(basis);
      });
      if (hasWalkNegative) requiredParentTopics.push('walkability_negative');
      if (hasDistanceEstimate) requiredParentTopics.push('distance_estimate');
      if (hasCarRecommendation) requiredParentTopics.push('car_recommendation');
    }

    // Procedure/date-change questions need stable coverage of:
    // 1) change possibility, 2) deadline, 3) contact path.
    if (
      claim &&
      String(claim.question_frame || '').trim() === 'procedure_check' &&
      String(claim.target_dimension || '').trim() === 'date_change'
    ) {
      requiredParentTopics.push('date_change_possibility');
      requiredParentTopics.push('date_change_deadline');
      requiredParentTopics.push('contact_path');
      requiredParentTopics.push('date_change_scope_purity');
      topicRequirements.date_change_possibility = {
        any_of: ['宿泊日の変更', '変更', '可能', 'できます', '変更可'],
      };
      topicRequirements.date_change_deadline = {
        any_of: ['前日まで', '前日まで変更可'],
      };
      topicRequirements.contact_path = {
        any_of: ['メール', '公式LINE', '連絡', '相談'],
      };
    }

    const normalizedTopics = unique(requiredParentTopics);
    if (normalizedTopics.length === 0) return null;
    return {
      required_parent_topics: normalizedTopics,
      topic_requirements: topicRequirements,
    };
  }

  function mentionsConditionBranchCoverage(answer, coverageContract) {
    const text = normalizeText(answer);
    const req =
      coverageContract &&
      coverageContract.topic_requirements &&
      coverageContract.topic_requirements.condition_branch_coverage &&
      Array.isArray(coverageContract.topic_requirements.condition_branch_coverage.branch_targets)
        ? coverageContract.topic_requirements.condition_branch_coverage.branch_targets
        : [];
    if (!text || req.length === 0) return true;
    return req.every((target) => {
      const normalizedTarget = normalizeText(target).replace(/\b([0-9])f\b/gi, '$1階');
      return Boolean(normalizedTarget) && text.includes(normalizedTarget);
    });
  }

  function evaluateCoverageContract({ answer, coverageContract, query }) {
    const contract = coverageContract && typeof coverageContract === 'object' ? coverageContract : null;
    const topics = Array.isArray(contract && contract.required_parent_topics) ? contract.required_parent_topics : [];
    if (topics.length === 0) {
      return { missing_parent_topics: [], forbidden_parent_topics: [] };
    }
    const text = String(answer || '').trim();
    const compact = normalizeText(text);
    const topicReq = (contract && contract.topic_requirements && typeof contract.topic_requirements === 'object')
      ? contract.topic_requirements
      : {};
    const missing = [];
    for (const topic of topics) {
      if (topic === 'negative_answer') {
        if (!/(できません|不可|ありません|ない|非推奨|難しい)/.test(text)) missing.push(topic);
        continue;
      }
      if (topic === 'alternative_resolution') {
        const anyOf = Array.isArray(topicReq.alternative_resolution && topicReq.alternative_resolution.any_of)
          ? topicReq.alternative_resolution.any_of
          : [];
        const allRequired = Array.isArray(topicReq.alternative_resolution && topicReq.alternative_resolution.all_required)
          ? topicReq.alternative_resolution.all_required
          : [];
        if (allRequired.length > 0) {
          const allCovered = allRequired.every((token) => compact.includes(normalizeText(token)));
          if (!allCovered) missing.push(topic);
          continue;
        }
        const hasAny = anyOf.length > 0
          ? anyOf.some((token) => compact.includes(normalizeText(token)))
          : /(クレジット|銀行振込|代替手段)/.test(text);
        if (!hasAny) missing.push(topic);
        continue;
      }
      if (topic === 'walkability_negative') {
        if (!/(徒歩|歩いて|歩き)/.test(text) || !/(非推奨|現実的ではありません|難しい|ありません|行けません)/.test(text)) {
          missing.push(topic);
        }
        continue;
      }
      if (topic === 'distance_estimate') {
        if (!/([0-9]+分|分以上|30分以上)/.test(text)) missing.push(topic);
        continue;
      }
      if (topic === 'car_recommendation') {
        if (!/(車|お車|車での移動).*(推奨|おすすめ)/.test(text) && !/(推奨|おすすめ).*(車|お車|車での移動)/.test(text)) {
          missing.push(topic);
        }
        continue;
      }
      if (topic === 'condition_branch_coverage') {
        if (!mentionsConditionBranchCoverage(text, contract)) missing.push(topic);
        continue;
      }
      if (topic === 'date_change_possibility') {
        const anyOf = Array.isArray(topicReq.date_change_possibility && topicReq.date_change_possibility.any_of)
          ? topicReq.date_change_possibility.any_of
          : ['変更', '可能', '変更可'];
        const ok = anyOf.some((token) => compact.includes(normalizeText(token)));
        if (!ok) missing.push(topic);
        continue;
      }
      if (topic === 'date_change_deadline') {
        const anyOf = Array.isArray(topicReq.date_change_deadline && topicReq.date_change_deadline.any_of)
          ? topicReq.date_change_deadline.any_of
          : ['前日まで', '前日まで変更可'];
        const ok =
          anyOf.some((token) => compact.includes(normalizeText(token))) ||
          /(前日まで.*変更|変更.*前日まで)/.test(text);
        if (!ok) missing.push(topic);
        continue;
      }
      if (topic === 'contact_path') {
        const anyOf = Array.isArray(topicReq.contact_path && topicReq.contact_path.any_of)
          ? topicReq.contact_path.any_of
          : ['メール', '公式LINE', '連絡', '相談'];
        const ok = anyOf.some((token) => compact.includes(normalizeText(token))) || /(メール|LINE|連絡|相談)/.test(text);
        if (!ok) missing.push(topic);
        continue;
      }
      if (topic === 'date_change_scope_purity') {
        const q = String(query || '').trim();
        const queryHasCancellation = /(キャンセル|返金|取消)/.test(q);
        if (!queryHasCancellation && /(キャンセル規定|返金|取消)/.test(text)) {
          missing.push(topic);
        }
      }
    }
    return {
      missing_parent_topics: unique(missing),
      forbidden_parent_topics: [],
    };
  }

  function buildCoverageFallbackAnswer({ coverageContract, resolutionContract, claimContract }) {
    const topics = Array.isArray(coverageContract && coverageContract.required_parent_topics)
      ? coverageContract.required_parent_topics
      : [];
    const topicReq =
      coverageContract && coverageContract.topic_requirements && typeof coverageContract.topic_requirements === 'object'
        ? coverageContract.topic_requirements
        : {};
    const branchTargets = Array.isArray(topicReq.condition_branch_coverage && topicReq.condition_branch_coverage.branch_targets)
      ? topicReq.condition_branch_coverage.branch_targets
          .map((v) => String(v || '').trim().replace(/\b([0-9])f\b/gi, '$1階'))
          .filter(Boolean)
      : [];
    const parts = [];
    if (topics.includes('negative_answer')) {
      const mainTarget = String(claimContract && claimContract.main_target ? claimContract.main_target : '').trim();
      const negativeLead = mainTarget ? `${mainTarget}はできません。` : 'ご希望の内容はできません。';
      parts.push(negativeLead);
    }

    if (topics.includes('alternative_resolution')) {
      const alternatives = Array.isArray(resolutionContract && resolutionContract.alternatives)
        ? resolutionContract.alternatives.map((v) => String(v || '').trim()).filter(Boolean)
        : [];
      if (alternatives.length > 0) {
        parts.push(alternatives.slice(0, 2).join(' '));
      } else {
        parts.push('代替手段については予約時の案内をご確認ください。');
      }
    }

    if (topics.includes('condition_branch_coverage') && branchTargets.length > 0) {
      parts.push(`対象ごとの条件は次のとおりです。${branchTargets.join('、')}。`);
    }
    if (topics.includes('walkability_negative')) {
      parts.push('徒歩での移動は現実的ではありません。');
    }
    if (topics.includes('distance_estimate')) {
      parts.push('所要時間は30分以上を見込みます。');
    }
    if (topics.includes('car_recommendation')) {
      parts.push('車での移動をおすすめします。');
    }
    if (topics.includes('date_change_possibility')) {
      parts.push('宿泊日の変更は可能です。');
    }
    if (topics.includes('date_change_deadline')) {
      parts.push('前日まで変更可能です。');
    }
    if (topics.includes('contact_path')) {
      parts.push('メールまたは公式LINEでご相談ください。');
    }

    const uniqueParts = [...new Set(parts.map((v) => String(v || '').trim()).filter(Boolean))];
    return uniqueParts.join(' ').trim();
  }

  function buildPromptInputContract({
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
    itemCategoryResolution,
    activeEvidenceChunks,
  }) {
    return {
      permission_sensitive: Boolean(permissionRisk && permissionRisk.permission_sensitive === true),
      coverage_query: coverageQuery,
      generation_query: generationQuery,
      required_comparison_terms: requiredComparisonTerms,
      required_availability_terms: requiredAvailabilityTerms,
      required_focus_terms: requiredFocusTerms,
      required_unknown_item_basis: requiredUnknownItemBasis,
      intent_prompt_hints: intentPromptHints,
      condition_contract_json: conditionContractForPrompt,
      claim_contract_json: claimContractForPrompt,
      resolution_contract_json: resolutionContractForPrompt,
      coverage_contract_json: coverageContractForPrompt,
      prohibition_contract_json: prohibitionContractForPrompt,
      equipment_mode_contract_json: equipmentModeContractForPrompt,
      item_category_resolution_json: itemCategoryResolution,
      candidate_chunk_ids: activeEvidenceChunks.map((c) => String(c && c.chunk_id ? c.chunk_id : '')).filter(Boolean),
    };
  }

  function buildFocusTermsForGuards({
    latestConditionContract,
    requiredFocusTerms,
    requiredAvailabilityTerms,
    generationQuery,
    extractLooseFocusTermsFromQuery,
  }) {
    const looseFocusTerms =
      latestConditionContract &&
      latestConditionContract.required === true &&
      latestConditionContract.must_cover_all_branches === true &&
      Array.isArray(latestConditionContract.branches) &&
      latestConditionContract.branches.length >= 2
        ? []
        : extractLooseFocusTermsFromQuery(generationQuery);
    return [
      ...new Set(
        [
          ...(Array.isArray(requiredFocusTerms) ? requiredFocusTerms : []),
          ...(Array.isArray(requiredAvailabilityTerms) ? requiredAvailabilityTerms : []),
          ...looseFocusTerms,
        ]
          .map((v) => normalizeAvailabilityTerm(v))
          .filter((v) => isLikelyFocusNounTerm(v))
      ),
    ];
  }

  return {
    buildPromptInputContract,
    buildFocusTermsForGuards,
    buildCoverageContract,
    evaluateCoverageContract,
    buildCoverageFallbackAnswer,
  };
}

module.exports = {
  createSemanticConsistencyLayerHelpers,
};
