function toNumberOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function getRetrieverTuning() {
  return {
    defaultVecThresholdOpenAI: toNumberOr(process.env.RAG_VEC_THRESHOLD_OPENAI, 0.2),
    defaultVecThresholdLocalHash: toNumberOr(process.env.RAG_VEC_THRESHOLD_LOCAL_HASH, 0.0),
  };
}

function getRuleBoostTuning() {
  return {
    keywordExact: toNumberOr(process.env.RAG_RULEBOOST_KEYWORD_EXACT, 0.04),
    keywordPartial: toNumberOr(process.env.RAG_RULEBOOST_KEYWORD_PARTIAL, 0.01),
    titleExact: toNumberOr(process.env.RAG_RULEBOOST_TITLE_EXACT, 0.45),
    titleExactPricingPenalty: toNumberOr(process.env.RAG_RULEBOOST_TITLE_EXACT_PRICING_PENALTY, 0.18),
    titleToken: toNumberOr(process.env.RAG_RULEBOOST_TITLE_TOKEN, 0.18),
    pricingIntent: toNumberOr(process.env.RAG_RULEBOOST_PRICING_INTENT, 0.25),
    sectionHint: toNumberOr(process.env.RAG_RULEBOOST_SECTION_HINT, 0.2),
    specialToken: toNumberOr(process.env.RAG_RULEBOOST_SPECIAL_TOKEN, 0.35),
    replacesMatch: toNumberOr(process.env.RAG_RULEBOOST_REPLACES_MATCH, 0.1),
  };
}

module.exports = {
  getRetrieverTuning,
  getRuleBoostTuning,
};
