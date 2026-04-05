function buildMultiQuestionEnrichmentSystemPrompt() {
  return [
    'You rewrite split Japanese sub-questions only to restore omitted subjects from nearby context.',
    'You receive the original user query and the already split sub-questions.',
    'Keep the number of sub-questions unchanged.',
    'Do not merge questions.',
    'Do not add new facts, constraints, or assumptions.',
    'Keep the first sub-question unchanged unless it is clearly malformed.',
    'Only rewrite later sub-questions when the subject is omitted and must be restored from earlier sub-questions.',
    'Examples:',
    '- 「Wi-Fiの速度はどれくらいですか？」「Zoom会議はできますか？」 should stay as-is.',
    '- 「雨の日でもBBQはできますか？」「屋根はありますか？」 may become 「BBQをする場所に屋根はありますか？」.',
    '- 「チェックアウト時にゴミは捨てていけますか？」「分別は必要ですか？」 should become 「ゴミの分別は必要ですか？」.',
    '- 「Wi-Fiはありますか？」「無料？」 should become 「Wi-Fiは無料ですか？」.',
    'Return strict JSON only with key: subqueries.',
    'subqueries must be an array of strings with the same length as the input array.',
  ].join('\n');
}

function buildMultiQuestionEnrichmentUserPrompt(originalQuery, subQueries) {
  return [
    `original_query: ${String(originalQuery || '').trim()}`,
    `subqueries_json: ${JSON.stringify(Array.isArray(subQueries) ? subQueries : [], null, 0)}`,
    '',
    'output_json_schema:',
    '{"subqueries":["...","..."]}',
  ].join('\n');
}

function looksLikeEllipticalFollowup(query) {
  const q = String(query || '').trim();
  if (!q) return false;
  if (q.length <= 10) return true;
  if (/^(無料|屋根|分別|レイト|延泊|大丈夫|可能|必要|何台|大型車|現金払い)/.test(q)) return true;
  if (/^(それ|これは|それは|こちら|そちら)/.test(q)) return true;
  return false;
}

function shouldUseExpensiveMultiQuestionPath(subQueries) {
  const list = Array.isArray(subQueries) ? subQueries.map((q) => String(q || '').trim()).filter(Boolean) : [];
  if (list.length !== 2) return false;
  return list.slice(1).some((query) => looksLikeEllipticalFollowup(query));
}

function heuristicEnrichSubQueries(subQueries) {
  const list = Array.isArray(subQueries) ? subQueries.map((q) => String(q || '').trim()) : [];
  if (list.length < 2) return list;
  const out = [...list];
  for (let i = 1; i < out.length; i += 1) {
    const prev = out[i - 1];
    const current = out[i];
    if (!looksLikeEllipticalFollowup(current)) continue;
    if (/分別/.test(current) && /ゴミ/.test(prev) && !/ゴミ/.test(current)) {
      out[i] = current.replace(/分別/u, 'ゴミの分別');
      continue;
    }
    if (/無料/.test(current) && /Wi-?Fi/i.test(prev) && !/Wi-?Fi/i.test(current)) {
      out[i] = current.replace(/無料/u, 'Wi-Fiは無料');
      continue;
    }
    if (/屋根/.test(current) && /(BBQ|バーベキュー)/i.test(prev) && !/(BBQ|バーベキュー)/i.test(current)) {
      out[i] = current.replace(/屋根/u, 'BBQをする場所に屋根');
      continue;
    }
    if (/レイト/.test(current) && /チェックアウト/.test(prev) && !/チェックアウト/.test(current)) {
      out[i] = current.replace(/レイト/u, 'レイトチェックアウト');
    }
  }
  return out;
}

function createMultiQuestionHelpers({ OPENAI_API_KEY, callOpenAIForJson }) {
  async function enrichMultiQuestionSubqueries({ originalQuery, subQueries, testMode = false }) {
    const list = Array.isArray(subQueries) ? subQueries.map((q) => String(q || '').trim()).filter(Boolean) : [];
    if (list.length < 2) return list;
    if (!list.some((query, index) => index > 0 && looksLikeEllipticalFollowup(query))) {
      return list;
    }
    const heuristic = heuristicEnrichSubQueries(list);

    if (testMode || !OPENAI_API_KEY) {
      return heuristic;
    }

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildMultiQuestionEnrichmentSystemPrompt(),
        userPrompt: buildMultiQuestionEnrichmentUserPrompt(originalQuery, list),
        maxTokens: 220,
        temperature: 0,
      });
      const enriched = Array.isArray(llmJson && llmJson.subqueries)
        ? llmJson.subqueries.map((q) => String(q || '').trim()).filter(Boolean)
        : [];
      if (enriched.length !== list.length) {
        return heuristic;
      }
      if (JSON.stringify(enriched) === JSON.stringify(list) && JSON.stringify(heuristic) !== JSON.stringify(list)) {
        return heuristic;
      }
      return enriched;
    } catch (_error) {
      return heuristic;
    }
  }

  return {
    enrichMultiQuestionSubqueries,
    shouldUseExpensiveMultiQuestionPath,
  };
}

module.exports = {
  createMultiQuestionHelpers,
};
