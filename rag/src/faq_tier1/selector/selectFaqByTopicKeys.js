const { canonicalizeFaqTopicKeys } = require('./canonicalizeFaqTopicKeys.js');

function normalizeTopicKeys(keys) {
  return canonicalizeFaqTopicKeys(
    (Array.isArray(keys) ? keys : []).map((v) => String(v || '').trim()).filter(Boolean),
  );
}

function keySpecificity(key) {
  return String(key || '')
    .split('_')
    .map((part) => part.trim())
    .filter(Boolean).length;
}

function selectFaqByTopicKeys({
  derived_main_topic_keys = [],
  catalog_items = [],
  governing_source_type = '',
  domain_relevance = '',
}) {
  const normalizedDerivedKeys = normalizeTopicKeys(derived_main_topic_keys);
  const governingSourceType = String(governing_source_type || '').trim();
  const domainRelevance = String(domain_relevance || '').trim();

  const candidates = [];
  for (const item of Array.isArray(catalog_items) ? catalog_items : []) {
    const itemKeys = normalizeTopicKeys(item.query_topic_keys);
    const matched_keys = itemKeys.filter((key) => normalizedDerivedKeys.includes(key));
    if (matched_keys.length === 0) continue;

    if (governingSourceType && item.governing_source_type && item.governing_source_type !== governingSourceType) {
      continue;
    }
    if (domainRelevance && item.domain_relevance && item.domain_relevance !== domainRelevance) {
      continue;
    }

    candidates.push({
      faq_id: item.faq_id,
      matched_keys,
      record: item,
    });
  }

  if (candidates.length === 0) {
    return {
      hit: false,
      reason: 'no_topic_key_match',
      derived_main_topic_keys: normalizedDerivedKeys,
      candidates: [],
      selected: null,
    };
  }

  if (candidates.length > 1) {
    const scored = candidates.map((candidate) => ({
      ...candidate,
      specificity: Math.max(...candidate.matched_keys.map(keySpecificity), 0),
    }));
    const maxSpecificity = Math.max(...scored.map((candidate) => candidate.specificity), 0);
    const mostSpecific = scored.filter((candidate) => candidate.specificity === maxSpecificity);
    if (mostSpecific.length === 1) {
      return {
        hit: true,
        reason: 'single_topic_key_match_by_specificity',
        derived_main_topic_keys: normalizedDerivedKeys,
        candidates: scored,
        selected: mostSpecific[0],
      };
    }
    return {
      hit: false,
      reason: 'ambiguous_topic_key_match',
      derived_main_topic_keys: normalizedDerivedKeys,
      candidates: scored,
      selected: null,
    };
  }

  return {
    hit: true,
    reason: 'single_topic_key_match',
    derived_main_topic_keys: normalizedDerivedKeys,
    candidates,
    selected: candidates[0],
  };
}

module.exports = {
  selectFaqByTopicKeys,
};
