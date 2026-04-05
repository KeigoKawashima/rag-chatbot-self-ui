function normalizeForQualifierMatch(value) {
  return String(value || '')
    .replace(/\s+/g, '')
    .replace(/２/g, '2')
    .replace(/１/g, '1')
    .replace(/二階/g, '2階')
    .replace(/一階/g, '1階')
    .replace(/2F/gi, '2階')
    .replace(/1F/gi, '1階');
}

function extractQualifiedEvidenceConstraint(query) {
  const q = String(query || '').trim();
  if (!q) return null;

  const entityPatterns = [
    { name: 'サウナ', re: /サウナ/ },
    { name: 'BBQ', re: /(BBQ|バーベキュー)/i },
    { name: 'トイレ', re: /トイレ/ },
    { name: '浴槽', re: /(浴槽|お風呂|浴室)/ },
    { name: 'プロジェクター', re: /プロジェクター/ },
    { name: '駐車場', re: /(駐車場|車)/ },
    { name: 'ペット', re: /(ペット|犬|猫)/ },
  ];
  const entity = entityPatterns.find((item) => item.re.test(q));
  if (!entity) return null;

  const qualifiers = [];
  if (/(2階|2F|二階)/i.test(q)) qualifiers.push({ name: '2階', re: /(2階|2F|二階)/i });
  if (/(1階|1F|一階)/i.test(q)) qualifiers.push({ name: '1階', re: /(1階|1F|一階)/i });
  if (/温泉横/.test(q)) qualifiers.push({ name: '温泉横', re: /温泉横/ });
  if (/(21時以降|21:00以降)/.test(q)) qualifiers.push({ name: '21時以降', re: /(21時以降|21:00以降)/ });
  if (/無料/.test(q)) qualifiers.push({ name: '無料', re: /無料/ });
  if (/(大型車|大型の車|大型車両)/.test(q)) {
    qualifiers.push({ name: '大型車', re: /(大型車|大型の車|大型車両)/ });
  }

  if (qualifiers.length === 0) return null;
  return {
    entity: entity.name,
    entityRe: entity.re,
    qualifiers,
  };
}

function chunkDirectlySupportsQualifiedConstraint(chunk, constraint) {
  if (!chunk || !constraint) return true;
  const haystack = normalizeForQualifierMatch(`${chunk.title || ''}\n${chunk.text || ''}`);
  if (!constraint.entityRe.test(haystack)) return false;
  return constraint.qualifiers.every((qualifier) => qualifier.re.test(haystack));
}

function extractFieldEvidenceConstraint(query) {
  const q = String(query || '').trim();
  if (!q) return null;

  const asksLodgingCapacity =
    /(最大|上限|何名まで|定員)/.test(q) &&
    /(宿泊|泊ま|泊れる|泊まれる|利用|収容)/.test(q);
  if (asksLodgingCapacity) {
    return { entity: '宿泊人数', entityRe: /(宿泊|泊ま|定員|収容)/, field: 'capacity', unit: '人名' };
  }

  const entityPatterns = [
    { name: 'チェックアウト', re: /チェックアウト/ },
    { name: 'チェックイン', re: /チェックイン/ },
    { name: '駐車場', re: /(駐車場|車)/ },
    { name: 'ペット', re: /(ペット|犬|猫)/ },
    { name: 'サウナ', re: /サウナ/ },
    { name: 'BBQ', re: /(BBQ|バーベキュー)/i },
    { name: '浴槽', re: /(浴槽|お風呂|浴室)/ },
    { name: 'キッチン', re: /キッチン/ },
    { name: '領収書', re: /領収書/ },
    { name: '人数変更', re: /(人数変更|人数|増員|追加料金)/ },
  ];
  const entity = entityPatterns.find((item) => item.re.test(q));
  if (!entity) return null;

  if (/(何時|時刻)/.test(q)) {
    return { entity: entity.name, entityRe: entity.re, field: 'time' };
  }
  if (/(料金|いくら|金額|費用)/.test(q)) {
    return { entity: entity.name, entityRe: entity.re, field: 'price' };
  }
  if (/(何台|台数)/.test(q)) {
    return { entity: entity.name, entityRe: entity.re, field: 'count', unit: '台' };
  }
  if (/(何匹|匹数)/.test(q)) {
    return { entity: entity.name, entityRe: entity.re, field: 'count', unit: '匹' };
  }
  if (/(何人|何名|人数)/.test(q)) {
    return { entity: entity.name, entityRe: entity.re, field: 'count', unit: '人名' };
  }
  if (/(何個|いくつ)/.test(q)) {
    return { entity: entity.name, entityRe: entity.re, field: 'count', unit: '個' };
  }
  if (/(数は)/.test(q)) {
    return { entity: entity.name, entityRe: entity.re, field: 'count', unit: 'any' };
  }
  if (/(いつまで|期限|何日前|何日まで)/.test(q)) {
    return { entity: entity.name, entityRe: entity.re, field: 'deadline' };
  }
  return null;
}

