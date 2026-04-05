function createClarificationPolicyHelpers({ buildTier3Fixed }) {
  function classifyClarificationType(query) {
    const q = String(query || '');
    if (/最寄り|徒歩|行き方|周辺|近く|アクセス/.test(q)) return 'clarification_location_ambiguous';
    if (/追加料金|人数|何名|いつ|日付|泊|滞在|チェックイン前|レイト|アーリー|延長|清掃/.test(q))
      return 'clarification_missing_parameters';
    if (/アメニティ|設備|備品|ルール|利用可能|使える/.test(q)) return 'clarification_scope_ambiguous';
    if (/暖房|騒音|音|タバコ|喫煙|年齢|身分証/.test(q)) return 'clarification_policy_required';
    return 'clarification_scope_ambiguous';
  }

  function buildClarificationAnswer(type) {
    const templates = {
      clarification_missing_parameters: '確認したいです。いつ・何名・どの条件のことですか？',
      clarification_location_ambiguous: '確認したいです。出発地点は施設のどこ（玄関／駐車場／別棟）ですか？',
      clarification_scope_ambiguous: '確認したいです。どの設備についてですか？（例：サウナ / BBQ / 駐車場 / アメニティ）？',
      clarification_policy_required:
        '確認したいです。条件や前提（対象・時間・場所）を合わせたいです。どのケースのご質問ですか？',
    };
    return templates[type] || templates.clarification_scope_ambiguous;
  }

  function withSingleClarificationType(_reasons, query) {
    return [classifyClarificationType(query)];
  }

  function buildClarificationAssumption(type) {
    const assumptions = {
      clarification_missing_parameters: '条件によってご案内が変わるため、前提をそろえて確認します。',
      clarification_location_ambiguous: '出発地点によってご案内が変わるため、前提をそろえて確認します。',
      clarification_scope_ambiguous: '対象によってご案内が分かれるため、先に範囲を合わせます。',
      clarification_policy_required: '条件次第で可否が変わるため、前提を合わせてからご案内します。',
    };
    return assumptions[type] || assumptions.clarification_scope_ambiguous;
  }

  function buildMinimalFactFromChunk(chunk) {
    if (!chunk || !chunk.chunk_id) return '';
    const text = String(chunk.text || '');
    const first = text
      .split(/[。]/)
      .map((s) => s.trim())
      .filter(Boolean)[0];
    if (!first) return '';
    return first;
  }

  function buildUxClarificationAnswer(type, chunk) {
    const lines = [];
    const fact = buildMinimalFactFromChunk(chunk);
    if (fact) lines.push(fact);
    lines.push(buildClarificationAssumption(type));
    lines.push(buildClarificationAnswer(type));
    return lines.join('\n');
  }

  function normalizeConversationMeta(meta) {
    const streakRaw =
      meta && typeof meta === 'object' && Number.isFinite(Number(meta.clarification_streak))
        ? Number(meta.clarification_streak)
        : 0;
    const streak = Math.max(0, Math.min(3, Math.floor(streakRaw)));
    const history = Array.isArray(meta && meta.history) ? meta.history.slice(-5) : [];
    const sessionId =
      meta && typeof meta === 'object' && typeof meta.session_id === 'string'
        ? meta.session_id
        : '';
    return { clarification_streak: streak, history, session_id: sessionId };
  }

  function applyConversationMeta(result, { query, incomingStreak, isSubcall }) {
    let out = { ...(result || {}) };
    const q = String(query || '');
    const clarificationType = classifyClarificationType(q);
    const hasCustomClarification =
      out &&
      typeof out === 'object' &&
      (out.clarification_custom === true ||
        (Array.isArray(out.decision_reasons) && out.decision_reasons.includes('clarification_multiple_interpretations')));

    if (!isSubcall && out.decision_type === 'clarification' && incomingStreak >= 3) {
      out = buildTier3Fixed(['clarification_unresolved_3_turns']);
    } else if (out.decision_type === 'clarification') {
      if (!hasCustomClarification) {
        out.decision_reasons = [clarificationType];
        const ans = String(out.answer || '').trim();
        const assumption = buildClarificationAssumption(clarificationType);
        if (!ans) {
          out.answer = `${assumption}\n${buildClarificationAnswer(clarificationType)}`;
        } else if (!(ans.includes('?') || ans.includes('？'))) {
          out.answer = `${ans}\n${buildClarificationAnswer(clarificationType)}`.trim();
        }
        if (!String(out.answer || '').includes(assumption)) {
          out.answer = `${assumption}\n${String(out.answer || '').trim()}`.trim();
        }
      }
    }

    const nextStreak = !isSubcall && out.decision_type === 'clarification' ? Math.min(incomingStreak + 1, 3) : 0;
    const escalationMode =
      typeof out.escalation_mode === 'string' && out.escalation_mode
        ? out.escalation_mode
        : out.decision_type === 'escalation'
        ? 'full_contact'
        : 'none';
    return {
      ...out,
      escalation: out.decision_type === 'escalation',
      escalation_mode: escalationMode,
      conversation_meta: {
        clarification_streak: nextStreak,
      },
    };
  }

  function enforceClarificationRequiresEvidence(result) {
    const out = { ...(result || {}) };
    if (out.decision_type !== 'clarification') return out;
    const used = Array.isArray(out.used_chunks) ? out.used_chunks : [];
    if (used.length > 0) return out;
    return buildTier3Fixed(['clarification_without_used_chunks']);
  }

  return {
    classifyClarificationType,
    buildClarificationAnswer,
    withSingleClarificationType,
    buildClarificationAssumption,
    buildUxClarificationAnswer,
    normalizeConversationMeta,
    applyConversationMeta,
    enforceClarificationRequiresEvidence,
  };
}

module.exports = {
  createClarificationPolicyHelpers,
};
