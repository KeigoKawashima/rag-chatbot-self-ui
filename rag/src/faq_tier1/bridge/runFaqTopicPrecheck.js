const { loadFaqCatalog, validateFaqKeyOwnership } = require('../catalog/loadFaqCatalog.js');
const { deriveMainTopicKeys } = require('../selector/deriveMainTopicKeys.js');
const { canonicalizeFaqTopicKeys } = require('../selector/canonicalizeFaqTopicKeys.js');
const { canonicalizeFaqModifierKeys } = require('../selector/canonicalizeFaqModifierKeys.js');
const { deriveDerivedTopicKeys } = require('../selector/deriveDerivedTopicKeys.js');
const { selectFaqByTopicKeys } = require('../selector/selectFaqByTopicKeys.js');

function runFaqTopicPrecheck({
  debug_retrieval = {},
  governing_source_type = '',
  domain_relevance = '',
  catalog_path = '',
  override_main_topic_keys = null,
  override_main_topic_source = '',
  condition_topic = '',
  modifier_keys = [],
}) {
  const { items, path } = loadFaqCatalog(catalog_path);
  const ownership = validateFaqKeyOwnership(items);
  const derived = deriveMainTopicKeys(debug_retrieval);
  const derivedCanonicalMainTopicKeys = derived.canonical_main_topic_keys;
  const canonicalMainTopicKeys = Array.isArray(override_main_topic_keys)
    ? canonicalizeFaqTopicKeys(override_main_topic_keys)
    : derivedCanonicalMainTopicKeys;
  const normalizedModifierKeys = Array.isArray(modifier_keys)
    ? [...new Set(modifier_keys.map((v) => String(v || '').trim()).filter(Boolean))]
    : [];
  const canonicalModifierKeys = canonicalizeFaqModifierKeys(normalizedModifierKeys).filter((modifierKey) =>
    !canonicalMainTopicKeys.includes(modifierKey)
  );
  const derivedTopicKeys = deriveDerivedTopicKeys({
    main_topic_keys: canonicalMainTopicKeys,
    condition_topic,
    modifier_keys: canonicalModifierKeys,
  });
  const derivedSelection = derivedTopicKeys.length > 0
    ? selectFaqByTopicKeys({
      derived_main_topic_keys: derivedTopicKeys,
      catalog_items: items,
      governing_source_type,
      domain_relevance,
    })
    : null;
  const baseSelection = selectFaqByTopicKeys({
    derived_main_topic_keys: canonicalMainTopicKeys,
    catalog_items: items,
    governing_source_type,
    domain_relevance,
  });
  const modifierRequiresDerivedMatch = canonicalModifierKeys.length > 0;
  let selection = baseSelection;
  let matchLayer = 'main';
  if (derivedSelection && derivedSelection.hit) {
    selection = derivedSelection;
    matchLayer = 'derived';
  } else if (modifierRequiresDerivedMatch) {
    selection = derivedSelection || {
      hit: false,
      reason: 'modifier_requires_derived_match',
      candidates: [],
      selected: null,
    };
    if (!selection.reason || selection.reason === 'no_topic_key_match') {
      selection.reason = 'modifier_requires_derived_match';
    }
    matchLayer = 'derived_required_nohit';
  }

  return {
    catalog_path: path,
    ownership_ok: ownership.ok,
    ownership_conflicts: ownership.conflicts,
    raw_main_topic_keys: derived.raw_main_topic_keys,
    derived_canonical_main_topic_keys: derivedCanonicalMainTopicKeys,
    canonical_main_topic_keys: canonicalMainTopicKeys,
    condition_topic: String(condition_topic || '').trim(),
    modifier_keys: canonicalModifierKeys,
    derived_topic_keys: derivedTopicKeys,
    main_topic_source: Array.isArray(override_main_topic_keys)
      ? String(override_main_topic_source || '').trim() || 'override_promoted'
      : 'derived',
    governing_source_type: String(governing_source_type || '').trim(),
    domain_relevance: String(domain_relevance || '').trim(),
    hit: selection.hit,
    reason: selection.reason,
    match_layer: matchLayer,
    selected_faq_id: selection.selected ? selection.selected.faq_id : '',
    selected_answer: selection.selected && selection.selected.record ? selection.selected.record.answer : '',
    selected_record: selection.selected && selection.selected.record ? selection.selected.record : null,
    candidate_faq_ids: Array.isArray(selection.candidates)
      ? selection.candidates.map((item) => item.faq_id).filter(Boolean)
      : [],
  };
}

module.exports = {
  runFaqTopicPrecheck,
};
