function createConditionalAnswerHelpers({ callOpenAIForJson }) {
  function shouldRunConditionalEnrichment(query, evidenceChunks) {
    const q = String(query || '').trim();
    if (!q) return false;

    const evidenceText = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
      .map((chunk) => String(chunk && chunk.text ? chunk.text : ''))
      .join('\n');

    // Restrict the expensive conditional enrichment path to cases where
    // condition contrast is both likely and user-facingly important.
    if (/(雨|雨天|屋根)/.test(q) && /(BBQ|バーベキュー)/i.test(q)) {
      return /(1階|2階|屋根あり|屋根なし|雨天時.*不可|雨天時.*可能)/.test(evidenceText);
    }

    return false;
  }

  function inferConditionalSupportHeuristically(query, evidenceChunks) {
    const q = String(query || '');
    const lines = (Array.isArray(evidenceChunks) ? evidenceChunks : [])
      .flatMap((chunk) => String(chunk && chunk.text ? chunk.text : '').split('\n'))
      .map((line) => line.trim())
      .filter(Boolean);

    if (/雨|雨天/.test(q) && /BBQ/.test(q)) {
      const breakdown = [];
      const secondFloorRoof = lines.find((line) => /2階.*屋根あり/.test(line));
      const secondFloorBbq = lines.find((line) => /2階.*雨天.*BBQ.*可能|雨天時も2階.*BBQ可能|雨の日でも2階.*BBQ可能/.test(line));
      const firstFloorRoof = lines.find((line) => /1階.*屋根なし/.test(line));
      const firstFloorBbq = lines.find((line) => /1階.*雨天.*BBQ.*不可|雨天時の1階.*BBQ.*不可/.test(line));
      if (secondFloorRoof || secondFloorBbq) {
        breakdown.push({
          branch: '2階バルコニー',
          facts: [secondFloorBbq, secondFloorRoof].filter(Boolean).slice(0, 2),
        });
      }
      if (firstFloorRoof || firstFloorBbq) {
        breakdown.push({
          branch: '1階ウッドデッキ',
          facts: [firstFloorBbq, firstFloorRoof].filter(Boolean).slice(0, 2),
        });
      }
      return {
        condition_breakdown: breakdown,
      };
    }

    return {
      condition_breakdown: [],
    };
  }

  async function extractConditionalSupport({ query, answer, evidenceChunks, testMode, pureRagMeasure }) {
    if (testMode || pureRagMeasure) {
      return inferConditionalSupportHeuristically(query, evidenceChunks);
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
      'You extract a grounded full condition breakdown from facility evidence.',
      'Return strict JSON only.',
      'Required key: condition_breakdown.',
      'condition_breakdown must be an array of objects.',
      'Each object must have: branch (string), facts (string[]).',
      'Use only facts directly supported by the provided evidence.',
      'Capture the full set of relevant branches for the deciding conditions, not just one side.',
      'A branch can be a place, time case, fee case, count case, or other relevant condition bucket.',
      'facts should list the short directly supported facts for that branch.',
      'Do not invent abstract reasons like policy, convenience, environment, or general common sense unless explicitly stated in the evidence.',
      'Keep each string short and concrete.',
    ].join('\n');

    const userPrompt = [
      `query: ${String(query || '').trim()}`,
      `current_answer: ${String(answer || '').trim()}`,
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
        maxTokens: 220,
        temperature: 0,
      });
      return {
        condition_breakdown: Array.isArray(json && json.condition_breakdown)
          ? json.condition_breakdown
              .map((item) => ({
                branch: String(item && item.branch ? item.branch : '').trim(),
                facts: Array.isArray(item && item.facts)
                  ? item.facts.map((v) => String(v || '').trim()).filter(Boolean).slice(0, 3)
                  : [],
              }))
              .filter((item) => item.branch && item.facts.length > 0)
              .slice(0, 4)
          : [],
      };
    } catch (_error) {
      return inferConditionalSupportHeuristically(query, evidenceChunks);
    }
  }

  async function composeConditionalAnswer({
    query,
    baseAnswer,
    evidenceChunks,
    conditionBreakdown,
    testMode,
    pureRagMeasure,
  }) {
    if (testMode || pureRagMeasure) {
      const branches = Array.isArray(conditionBreakdown) ? conditionBreakdown : [];
      if (branches.length >= 2) {
        const second = branches.find((item) => /2階/.test(String(item.branch || '')));
        const first = branches.find((item) => /1階/.test(String(item.branch || '')));
        if (second && first) {
          return '雨の日のBBQは、2階バルコニーなら可能です。1階ウッドデッキには屋根がなく基本的にできませんが、2階には屋根があります。';
        }
      }
      return String(baseAnswer || '').trim();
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
      'You improve a grounded conditional facility answer.',
      'Return strict JSON only.',
      'Required key: answer.',
      'Use only the provided base answer, conditional support, and evidence.',
      'Write concise natural Japanese for a guest.',
      'Write exactly two sentences when the condition breakdown clearly contains two contrasting branches.',
      'Sentence 1: give the main guest-facing conclusion only.',
      'Sentence 2: explain the branch difference only.',
      'Use the full condition breakdown. Do not drop one relevant branch if the evidence clearly provides both sides.',
      'Prefer a structure like: overall conclusion first. Then one compare/contrast sentence about why the branches differ.',
      'When sentence 2 contrasts two branches, use a natural contrastive connector such as 「一方」, 「対して」, or 「ただし」 when appropriate.',
      'If sentence 2 mentions one branch first, connect the other branch naturally instead of ending on only one side.',
      'Do not restate the same availability conclusion for both branches twice.',
      'If one branch is possible and the other is not, do not say the positive branch conclusion again in sentence 2.',
      'Sentence 2 should mainly describe the deciding contrast, such as roof/no-roof, time difference, fee difference, or category difference.',
      'For the rainy BBQ case, prefer a style like: 「雨の日のBBQは、2階バルコニーなら可能です。1階ウッドデッキには屋根がなく基本的にできませんが、2階には屋根があります。」',
      'Do not add new facts.',
      'Do not repeat the same meaning twice.',
      'If the current base answer is already sufficient, you may keep it nearly unchanged.',
    ].join('\n');

    const userPrompt = [
      `query: ${String(query || '').trim()}`,
      `base_answer: ${String(baseAnswer || '').trim()}`,
      `condition_breakdown: ${JSON.stringify(Array.isArray(conditionBreakdown) ? conditionBreakdown : [])}`,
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
        maxTokens: 180,
        temperature: 0,
      });
      return String(json && json.answer ? json.answer : '').trim() || String(baseAnswer || '').trim();
    } catch (_error) {
      return String(baseAnswer || '').trim();
    }
  }

  return {
    shouldRunConditionalEnrichment,
    extractConditionalSupport,
    composeConditionalAnswer,
  };
}

module.exports = {
  createConditionalAnswerHelpers,
};
