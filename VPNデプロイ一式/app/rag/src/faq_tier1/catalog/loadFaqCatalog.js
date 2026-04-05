const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_FAQ_CATALOG_PATH = path.resolve(
  process.cwd(),
  'rag/data/faq_tier1/faq_gnsn_topic_key_draft.json',
);

function normalizeFaqRecord(raw) {
  const item = raw && typeof raw === 'object' ? raw : {};
  const topicKeys = Array.isArray(item.query_topic_keys)
    ? item.query_topic_keys.map((v) => String(v || '').trim()).filter(Boolean)
    : [];
  return {
    faq_id: String(item.faq_id || '').trim(),
    query_topic_keys: [...new Set(topicKeys)],
    governing_source_type: String(item.governing_source_type || '').trim(),
    domain_relevance: String(item.domain_relevance || '').trim(),
    conditional_mode: String(item.conditional_mode || '').trim(),
    alignment_status: String(item.alignment_status || '').trim(),
    source_priority: String(item.source_priority || '').trim(),
    merged_question_scope: Array.isArray(item.merged_question_scope)
      ? item.merged_question_scope.map((v) => String(v || '').trim()).filter(Boolean)
      : [],
    answer: String(item.answer || '').trim(),
  };
}

function loadFaqCatalog(catalogPath = DEFAULT_FAQ_CATALOG_PATH) {
  const inputPath = String(catalogPath || '').trim() || DEFAULT_FAQ_CATALOG_PATH;
  const absPath = path.resolve(inputPath);
  const raw = JSON.parse(fs.readFileSync(absPath, 'utf8'));
  const items = Array.isArray(raw) ? raw.map(normalizeFaqRecord).filter((item) => item.faq_id) : [];
  return {
    path: absPath,
    items,
  };
}

function validateFaqKeyOwnership(items) {
  const ownerMap = new Map();
  const conflicts = [];
  for (const item of Array.isArray(items) ? items : []) {
    for (const key of Array.isArray(item.query_topic_keys) ? item.query_topic_keys : []) {
      const existing = ownerMap.get(key);
      if (!existing) {
        ownerMap.set(key, item.faq_id);
        continue;
      }
      if (existing !== item.faq_id) {
        conflicts.push({
          key,
          owners: [existing, item.faq_id],
        });
      }
    }
  }
  return {
    ok: conflicts.length === 0,
    owner_map: ownerMap,
    conflicts,
  };
}

module.exports = {
  DEFAULT_FAQ_CATALOG_PATH,
  loadFaqCatalog,
  validateFaqKeyOwnership,
};
