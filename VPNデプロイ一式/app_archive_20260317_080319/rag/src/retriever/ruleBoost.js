const { getRuleBoostTuning } = require('../config/ragTuning.js');

function normText(v) {
  return String(v || '').toLowerCase();
}

function normalizeStringArray(value) {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item || '').trim())
      .filter(Boolean);
  }
  const str = String(value).trim();
  if (!str) return [];
  if (str.includes(',')) {
    return str
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [str];
}

function getQueryTokens(query) {
  return normText(query).match(/[\p{L}\p{N}_-]+/gu) || [];
}

function extractSpecialTokens(text) {
  const s = String(text || '');
  const numericWithUnit = new Set(
    Array.from(s.matchAll(/(\d+)(?:\.\d+)?(?:%|円|台|名|人|匹|泊|km|分|日)/g)).map((m) => String(m[1] || ''))
  );
  const patterns = [
    /\b\d{1,2}:\d{2}\b/g,
    /\b\d{3}-\d{4}\b/g,
    /\b(?:0\d{1,3}-\d{1,4}-\d{4})\b/g,
    /\b[a-zA-Z]{3,}\d{2,}\b/g,
    /(?:\d+(?:\.\d+)?(?:%|円|台|名|人|匹|泊|km|分|日))/g,
    /\b\d+\b/g,
  ];

  const out = new Set();
  for (const pattern of patterns) {
    const matches = s.match(pattern) || [];
    for (const m of matches) {
      const token = String(m || '').toLowerCase();
      if (/^\d+$/.test(token) && numericWithUnit.has(token)) continue;
      out.add(token);
    }
  }
  return out;
}

function sectionHints(query) {
  const q = normText(query);
  const pairs = [
    ['booking', ['予約', '料金', '支払い', 'キャンセル', 'クーポン']],
    ['access', ['アクセス', '住所', '駐車', '最寄り', 'タクシー']],
    ['stay_rules', ['チェックイン', 'チェックアウト', '喫煙', 'ルール']],
    ['amenities', ['アメニティ', 'wi-fi', 'wifi', 'キッチン', '洗濯']],
    ['pets', ['ペット', '犬', '猫']],
    ['onsen_sauna', ['温泉', 'サウナ', '風呂', '浴室']],
    ['floor_1f', ['1階', '一階', '1f']],
    ['floor_2f', ['2階', '二階', '2f']],
  ];

  const hit = new Set();
  for (const [section, words] of pairs) {
    if (words.some((w) => q.includes(w))) hit.add(section);
  }
  return hit;
}

function addReason(reasons, points, label) {
  reasons.push(`[+${points.toFixed(2)}] ${label}`);
}

function calcRuleBoost(query, item) {
  const tuning = getRuleBoostTuning();
  const reasons = [];
  let score = 0;

  const q = normText(query);
  const qTokens = getQueryTokens(query);
  const title = String(item.title || '');
  const titleNorm = normText(title);
  const section = String(item.section || '');
  const sectionNorm = normText(section);
  const keywords = normalizeStringArray(item.keywords);
  const textNorm = normText(item.text || '');
  const pricingQuery = /料金|いくら|費用|値段|無料/.test(String(query || ''));
  const pricingItem = /料金|いくら|費用|値段|無料/.test(`${title} ${keywords.join(' ')} ${item.text || ''}`);

  for (const kwRaw of keywords) {
    const kw = kwRaw.toLowerCase();
    if (!kw) continue;

    if (q.includes(kw)) {
      const points = tuning.keywordExact;
      score += points;
      addReason(reasons, points, `keyword exact: ${kwRaw}`);
      continue;
    }

    const partial = qTokens.some((t) => t.length >= 2 && (kw.includes(t) || t.includes(kw)));
    if (partial) {
      const points = tuning.keywordPartial;
      score += points;
      addReason(reasons, points, `keyword partial: ${kwRaw}`);
    }
  }

  if (titleNorm && q.includes(titleNorm)) {
    const points = pricingQuery && !pricingItem ? tuning.titleExactPricingPenalty : tuning.titleExact;
    score += points;
    addReason(reasons, points, `title exact: ${title}`);
  } else {
    const titleTokenHit = qTokens.some((t) => t.length >= 2 && titleNorm.includes(t));
    if (titleTokenHit) {
      const points = tuning.titleToken;
      score += points;
      addReason(reasons, points, `title token match: ${title}`);
    }
  }

  if (pricingQuery && pricingItem) {
    const points = tuning.pricingIntent;
    score += points;
    addReason(reasons, points, 'pricing intent match');
  }

  const hintedSections = sectionHints(query);
  if (sectionNorm && hintedSections.has(sectionNorm)) {
    const points = tuning.sectionHint;
    score += points;
    addReason(reasons, points, `section hint: ${section}`);
  }

  const qSpecial = extractSpecialTokens(query);
  if (qSpecial.size > 0) {
    const targetSpecial = extractSpecialTokens(`${titleNorm} ${textNorm} ${keywords.join(' ')}`);
    for (const token of qSpecial) {
      if (targetSpecial.has(token)) {
        const points = tuning.specialToken;
        score += points;
        addReason(reasons, points, `special token: ${token}`);
      }
    }
  }

  if (Array.isArray(item.replaces) && item.replaces.length > 0) {
    const joined = item.replaces.join(' ').toLowerCase();
    for (const token of qSpecial) {
      if (joined.includes(token)) {
        const points = tuning.replacesMatch;
        score += points;
        addReason(reasons, points, `replaces match: ${token}`);
      }
    }
  }

  return {
    ruleScore: Number(score.toFixed(6)),
    reasons,
  };
}

module.exports = {
  calcRuleBoost,
  normalizeStringArray,
};
