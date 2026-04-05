function buildExactCatalogMainTopicFallback({
  heuristicTopicKeys = [],
  allowedCanonicalTopics = [],
} = {}) {
  const allowed = new Set(
    Array.isArray(allowedCanonicalTopics)
      ? allowedCanonicalTopics.map((value) => String(value || '').trim()).filter(Boolean)
      : [],
  );
  if (!allowed.size) return [];
  return Array.isArray(heuristicTopicKeys)
    ? [...new Set(heuristicTopicKeys.map((value) => String(value || '').trim()).filter((value) => allowed.has(value)))]
    : [];
}

module.exports = {
  buildExactCatalogMainTopicFallback,
};
