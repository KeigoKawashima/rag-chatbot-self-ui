function createIsolatedResultFinalizerHelpers({ buildTier3Fixed, sanitizeAnswerText }) {
  function getQuestionScope(result) {
    const handoff =
      result &&
      result.debug_retrieval &&
      result.debug_retrieval.generation_handoff &&
      typeof result.debug_retrieval.generation_handoff === 'object'
        ? result.debug_retrieval.generation_handoff
        : null;
    return String((handoff && handoff.question_scope) || '').trim();
  }

  function getUnsupportedItems(result) {
    const handoff =
      result &&
      result.debug_retrieval &&
      result.debug_retrieval.generation_handoff &&
      typeof result.debug_retrieval.generation_handoff === 'object'
        ? result.debug_retrieval.generation_handoff
        : null;
    const items = handoff && Array.isArray(handoff.unsupported_items) ? handoff.unsupported_items : [];
    return items
      .map((item) => ({
        label: String((item && item.label) || '').trim(),
        escalation_label: String((item && item.escalation_label) || '').trim(),
      }))
      .filter((item) => item.label || item.escalation_label);
  }

  function getUnsupportedRequestedPoints(result) {
    const handoff =
      result &&
      result.debug_retrieval &&
      result.debug_retrieval.generation_handoff &&
      typeof result.debug_retrieval.generation_handoff === 'object'
        ? result.debug_retrieval.generation_handoff
        : null;
    const points = handoff && Array.isArray(handoff.unsupported_requested_points) ? handoff.unsupported_requested_points : [];
    return points.map((v) => String(v || '').trim()).filter(Boolean);
  }

  function stripContactArtifacts(text) {
    return String(text || '')
      .replace(/^\s*\[メール\]\(mailto:[^)]+\)\s*$/gmu, '')
      .replace(/^\s*メール\s*$/gmu, '')
      .replace(/^\s*https?:\/\/page\.line\.me\/[^\s]+\s*$/gmu, '')
      .replace(/^\s*公式LINE\s*$/gmu, '')
      .replace(/^\s*.*(?:mailto:|page\.line\.me|welcomeguests\d+@gmail\.com).*\s*$/gmu, '')
      .replace(/^\s*.*(?:こちらの窓口|直接お問い合わせ|メールでご連絡|運営までメール).*\s*$/gmu, '')
      .replace(/メール（\s*）/gu, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function stripUnknownLines(text) {
    return String(text || '')
      .split('\n')
      .map((line) => String(line || '').trim())
      .filter(Boolean)
      .filter((line) => !/(確認できませんでした|確認できません|不明です|分かりません)/.test(line))
      .join('\n')
      .trim();
  }

  function inferEscalationEntityLabel(result) {
    const unsupportedItems = getUnsupportedItems(result);
    if (unsupportedItems.length === 1) {
      return unsupportedItems[0].escalation_label || unsupportedItems[0].label;
    }
    if (unsupportedItems.length > 1) {
      return unsupportedItems.map((item) => item.escalation_label || item.label).filter(Boolean).join('・');
    }
    const unsupportedRequestedPoints = getUnsupportedRequestedPoints(result);
    if (unsupportedRequestedPoints.length === 1) return unsupportedRequestedPoints[0];
    if (unsupportedRequestedPoints.length > 1) return unsupportedRequestedPoints.join('・');
    return 'この件';
  }

  function inferEscalationEntityLabels(result) {
    const unsupportedItems = getUnsupportedItems(result);
    if (unsupportedItems.length > 0) {
      return unsupportedItems
        .map((item) => item.escalation_label || item.label)
        .map((v) => String(v || '').trim())
        .filter(Boolean);
    }
    const unsupportedRequestedPoints = getUnsupportedRequestedPoints(result);
    if (unsupportedRequestedPoints.length > 0) {
      return unsupportedRequestedPoints.map((v) => String(v || '').trim()).filter(Boolean);
    }
    return [];
  }

  function appendCanonicalEscalation(answer, supportEmail, entityLabels = [], escalationMode = 'full_contact') {
    const base = stripUnknownLines(stripContactArtifacts(answer));
    const email = String(supportEmail || '').trim();
    const labels = Array.isArray(entityLabels)
      ? entityLabels.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    const entity = labels.length > 0 ? labels.join('・') : 'この件';
    const lines = [];
    if (escalationMode === 'partial_answer_with_contact') {
      if (base) {
        lines.push(base);
        if (!/(確認できませんでした|確認できません|不明です|分かりません)/.test(base) && labels.length > 0) {
          lines.push(`${entity}についてはこの場では確認できませんでした。`);
        }
      } else {
        lines.push(`${entity}についてはこの場では確認できませんでした。`);
      }
    } else {
      lines.push(`${entity}についてはこの場では確認できませんでした。`);
    }
    if (email) {
      lines.push(`ご必要でしたら、運営まで[メール](mailto:${email})でご連絡ください。`);
    }
    return sanitizeAnswerText(lines.filter(Boolean).join('\n'));
  }

  function shouldAppendMailContact(result) {
    const answer = String((result && result.answer) || '').trim();
    const escalationMode = String((result && result.escalation_mode) || '');
    const contactPolicy = String((result && result.contact_policy) || '').trim();
    if (contactPolicy === 'not_needed') return false;
    if (contactPolicy === 'required') return true;
    if (escalationMode === 'full_contact' || escalationMode === 'partial_answer_with_contact') {
      return true;
    }
    return /(この場では確認できません|不明です|分かりません)/.test(answer);
  }

  function finalizeConversationMeta(result, { incomingStreak = 0, isSubcall = false }) {
    const out = { ...(result || {}) };
    if (!isSubcall && out.decision_type === 'clarification' && incomingStreak >= 3) {
      return buildTier3Fixed(['clarification_unresolved_3_turns']);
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

  function finalizeIsolatedResult(result, { supportEmail = '', incomingStreak = 0, isSubcall = false } = {}) {
    const withMeta = finalizeConversationMeta(result, { incomingStreak, isSubcall });
    const answer = String((withMeta && withMeta.answer) || '').trim();
    const needsContact = shouldAppendMailContact(withMeta);
    const isFaqTier1FixedAnswer =
      String((withMeta && withMeta.support_assessment) || '').trim() === 'faq_tier1' &&
      Array.isArray(withMeta && withMeta.decision_reasons) &&
      withMeta.decision_reasons.includes('faq_tier1_selector_1_hit');
    let nextAnswer = isFaqTier1FixedAnswer && !needsContact
      ? sanitizeAnswerText(answer)
      : sanitizeAnswerText(stripContactArtifacts(answer));
    if (needsContact) {
      nextAnswer = appendCanonicalEscalation(
        answer,
        supportEmail,
        inferEscalationEntityLabels(withMeta),
        String(withMeta.escalation_mode || 'none'),
      );
    }
    return {
      ...withMeta,
      answer: nextAnswer,
    };
  }

  return {
    finalizeIsolatedResult,
  };
}

module.exports = {
  createIsolatedResultFinalizerHelpers,
};