function chunkDirectlySupportsFieldConstraint(chunk, constraint) {
  if (!chunk || !constraint) return true;
  const lines = `${chunk.title || ''}\n${chunk.text || ''}`
    .split(/\r?\n/)
    .map((line) => String(line || '').trim())
    .filter(Boolean);

  const countPatternByUnit = (() => {
    if (constraint.field !== 'count') return /(?:\d+\s*(台|匹|人|名|個|箇所|セット)|台数|匹数|人数|数)/;
    const unit = String(constraint.unit || '').trim();
    if (unit === '台') return /(?:\d+\s*台(?:分)?|台数|複数台)/;
    if (unit === '匹') return /(?:\d+\s*匹|匹数)/;
    if (unit === '人名') return /(?:\d+\s*(人|名)|人数|定員)/;
    if (unit === '個') return /(?:\d+\s*個|個数|いくつ)/;
    return /(?:\d+\s*(台|匹|人|名|個|箇所|セット)|台数|匹数|人数|数)/;
  })();

  const fieldPatterns = {
    time: /(?:翌?\d{1,2}:\d{2}|\d{1,2}時(?:\d{1,2}分)?)/,
    price: /(?:\d[\d,]*円|\d[\d,]*万円|無料|料金|金額|含まれ)/,
    count: countPatternByUnit,
    capacity: /(?:定員|上限|最大|何名まで|収容|(?:\d+\s*(人|名)))/,
    deadline: /(?:前日|日前|まで|期限|受付)/,
  };
  const fieldPattern = fieldPatterns[constraint.field];
  if (!fieldPattern) return true;

  const lineLevelSupported = lines.some((line) => {
    const normalized = normalizeForQualifierMatch(line);
    return constraint.entityRe.test(normalized) && fieldPattern.test(normalized);
  });
  if (lineLevelSupported) return true;

  // Fallback: only allow chunk-level co-occurrence for count-like facts where
  // specs often split entity and numeric cap across lines
  // (e.g. "ペット同伴可" + "上限5匹").
  // For time/price/deadline, require line-level direct support to avoid
  // false positives from unrelated co-occurrence within a chunk.
  if (constraint.field !== 'count') return false;

  const normalizedAll = normalizeForQualifierMatch(lines.join('\n'));
  return constraint.entityRe.test(normalizedAll) && fieldPattern.test(normalizedAll);
}

function chunkHasExplicitNegativeForConstraint(chunk, constraint) {
  if (!chunk || !constraint) return false;
  const haystack = normalizeForQualifierMatch(`${chunk.title || ''}\n${chunk.text || ''}`);
  if (!constraint.entityRe.test(haystack)) return false;
  const negativeRe = /(ない|ありません|不可|禁止|設置なし|ございません|できません)/;
  return negativeRe.test(haystack) && constraint.qualifiers.every((qualifier) => qualifier.re.test(haystack));
}

function answerLooksNegative(answer) {
  const text = String(answer || '').trim();
  if (!text) return false;
  return /(ありません|ないです|できません|不可|ありませんでした|ございません|ありません。|ありませんが)/.test(text);
}

function hasNeedsConfirmationInCitedChunks(normalizeCitations, citations, chunks) {
  const cited = new Set(normalizeCitations(citations));
  if (cited.size === 0) return false;
  return chunks.some(
    (c) => cited.has(c.chunk_id) && String(c.text || '').includes('要確認')
  );
}

function pickNeedsConfirmationCitation(normalizeCitations, citations, chunks) {
  const cited = normalizeCitations(citations);
  for (const id of cited) {
    const chunk = chunks.find((c) => c.chunk_id === id);
    if (chunk && String(chunk.text || '').includes('要確認')) {
      return id;
    }
  }
  return cited[0] || '';
}

module.exports = {
  normalizeForQualifierMatch,
  extractQualifiedEvidenceConstraint,
  chunkDirectlySupportsQualifiedConstraint,
  extractFieldEvidenceConstraint,
  chunkDirectlySupportsFieldConstraint,
  chunkHasExplicitNegativeForConstraint,
  answerLooksNegative,
  hasNeedsConfirmationInCitedChunks,
  pickNeedsConfirmationCitation,
};
