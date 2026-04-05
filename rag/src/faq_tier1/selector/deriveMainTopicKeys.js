const { canonicalizeFaqTopicKeys } = require('./canonicalizeFaqTopicKeys.js');

function asString(value) {
  return String(value || '').trim();
}

function deriveMainTopicKeys(debugRetrieval = {}) {
  const debug = debugRetrieval && typeof debugRetrieval === 'object' ? debugRetrieval : {};
  const followupRewrite = debug.followup_rewrite && typeof debug.followup_rewrite === 'object' ? debug.followup_rewrite : null;
  const rewriteScope = debug.rewrite_scope && typeof debug.rewrite_scope === 'object' ? debug.rewrite_scope : null;
  const preRewriteMachine = debug.pre_rewrite_machine && typeof debug.pre_rewrite_machine === 'object' ? debug.pre_rewrite_machine : null;
  const heuristicTopicKeys = Array.isArray(debug.heuristic_topic_keys) ? debug.heuristic_topic_keys : [];

  const rawKeys = [];

  const followupTopic = asString(followupRewrite && followupRewrite.topic);
  if (followupTopic) rawKeys.push(followupTopic);

  const rewriteScopeTopic = asString(rewriteScope && rewriteScope.topic);
  if (rewriteScopeTopic) rawKeys.push(rewriteScopeTopic);

  const subjectAnchor = asString(preRewriteMachine && preRewriteMachine.subject_anchor);
  if (subjectAnchor) rawKeys.push(subjectAnchor);

  for (const key of heuristicTopicKeys) {
    const normalized = asString(key);
    if (normalized) rawKeys.push(normalized);
  }

  return {
    raw_main_topic_keys: [...new Set(rawKeys)],
    canonical_main_topic_keys: canonicalizeFaqTopicKeys(rawKeys),
  };
}

module.exports = {
  deriveMainTopicKeys,
};
