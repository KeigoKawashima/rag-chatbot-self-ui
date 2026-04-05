function createMockHarnessHelpers({ defaultTopK, sanitizeAnswerText }) {
  function pickMockChunkIds(query, records) {
    const q = String(query || '');
    const terms = [...new Set((q.match(/チェックイン|チェックアウト|サウナ|温泉|朝食|アメニティ|駐車場|ペット|犬|猫|暖房|喫煙|タバコ|身分証|料金|いくら|費用|値段|清掃|清掃業者|車両|車/g) || []))];
    if (terms.length > 0) {
      const pricingQuery = /料金|いくら|費用|値段|無料/.test(q);
      const scored = records
        .map((r) => {
          const haystack = `${r.title || ''} ${r.section || ''} ${(Array.isArray(r.keywords) ? r.keywords.join(' ') : '')} ${r.text || ''}`;
          let score = 0;
          for (const term of terms) {
            if (haystack.includes(term)) score += 1;
          }
          if (pricingQuery && /料金|いくら|費用|値段|無料/.test(haystack)) score += 2;
          return { chunk_id: r.chunk_id, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.chunk_id.localeCompare(b.chunk_id))
        .slice(0, defaultTopK)
        .map((x) => x.chunk_id);
      if (scored.length > 0) return scored;
    }
    return records.length > 0 ? [records[0].chunk_id] : [];
  }

  function buildMockLlmJson(query, options, evidenceChunks = []) {
    if (typeof options.__mock_llm_answer === 'string') {
      return { answer: sanitizeAnswerText(options.__mock_llm_answer), citations: [], escalation: false, escalation_mode: 'none' };
    }

    const q = String(query || '');
    if (/料金|いくら|値段|費用|無料/.test(q)) {
      return { answer: '', citations: [], escalation: true, escalation_mode: 'full_contact' };
    }
    if (/朝食/.test(q)) {
      return { answer: '', citations: [], escalation: true, escalation_mode: 'full_contact' };
    }
    if (/チェックイン/.test(q)) {
      return { answer: 'チェックインは16:00です。', citations: ['HKN001GNSN-002'], escalation: false, escalation_mode: 'none' };
    }
    if (/チェックアウト/.test(q)) {
      return { answer: 'チェックアウトは翌10:00です。', citations: ['HKN001GNSN-002'], escalation: false, escalation_mode: 'none' };
    }
    if (/サウナ|温泉/.test(q)) {
      return { answer: 'サウナは1階にバレルサウナがあります。', citations: ['HKN001GNSN-017'], escalation: false, escalation_mode: 'none' };
    }
    if (/アメニティ/.test(q)) {
      return {
        answer: 'アメニティとしてシャンプー、コンディショナー、ボディソープ、歯ブラシ、タオルがあります。',
        citations: ['HKN001GNSN-011'],
        escalation: false,
        escalation_mode: 'none',
      };
    }
    if (/駐車場/.test(q)) {
      return {
        answer: '駐車場は利用可能です。台数の詳細は予約時に確認してください。',
        citations: ['HKN001GNSN-004'],
        escalation: false,
        escalation_mode: 'none',
      };
    }
    if (/ペット|犬|猫/.test(q)) {
      const top =
        evidenceChunks.find((c) => /ペット|犬|猫/.test(`${c.title || ''} ${c.section || ''} ${c.text || ''}`)) ||
        evidenceChunks[0];
      if (top && top.chunk_id) {
        const sentence = String(top.text || '')
          .split(/[。]/)
          .map((s) => s.trim())
          .filter((s) => s && !/要確認/.test(s))
          .slice(0, 2)
          .join('。');
        if (sentence) {
          return { answer: `${sentence}。`, citations: [top.chunk_id], escalation: false, escalation_mode: 'none' };
        }
      }
    }
    if (/暖房/.test(q)) {
      return { answer: `${q}については資料の該当箇所を確認してご案内します。`, citations: ['HKN001GNSN-017'], escalation: false, escalation_mode: 'none' };
    }
    return { answer: '', citations: [], escalation: true, escalation_mode: 'full_contact' };
  }

  return {
    pickMockChunkIds,
    buildMockLlmJson,
  };
}

module.exports = {
  createMockHarnessHelpers,
};
