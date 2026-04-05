function normalizeSentenceForDedup(sentence) {
  return String(sentence || '')
    .replace(/[。．、,\s]/g, '')
    .trim();
}

function removeDuplicateSentences(text) {
  const raw = String(text || '').trim();
  if (!raw) return raw;

  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const seen = new Set();
  const out = [];

  for (const line of lines) {
    const parts = line
      .split(/(?<=[。．!?！？])/)
      .map((s) => s.trim())
      .filter(Boolean);
    const targets = parts.length > 1 ? parts : [line];
    const kept = [];
    for (const part of targets) {
      const key = normalizeSentenceForDedup(part);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      kept.push(part);
    }
    if (kept.length > 0) out.push(kept.join(' '));
  }

  return out.join('\n').trim();
}

function normalizeMarkdownLinkSpacing(text) {
  return String(text || '')
    .replace(/(\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)]+\))\s+(?=[ぁ-んァ-ヶー一-龠々])/gu, '$1')
    .replace(/(\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)]+\))\s+([。、，．])/gu, '$1$2');
}

function separateTrailingTextFromUrls(text) {
  return String(text || '').replace(
    /(https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+)(?=([^\sA-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]))/gu,
    '$1 ',
  );
}

function stripCitationLabelLines(answer) {
  const text = String(answer || '');
  const lines = text.split(/\r?\n/);
  const filtered = lines.filter((line) => !/(^|\s)(根拠|参考|出典)\s*[:：]/.test(line));
  return filtered.join('\n').trim();
}

function formatOneSentencePerLine(text) {
  const raw = String(text || '').trim();
  if (!raw) return raw;
  const lines = raw
    .split(/\r?\n/)
    .flatMap((line) =>
      line
        .split(/(?<=[。．!?！？])/u)
        .map((part) => part.trim())
        .filter(Boolean),
    );
  return lines.join('\n').trim();
}

function sanitizeAnswerText(answer) {
  return formatOneSentencePerLine(
    normalizeMarkdownLinkSpacing(
      separateTrailingTextFromUrls(
        removeDuplicateSentences(stripCitationLabelLines(answer))
          .replace(/[ \t]+/g, ' ')
          .replace(/ +\n/g, '\n')
          .replace(/\n +/g, '\n')
          .trim(),
      ),
    ),
  );
}

module.exports = {
  sanitizeAnswerText,
};
