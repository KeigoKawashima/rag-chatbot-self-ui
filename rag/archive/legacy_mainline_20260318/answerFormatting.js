function createAnswerFormattingHelpers({ fixedTier3Message, fixedMultiQuestionMessage, softContactPrefix, hknMarkerRe }) {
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
      if (parts.length <= 1) {
        const key = normalizeSentenceForDedup(line);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(line);
        continue;
      }

      const kept = [];
      for (const part of parts) {
        const key = normalizeSentenceForDedup(part);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        kept.push(part);
      }
      if (kept.length > 0) out.push(kept.join(' '));
    }

    return out.join('\n').trim();
  }

  function formatInlineContactAnswer(text) {
    const raw = String(text || '').trim();
    if (!raw) return raw;

    const plainMailOnly = raw
      .replace(/メールまたは公式LINE(?:で|にて)?/gu, '運営まで[メール](mailto:welcomeguests001@gmail.com)で')
      .replace(/メール\s*\/\s*公式LINE(?:で|にて)?/gu, '運営まで[メール](mailto:welcomeguests001@gmail.com)で')
      .replace(/公式LINE(?:はこちら)?/gu, '')
      .replace(/https?:\/\/page\.line\.me\/[^\s)）]+/giu, '')
      .replace(/\(\s*\)/gu, '')
      .replace(/\s{2,}/gu, ' ')
      .trim();
    if (plainMailOnly !== raw) {
      return normalizeMarkdownLinkSpacing(plainMailOnly);
    }

    if (/メール（\s*）(?:または)?\s*公式LINE（\s*）/u.test(raw)) {
      const replaced = raw.replace(
        /メール（\s*）(?:または)?\s*公式LINE（\s*）/gu,
        '[メール](mailto:welcomeguests001@gmail.com)',
      );
      return normalizeMarkdownLinkSpacing(replaced);
    }

    if (/\[メール\]\(mailto:/u.test(raw)) {
      return normalizeMarkdownLinkSpacing(
        raw.replace(/\s*(?:または)?\s*\[公式LINE\]\(https?:\/\/page\.line\.me\/[^)]+\)/gu, ''),
      );
    }

    const emailMatch = raw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu);
    if (!emailMatch) return raw;

    const email = emailMatch[0];
    let intro = raw
      .replace(email, '')
      .replace(/https?:\/\/page\.line\.me\/[^\s]+/giu, '')
      .trim();
    if (/メール（\s*）(?:または)?\s*公式LINE（\s*）/u.test(intro)) {
      return normalizeMarkdownLinkSpacing(
        intro.replace(
          /メール（\s*）(?:または)?\s*公式LINE（\s*）/gu,
          `[メール](mailto:${email})`,
        ),
      );
    }
    intro = intro
      .replace(/[、,]?\s*メールアドレスが\s*/u, '')
      .replace(/[、,]?\s*メールは\s*/u, '')
      .replace(/[、,]?\s*公式LINEは\s*/u, '')
      .replace(/[、,]?\s*公式LINEで\s*/u, '')
      .replace(/[、,]?\s*または公式LINE\s*/u, '')
      .replace(/\s*です。?$/u, '')
      .replace(/[、,]\s*$/u, '')
      .trim();
    if (/連絡先はで?$/u.test(intro)) intro = '連絡先は以下です。';
    if (!intro) intro = '連絡先は以下です。';

    return `${intro}\n\n[メール](mailto:${email})`;
  }

  function separateTrailingTextFromUrls(text) {
    return String(text || '').replace(
      /(https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+)(?=([^\sA-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]))/gu,
      '$1 ',
    );
  }

  function normalizeMarkdownLinkSpacing(text) {
    return String(text || '')
      .replace(/(\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)]+\))\s+(?=[ぁ-んァ-ヶー一-龠々])/gu, '$1')
      .replace(/(\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)]+\))\s+([。、，．])/gu, '$1$2');
  }

  function replaceBrokenContactPlaceholders(text) {
    return String(text || '')
      .replace(
        /メール（\s*）(?:または)?\s*公式LINE（\s*）/gu,
        '[メール](mailto:welcomeguests001@gmail.com)',
      )
      .replace(/\s*(?:または)?\s*\[公式LINE\]\(https?:\/\/page\.line\.me\/[^)]+\)/gu, '')
      .replace(/メールまたは公式LINE(?:で|にて)?/gu, '運営まで[メール](mailto:welcomeguests001@gmail.com)で')
      .replace(/メール\s*\/\s*公式LINE(?:で|にて)?/gu, '運営まで[メール](mailto:welcomeguests001@gmail.com)で')
      .replace(/公式LINE(?:はこちら)?/gu, '')
      .replace(/https?:\/\/page\.line\.me\/[^\s)）]+/giu, '');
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

  function softenSoftSupportAnswer(query, answer, supportStrengthType) {
    const q = String(query || '').trim();
    const base = String(answer || '').trim();
    if (supportStrengthType !== 'soft' || !base) return base;

    let next = base;
    if (/(Zoom|オンライン会議|会議)/i.test(q)) {
      next = next.replace(/^Zoom会議は可能です。?/u, 'Zoom会議にも利用できます。');
      next = next.replace(/快適に会議を行うことができます。?/u, '会議用途にも利用できます。');
      next = next.replace(/会議に適した環境が整っています。?/u, '会議用途にも使いやすい設備があります。');
    }

    return next.trim();
  }

  function appendPracticalOnPropertyAlternative(answer, practicalAlternative) {
    const base = String(answer || '').trim();
    const extra = String(practicalAlternative || '').trim();
    if (!base || !extra) return base;
    if (base.includes(extra)) return base;
    return `${base}\n${extra}`;
  }

  function extractBringInTarget(query) {
    const q = String(query || '').trim();
    if (!/(持ち込|持込み|持ちこみ|持参|持ってき|持ってく)/.test(q)) return '';
    const m =
      q.match(/([^\s、。,.!?！？]{1,20})を(?:持ち込|持込み|持ちこみ|持参)/) ||
      q.match(/([^\s、。,.!?！？]{1,20})は(?:持ち込|持込み|持ちこみ|持参)/) ||
      q.match(/([^\s、。,.!?！？]{1,20})の(?:持ち込|持込み|持ちこみ|持参)/) ||
      q.match(/([^\s、。,.!?！？]{1,20})(?:持ち込|持込み|持ちこみ|持参|持ってき|持ってく)/);
    return m ? String(m[1] || '').trim() : '';
  }

  function derivePracticalOnPropertyAlternative(query, usedChunks) {
    const target = extractBringInTarget(query);
    if (!target) return '';
    const chunks = Array.isArray(usedChunks) ? usedChunks : [];
    if (chunks.length === 0) return '';

    const sentences = [];
    for (const chunk of chunks) {
      const text = String(chunk && chunk.text ? chunk.text : '');
      const parts = text
        .split(/\r?\n|(?<=[。．!?！？])/)
        .map((s) => String(s || '').trim())
        .filter(Boolean);
      for (const part of parts) {
        if (!part.includes(target)) continue;
        if (/(持ち込|持込み|持ちこみ|持参)/.test(part)) continue;
        if (!/(あり|あります|設置|完備|備付|備え付け|利用可|利用可能|ございます)/.test(part)) continue;
        sentences.push(part.replace(/[。．]+$/g, '').trim());
      }
    }
    const unique = [...new Set(sentences)];
    if (unique.length === 0) return '';
    return `施設内にも${target}があります（${unique.slice(0, 2).join('、')}）。`;
  }

  function normalizeCitations(value) {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.map((v) => String(v || '').trim()).filter(Boolean))];
  }

  function buildTier3Fixed(reasons = ['tier3_fixed_fallback']) {
    return {
      answer: fixedTier3Message,
      citations: [],
      escalation: true,
      escalation_mode: 'full_contact',
      used_chunks: [],
      decision_type: 'escalation',
      decision_reasons: Array.isArray(reasons) && reasons.length > 0 ? reasons : ['tier3_fixed_fallback'],
      safe_mode: true,
    };
  }

  function buildMultiQuestionRetryFixed(reasons = ['multi_question_retry']) {
    return {
      answer: fixedMultiQuestionMessage,
      citations: [],
      escalation: true,
      escalation_mode: 'full_contact',
      used_chunks: [],
      decision_type: 'escalation',
      decision_reasons: Array.isArray(reasons) && reasons.length > 0 ? reasons : ['multi_question_retry'],
      safe_mode: true,
    };
  }

  function stripCitationLabelLines(answer) {
    const text = String(answer || '');
    const lines = text.split(/\r?\n/);
    const filtered = lines.filter((line) => !/(^|\s)(根拠|参考|出典)\s*[:：]/.test(line));
    let joined = filtered.join('\n').trim();
    joined = joined.replace(/(^|\s)(根拠|参考|出典)\s*[:：].*$/gm, '').trim();
    return joined;
  }

  function sanitizeAnswerText(answer) {
    return formatOneSentencePerLine(
      normalizeMarkdownLinkSpacing(formatInlineContactAnswer(
        separateTrailingTextFromUrls(
          replaceBrokenContactPlaceholders(
          removeDuplicateSentences(stripCitationLabelLines(answer))
            .replace(hknMarkerRe, '')
            .replace(/[ \t]+/g, ' ')
            .replace(/ +\n/g, '\n')
            .replace(/\n +/g, '\n')
            .trim(),
          ),
        ),
      )),
    );
  }

  function normalizeAnswerStyle(answer) {
    const normalizedLines = normalizeMarkdownLinkSpacing(
      formatInlineContactAnswer(replaceBrokenContactPlaceholders(separateTrailingTextFromUrls(stripCitationLabelLines(answer))))
    )
      .split(/\r?\n/)
      .map((line) => line.replace(hknMarkerRe, '').replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean);
    let base = normalizedLines.join('\n').trim();
    base = removeDuplicateSentences(base);
    if (!base) {
      base = '';
    }
    return formatOneSentencePerLine(base);
  }

  function appendSoftContactForUnknown(answer) {
    const base = String(answer || '').trim();
    if (!base) return base;
    if (!/(不明です|確認できません|分かりません)/.test(base)) return base;
    if (/welcomeguests001@gmail.com|\[メール\]\(mailto:|運営まで.*メール/u.test(base)) {
      return normalizeMarkdownLinkSpacing(replaceBrokenContactPlaceholders(base));
    }
    return `${base}\n${softContactPrefix}\n\n[メール](mailto:welcomeguests001@gmail.com)`;
  }

  function appendTier3Contact(answer) {
    const base = String(answer || '').trim();
    if (!base) return fixedTier3Message;
    if (/welcomeguests001@gmail.com|\[メール\]\(mailto:|運営まで.*メール/u.test(base)) {
      return normalizeMarkdownLinkSpacing(replaceBrokenContactPlaceholders(base));
    }
    return `${base}\n${softContactPrefix}\n\n[メール](mailto:welcomeguests001@gmail.com)`;
  }

  function buildSearchFirstAnswerFromTopChunk(top, preferredAnswer = '') {
    const topId = top && top.chunk_id ? String(top.chunk_id) : '';
    const topText = top && top.text ? String(top.text).trim() : '';
    const normalizedPreferred = String(preferredAnswer || '').trim();
    const base = normalizedPreferred || topText || '';
    return {
      answer: sanitizeAnswerText(base),
      citations: topId ? [topId] : [],
      escalation: false,
      escalation_mode: 'none',
      used_chunks: topId
        ? [
            {
              chunk_id: topId,
              source_chunk_id: top.source_chunk_id || '',
              title: top.title || '',
              section: top.section || '',
            },
          ]
        : [],
      decision_type: 'answer',
      decision_reasons: ['grounded_answer', 'search_first_bypass'],
      safe_mode: true,
    };
  }

  function enforceAnswerRequiresCitation(result) {
    const decisionType = String(result && result.decision_type ? result.decision_type : '');
    const citations = Array.isArray(result && result.citations) ? result.citations : [];
    if (decisionType === 'answer' && citations.length === 0) {
      return buildTier3Fixed(['tier3_fixed_fallback_no_citation']);
    }
    return result;
  }

  function pickUsedChunksByCitations(citations, chunkMap) {
    return citations
      .map((id) => {
        const chunk = chunkMap.get(id);
        if (!chunk) return null;
        return {
          chunk_id: chunk.chunk_id,
          source_chunk_id: chunk.source_chunk_id || '',
          title: chunk.title || '',
          section: chunk.section || '',
          text: chunk.text || '',
        };
      })
      .filter(Boolean);
  }

  return {
    normalizeCitations,
    buildTier3Fixed,
    buildMultiQuestionRetryFixed,
    sanitizeAnswerText,
    normalizeAnswerStyle,
    appendSoftContactForUnknown,
    appendTier3Contact,
    buildSearchFirstAnswerFromTopChunk,
    enforceAnswerRequiresCitation,
    pickUsedChunksByCitations,
    softenSoftSupportAnswer,
    appendPracticalOnPropertyAlternative,
    derivePracticalOnPropertyAlternative,
  };
}

module.exports = {
  createAnswerFormattingHelpers,
};
