const GUARD_REWRITE_MODEL = process.env.RAG_GUARD_REWRITE_MODEL || 'gpt-4o';
const INTERNAL_WORDING_RE = /(明示されていません|明記されていません|記載されていません|明示|明記|記載|手元の情報|手元では|手元にある情報|公式LINE|page\.line\.me|LINEで)/;

function createGuardLaneHelpers({ callOpenAIForJson, sanitizeAnswerText }) {
  function detectGuardLaneIssues(rawAnswer) {
    return {
      banned_internal_wording_detected: INTERNAL_WORDING_RE.test(String(rawAnswer || '')),
    };
  }

  async function rewriteInternalWordingAnswer({ answer, evidenceChunks, query }) {
    const chunks = Array.isArray(evidenceChunks) ? evidenceChunks : [];
    const evidenceText = chunks
      .map((chunk) => `- ${String(chunk && chunk.title ? chunk.title : '').trim()}: ${String(chunk && chunk.text ? chunk.text : '').trim()}`)
      .join('\n');
    const systemPrompt = [
      'You rewrite a Japanese guest-facing answer.',
      'Remove internal-source wording such as 記載, 明記, 明示, 手元の情報, 手元では and remove deprecated contact guidance such as 公式LINE or page.line.me while preserving the same evidence-grounded meaning.',
      'Do not make the answer stronger.',
      'Do not convert unsupported details into permission or confirmation.',
      'If something is unsupported, say この場では確認できません or 不明です.',
      'Do not mention KB, documents, records, text, source, evidence, what is available in hand, or official LINE.',
      'Return JSON only.',
      'Schema: {"answer":"<rewritten Japanese answer>"}',
    ].join('\n');
    const userPrompt = [
      `query: ${String(query || '').trim()}`,
      'answer_to_rewrite:',
      String(answer || '').trim(),
      'evidence:',
      evidenceText || '(none)',
    ].join('\n');
    const json = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 400,
      model: GUARD_REWRITE_MODEL,
    });
    return String(json && json.answer ? json.answer : '').trim();
  }

  async function applyGuardLane({ query, answer, evidenceChunks }) {
    const rawAnswer = String(answer || '').trim();
    const detection = detectGuardLaneIssues(rawAnswer);
    if (!rawAnswer) {
      return {
        answer: '',
        detection,
        rewrite: {
          retried_for_internal_wording: false,
          retry_raw_answer: '',
        },
      };
    }
    if (!detection.banned_internal_wording_detected) {
      return {
        answer: sanitizeAnswerText(rawAnswer),
        detection,
        rewrite: {
          retried_for_internal_wording: false,
          retry_raw_answer: '',
        },
      };
    }
    const rewritten = await rewriteInternalWordingAnswer({ answer: rawAnswer, evidenceChunks, query });
    return {
      answer: sanitizeAnswerText(rewritten || rawAnswer),
      detection,
      rewrite: {
        retried_for_internal_wording: true,
        retry_raw_answer: rewritten || '',
      },
    };
  }

  return {
    detectGuardLaneIssues,
    applyGuardLane,
  };
}

module.exports = {
  createGuardLaneHelpers,
};
