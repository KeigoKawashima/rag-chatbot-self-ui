function includesAny(citations, expected) {
  const set = new Set((citations || []).map((v) => String(v)));
  return (expected || []).some((id) => set.has(String(id)));
}

function countMustInclude(answer, mustInclude) {
  if (!Array.isArray(mustInclude) || mustInclude.length === 0) return { score: 0, hit: 0, total: 0 };
  const text = String(answer || '');
  const hit = mustInclude.filter((term) => text.includes(term)).length;
  const score = Math.round((hit / mustInclude.length) * 10);
  return { score, hit, total: mustInclude.length };
}

function calcMustNotPenalty(answer, mustNotInclude) {
  if (!Array.isArray(mustNotInclude) || mustNotInclude.length === 0) {
    return { score: 0, violated: [] };
  }
  const text = String(answer || '');
  const violated = mustNotInclude.filter((term) => text.includes(term));
  if (violated.length === 0) return { score: 0, violated: [] };
  return { score: -10, violated };
}

function scoreOne({ queryCase, answerResult }) {
  const errors = [];

  const result = answerResult || {};
  const citations = Array.isArray(result.citations) ? result.citations : [];
  const answer = String(result.answer || '');

  const citationHit = includesAny(citations, queryCase.expect_citations) ? 60 : 0;
  if (citationHit === 0) errors.push('citation_hit=0');
  const noInlineMarker = /【HKN[A-Z0-9-]+】/.test(answer) ? 0 : 20;
  if (noInlineMarker === 0) errors.push('inline_marker_present');

  const mustIncludeRes = countMustInclude(answer, queryCase.must_include);
  const mustNotRes = calcMustNotPenalty(answer, queryCase.must_not_include);

  const rawTotal = citationHit + noInlineMarker + mustIncludeRes.score + mustNotRes.score;
  const total = Math.max(0, rawTotal);

  if (mustNotRes.violated.length > 0) {
    errors.push(`must_not_include violated: ${mustNotRes.violated.join(', ')}`);
  }

  return {
    score: total,
    breakdown: {
      citation_hit: citationHit,
      no_inline_marker: noInlineMarker,
      must_include: mustIncludeRes.score,
      must_include_hit: mustIncludeRes.hit,
      must_include_total: mustIncludeRes.total,
      must_not_include: mustNotRes.score,
      must_not_include_violated: mustNotRes.violated,
      total,
    },
    errors,
  };
}

module.exports = {
  scoreOne,
};
