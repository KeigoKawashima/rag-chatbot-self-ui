function normalize(text) {
  return String(text || '').trim();
}

const CATEGORY_RULES = [
  {
    category: 'fuel',
    re: /(炭|薪|ガスボンベ|固形燃料|カセットガス|燃料)/,
  },
  {
    category: 'heat_source',
    re: /(コンロ|バーナー|炭火グリル|七輪|熱源)/,
  },
  {
    category: 'tools',
    re: /(網|トング|BBQツール|ツール)/,
  },
  {
    category: 'food',
    re: /(食材|肉|野菜|食品|飲み物)/,
  },
];

function resolveItemCategory({ query, focusTerm }) {
  const q = normalize(query);
  const focus = normalize(focusTerm);
  const target = `${focus}\n${q}`;
  for (const rule of CATEGORY_RULES) {
    const m = target.match(rule.re);
    if (!m) continue;
    return {
      category: rule.category,
      entity_label: String(m[1] || focus || '').trim(),
      confidence: 0.92,
      source: focus ? 'focus_term' : 'query_term',
      reasons: [`category_match:${rule.category}`],
    };
  }
  return {
    category: 'unknown',
    entity_label: focus || '',
    confidence: 0.0,
    source: 'none',
    reasons: ['no_category_match'],
  };
}

module.exports = {
  resolveItemCategory,
};
