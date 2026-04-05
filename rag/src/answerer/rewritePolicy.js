const _subjectAnchorsData = require('../../domain/subject_anchors.json');

const _subjectAnchorEntryMap = new Map(
  Array.isArray(_subjectAnchorsData.subject_keys)
    ? _subjectAnchorsData.subject_keys.map((entry) => [String(entry && entry.key ? entry.key : '').trim(), entry || {}])
    : []
);

function createRewritePolicyHelpers({
  OPENAI_API_KEY,
  callOpenAIForJson,
  detectTopicKeys,
  isMultiQuestion,
}) {
  function detectUnitToken(query) {
    const q = String(query || '').trim();
    if (!q) return '';
    const numeral = '(?:\\d+|[〇零一二三四五六七八九十百千万]+)';
    const withWhatOrNumeral = `(?:何|${numeral})`;
    if (new RegExp(`${withWhatOrNumeral}匹`).test(q)) return '匹';
    if (new RegExp(`${withWhatOrNumeral}名`).test(q)) return '名';
    if (new RegExp(`${withWhatOrNumeral}人`).test(q)) return '人';
    if (new RegExp(`${withWhatOrNumeral}台`).test(q)) return '台';
    if (new RegExp(`${withWhatOrNumeral}合`).test(q)) return '合';
    return '';
  }

  function unitCandidateSubjects(unit) {
    if (unit === '匹') return ['pet_accompaniment', 'animal_related'];
    if (unit === '人' || unit === '名') return ['guest_count'];
    if (unit === '台') return ['equipment_or_vehicle_count'];
    if (unit === '合') return ['rice_cooker_capacity'];
    return [];
  }

  function detectSubjectKeyFromText(text) {
    const t = String(text || '');
    if (!t) return '';
    for (const entry of (_subjectAnchorsData.subject_keys || [])) {
      const re = new RegExp(entry.regex, entry.flags || '');
      if (re.test(t)) return entry.key;
    }
    return '';
  }

  function detectSubjectKeysFromText(text) {
    const t = String(text || '');
    if (!t) return [];
    const out = [];
    for (const entry of (_subjectAnchorsData.subject_keys || [])) {
      const re = new RegExp(entry.regex, entry.flags || '');
      if (re.test(t)) out.push(entry.key);
    }
    return [...new Set(out)];
  }

  function detectConditionOnlyFollowupKey(query) {
    const q = String(query || '').trim();
    if (!q) return '';
    if (/^(雨の日|雨天時|雨天)(だけ|だと|なら)?は?[？?]?$/.test(q)) return 'rainy_day';
    if (/^(無料|タダ)(だけ|だと|なら)?[？?]?$/.test(q)) return 'free';
    return '';
  }

  function inferSubjectCandidatesFromCurrentQuery(query) {
    const q = String(query || '').trim();
    if (!q) return [];
    const seeds = [q, ...detectTopicKeys(q)];
    return [
      ...new Set(
        seeds.flatMap((seed) => detectSubjectKeysFromText(seed))
      ),
    ];
  }

  function inferPreRewriteMachineMeta(query, history) {
    const q = String(query || '').trim();
    const unit = detectUnitToken(q);
    const topics = detectTopicKeys(q);
    const conditionOnlyKey = detectConditionOnlyFollowupKey(q);
    const followupMarker = /^(それ|それで|その場合|じゃあ|では|なら|あと|ちなみに|だと|で|って|は|も)/.test(q);
    const ellipsisPattern = /^(それ|あと|じゃあ|なら|だと|で|って|は|も)?\s*(\d+\s*(匹|人|名|台|合)|何匹|何人|何名|何台|何合).*(いい|可能|できます|いける|大丈夫)?[？?]?$/;
    const timeOnlyFollowup = /^(それ|それって|じゃあ|では|なら|あと|ちなみに)?\s*何時(まで|から)?[？?]?$/.test(q);
    const ellipsis = topics.length === 0 && (ellipsisPattern.test(q) || followupMarker || timeOnlyFollowup || Boolean(conditionOnlyKey));
    const queryCandidates = inferSubjectCandidatesFromCurrentQuery(q);
    const querySubject = String(queryCandidates[0] || '');

    const turns = Array.isArray(history) ? history.slice(-5) : [];
    let historySubject = '';
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      const turn = turns[i] || {};
      const userText = String(turn.user || '').trim();
      const assistantText = String(turn.assistant || '').trim();
      historySubject = detectSubjectKeyFromText(userText) || detectSubjectKeyFromText(assistantText);
      if (historySubject) break;
    }

    const candidateSubjects = [
      ...new Set([...queryCandidates, historySubject].filter(Boolean)),
    ];
    const subjectAnchor = querySubject || (ellipsis ? historySubject : '');
    let confidence = 0;
    if (querySubject) confidence = 0.94;
    else if (ellipsis && historySubject) confidence = 0.86;
    if (subjectAnchor && unit === '匹' && subjectAnchor === 'pet_accompaniment') confidence = Math.min(0.99, confidence + 0.08);
    if (subjectAnchor && (unit === '人' || unit === '名') && subjectAnchor === 'guest_count') confidence = Math.min(0.99, confidence + 0.06);
    if (subjectAnchor && unit === '匹' && subjectAnchor !== 'pet_accompaniment') confidence = Math.max(0.52, confidence - 0.28);
    if (!subjectAnchor) confidence = 0;

    return {
      subject_anchor: subjectAnchor || '',
      unit_detected: unit || '',
      ellipsis: Boolean(ellipsis),
      candidate_subjects: candidateSubjects,
      unit_candidate_subjects: unitCandidateSubjects(unit),
      confidence: Number(confidence.toFixed(2)),
      condition_only_key: conditionOnlyKey || '',
      reason: subjectAnchor
        ? querySubject
          ? 'query_subject_detected'
          : conditionOnlyKey
            ? 'history_subject_anchor_with_condition_only_followup'
          : 'history_subject_anchor'
        : 'anchor_not_detected',
    };
  }

  function isAmbiguousFollowUpQuery(query) {
    const q = String(query || '').trim();
    if (!q) return false;
    if (detectTopicKeys(q).length > 0) return false;
    if (q.length > 24) return false;
    if (/^\d+\s*(匹|人|名|台|泊)/.test(q)) return true;
    // NOTE:
    // Bare "で" is intentionally excluded to avoid false follow-up detection
    // on normal words containing "で" (e.g. ベッド).
    if (/(だけど|けど|なら|それで|それって|いいの|いい？|平気|大丈夫|あり|いける|無料|あとから|自分で|歩いて|チェーン)/.test(q)) return true;
    return false;
  }

  function buildCompletenessProbeSystemPrompt() {
    return [
      'あなたは日本語ユーザークエリの完全性判定器である。',
      '目的は、クエリ単体で意味が完結しているか、直前文脈から補完が必要かを判定すること。',
      '英訳は内部判定の補助としてのみ使い、ユーザー向け出力はしない。',
      '出力はJSONのみ。',
      'missing_slots は次から選ぶ: subject, predicate, object, condition, constraint',
      'carry_from_history は次から選ぶ: subject_anchor, object_anchor, condition_anchor, constraint_anchor',
      'deictic_tokens は指示語(例: それ, その)を列挙する。',
      'discourse_markers は談話マーカー(例: じゃあ, では, ちなみに)を列挙する。',
      'slots は subject/predicate/object/adject/adverb を持つ。各slotは head, status, modifiers[] を持ってよい。',
      'slot.status は present/partial/missing/inferred のいずれか。',
      'is_complete=true なら missing_slots は空配列を推奨。',
      'needs_context_fill=true は、単体では不完全で履歴補完が必要な時のみ。',
      'output_json_schema:',
      '{"is_complete":false,"missing_slots":["subject"],"needs_context_fill":true,"carry_from_history":["subject_anchor"],"deictic_tokens":["それ"],"discourse_markers":["じゃあ"],"slots":{"subject":{"head":"","status":"missing","modifiers":[]},"predicate":{"head":"可能","status":"present","modifiers":[]},"object":{"head":"","status":"missing","modifiers":[]},"adject":{"head":"","status":"missing","modifiers":[]},"adverb":{"head":"","status":"missing","modifiers":[]}},"resolved_query_draft":"","english_probe":{"attempted":true,"frame_viable":false,"frame_type":""},"reason":"..."}',
    ].join('\n');
  }

  function buildCompletenessProbeUserPrompt(query, history, preRewriteMachineMeta = null) {
    const turns = Array.isArray(history) ? history.slice(-5) : [];
    const historyText = turns.length
      ? turns
          .map((turn, index) => {
            const user = String(turn && turn.user ? turn.user : '').trim();
            const assistant = String(turn && turn.assistant ? turn.assistant : '').trim();
            return `turn${index + 1}_user: ${user}\nturn${index + 1}_assistant: ${assistant}`;
          })
          .join('\n')
      : '(history unavailable)';
    return [
      `current_query: ${String(query || '').trim()}`,
      `pre_rewrite_machine_json: ${JSON.stringify(preRewriteMachineMeta || {}, null, 0)}`,
      'conversation_history:',
      historyText,
    ].join('\n');
  }

  function normalizeCompletenessProbe(llmJson) {
    const allowedMissing = new Set(['subject', 'predicate', 'object', 'condition', 'constraint']);
    const allowedCarry = new Set(['subject_anchor', 'object_anchor', 'condition_anchor', 'constraint_anchor']);
    const allowedSlotStatus = new Set(['present', 'partial', 'missing', 'inferred']);
    const missingSlots = Array.isArray(llmJson && llmJson.missing_slots)
      ? llmJson.missing_slots.map((v) => String(v || '').trim()).filter((v) => allowedMissing.has(v))
      : [];
    const carryFromHistory = Array.isArray(llmJson && llmJson.carry_from_history)
      ? llmJson.carry_from_history.map((v) => String(v || '').trim()).filter((v) => allowedCarry.has(v))
      : [];
    const deicticTokens = Array.isArray(llmJson && llmJson.deictic_tokens)
      ? llmJson.deictic_tokens.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    const discourseMarkers = Array.isArray(llmJson && llmJson.discourse_markers)
      ? llmJson.discourse_markers.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    const slotsRaw = llmJson && typeof llmJson.slots === 'object' ? llmJson.slots : {};
    const normalizeSlot = (slot) => {
      const s = slot && typeof slot === 'object' ? slot : {};
      const status = String(s.status || '').trim();
      return {
        head: String(s.head || '').trim(),
        status: allowedSlotStatus.has(status) ? status : 'missing',
        modifiers: Array.isArray(s.modifiers) ? s.modifiers.map((v) => String(v || '').trim()).filter(Boolean) : [],
      };
    };
    const slots = {
      subject: normalizeSlot(slotsRaw.subject),
      predicate: normalizeSlot(slotsRaw.predicate),
      object: normalizeSlot(slotsRaw.object),
      adject: normalizeSlot(slotsRaw.adject),
      adverb: normalizeSlot(slotsRaw.adverb),
    };
    const englishProbe = llmJson && typeof llmJson.english_probe === 'object'
      ? {
          attempted: Boolean(llmJson.english_probe.attempted === true),
          frame_viable: Boolean(llmJson.english_probe.frame_viable === true),
          frame_type: String(llmJson.english_probe.frame_type || '').trim(),
        }
      : { attempted: false, frame_viable: false, frame_type: '' };
    return {
      is_complete: Boolean(llmJson && llmJson.is_complete === true),
      missing_slots: [...new Set(missingSlots)],
      needs_context_fill: Boolean(llmJson && llmJson.needs_context_fill === true),
      carry_from_history: [...new Set(carryFromHistory)],
      deictic_tokens: [...new Set(deicticTokens)],
      discourse_markers: [...new Set(discourseMarkers)],
      slots,
      resolved_query_draft: String(llmJson && llmJson.resolved_query_draft ? llmJson.resolved_query_draft : '').trim(),
      english_probe: englishProbe,
      reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
    };
  }

  function detectDeicticTokens(query) {
    const q = String(query || '').trim();
    const found = [];
    if (/(それって|それ)/.test(q)) found.push('それ');
    if (/(その)/.test(q)) found.push('その');
    if (/(あれ)/.test(q)) found.push('あれ');
    return [...new Set(found)];
  }

  function detectDiscourseMarkers(query) {
    const q = String(query || '').trim();
    const found = [];
    if (/^(じゃあ|じゃ)/.test(q)) found.push('じゃあ');
    if (/^(では)/.test(q)) found.push('では');
    if (/^(ちなみに)/.test(q)) found.push('ちなみに');
    if (/^(それで)/.test(q)) found.push('それで');
    return [...new Set(found)];
  }

  function inferSubjectHead(query) {
    const q = String(query || '').trim();
    const labels = [
      '炊飯器',
      'Wi-Fi',
      'サウナ',
      'BBQ',
      'ベッド',
      '駐車場',
      'ペット',
      '連絡先',
      'キャンセル料',
      'チェックイン',
      'チェックアウト',
      '花火',
      '喫煙',
      'コンビニ',
      '温泉',
      'プロジェクター',
      'ゴミ',
      '鍵',
      '設備',
    ];
    for (const label of labels) {
      if (q.includes(label)) return label;
    }
    return '';
  }

  function inferPredicateHead(query) {
    const q = String(query || '').trim();
    if (/何時/.test(q)) return '利用時間';
    if (/無料/.test(q)) return '無料';
    if (/可能|でき/.test(q)) return '可能';
    if (/ある|あります/.test(q)) return 'ある';
    if (/まで/.test(q)) return '上限';
    return '';
  }

  function buildHeuristicSlots({ query, missingSlots }) {
    const q = String(query || '').trim();
    const missing = new Set(Array.isArray(missingSlots) ? missingSlots : []);
    const subjectHead = inferSubjectHead(q);
    const predicateHead = inferPredicateHead(q);
    const pickStatus = (slotName, hasHead) => {
      if (missing.has(slotName)) return hasHead ? 'partial' : 'missing';
      if (!hasHead) return 'missing';
      return 'present';
    };
    return {
      subject: {
        head: subjectHead,
        status: pickStatus('subject', Boolean(subjectHead)),
        modifiers: [],
      },
      predicate: {
        head: predicateHead,
        status: pickStatus('predicate', Boolean(predicateHead)),
        modifiers: [],
      },
      object: {
        head: '',
        status: missing.has('object') ? 'missing' : 'inferred',
        modifiers: [],
      },
      adject: {
        head: '',
        status: 'missing',
        modifiers: [],
      },
      adverb: {
        head: '',
        status: 'missing',
        modifiers: [],
      },
    };
  }

  async function inferQueryCompleteness(query, history, preRewriteMachineMeta, { testMode = false } = {}) {
    const q = String(query || '').trim();
    const meta = preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null;
    const hasHistory = Array.isArray(history) && history.length > 0;
    const topics = detectTopicKeys(q);
    const hasExplicitSurfaceSubject =
      /^[^\s]{2,}は.*(ありますか|あります|できますか|できます|可能ですか|ですか|ますか|でしょうか)/.test(q);
    const hasExplicitSubject =
      topics.length > 0 || hasExplicitSurfaceSubject || Boolean(meta && String(meta.subject_anchor || '').trim());
    const hasQuestionPredicate = /(ですか|ますか|でしょうか|できる|可能|ある|ない|無料|何時|いつ|どこ|何|どう)/.test(q);
    const shortFollowupLike = q.length <= 14 && /^(それ|それって|その|じゃあ|では|なら|あと|ちなみに|で|って|は|も)?\s*[^\s]+/.test(q);
    const deicticTokens = detectDeicticTokens(q);
    const discourseMarkers = detectDiscourseMarkers(q);

    const heuristic = (() => {
      if (!q) {
        const missing = ['subject', 'predicate'];
        return {
          is_complete: false,
          missing_slots: missing,
          needs_context_fill: false,
          carry_from_history: [],
          deictic_tokens: deicticTokens,
          discourse_markers: discourseMarkers,
          slots: buildHeuristicSlots({ query: q, missingSlots: missing }),
          resolved_query_draft: '',
          english_probe: { attempted: false, frame_viable: false, frame_type: '' },
          reason: 'empty_query',
        };
      }
      if (hasExplicitSubject && hasQuestionPredicate) {
        return {
          is_complete: true,
          missing_slots: [],
          needs_context_fill: false,
          carry_from_history: [],
          deictic_tokens: deicticTokens,
          discourse_markers: discourseMarkers,
          slots: buildHeuristicSlots({ query: q, missingSlots: [] }),
          resolved_query_draft: '',
          english_probe: { attempted: false, frame_viable: true, frame_type: '' },
          reason: 'explicit_subject_and_predicate',
        };
      }
      if (!hasExplicitSubject && shortFollowupLike) {
        const missing = ['subject'];
        return {
          is_complete: false,
          missing_slots: missing,
          needs_context_fill: hasHistory,
          carry_from_history: hasHistory ? ['subject_anchor'] : [],
          deictic_tokens: deicticTokens,
          discourse_markers: discourseMarkers,
          slots: buildHeuristicSlots({ query: q, missingSlots: missing }),
          resolved_query_draft: '',
          english_probe: { attempted: false, frame_viable: false, frame_type: '' },
          reason: hasHistory ? 'short_followup_missing_subject' : 'short_query_missing_subject_without_history',
        };
      }
      const missing = hasExplicitSubject ? ['predicate'] : ['subject', 'predicate'];
      return {
        is_complete: false,
        missing_slots: missing,
        needs_context_fill: hasHistory && !hasExplicitSubject,
        carry_from_history: hasHistory && !hasExplicitSubject ? ['subject_anchor'] : [],
        deictic_tokens: deicticTokens,
        discourse_markers: discourseMarkers,
        slots: buildHeuristicSlots({ query: q, missingSlots: missing }),
        resolved_query_draft: '',
        english_probe: { attempted: false, frame_viable: false, frame_type: '' },
        reason: hasExplicitSubject ? 'predicate_unclear' : 'subject_predicate_unclear',
      };
    })();

    const shouldCallLlm =
      !testMode &&
      Boolean(OPENAI_API_KEY) &&
      q.length <= 24 &&
      (heuristic.needs_context_fill || (!heuristic.is_complete && topics.length === 0));
    if (!shouldCallLlm) return heuristic;

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildCompletenessProbeSystemPrompt(),
        userPrompt: buildCompletenessProbeUserPrompt(q, history, preRewriteMachineMeta),
        maxTokens: 180,
        temperature: 0,
      });
      const normalized = normalizeCompletenessProbe(llmJson);
      if (!normalized.is_complete && normalized.needs_context_fill && !hasHistory) {
        return {
          ...normalized,
          needs_context_fill: false,
          carry_from_history: [],
          reason: normalized.reason || 'incomplete_without_history',
        };
      }
      return normalized;
    } catch (_error) {
      return heuristic;
    }
  }

  function buildFollowUpRewriteSystemPrompt() {
    return [
      'あなたはRAG検索用クエリの補完担当である。',
      '目的は、曖昧な追撃質問を、直前の会話文脈だけを使って検索しやすい日本語クエリへ補完すること。',
      '回答文は作らず、検索用クエリだけを返すこと。',
      '文脈から主語や省略された述語が明確な場合のみ補完する。',
      '不明確なら補完しない。',
      'pre_rewrite_machine_json が与えられる。これは機械処理で推定した主語アンカー情報である。',
      'pre_rewrite_machine_json.ellipsis=true かつ confidence>=0.75 なら、subject_anchor を維持した補完のみ許可する。',
      'その条件で rewritten_query が subject_anchor と矛盾する場合は should_rewrite=false にする。',
      '新事実を追加してはならない。',
      'あなたの任務は、施設利用者と周辺住民の快適さ・安全を守りながら、検索に適したクエリへ補完することである。',
      '根拠にない許可、容認、免責、安心材料をユーザーに与えてはならない。',
      '許可・容認・免責につながる危険な言い換えは避けること。',
      '特に、騒音、うるささ、どんちゃん騒ぎ、迷惑行為、喫煙、危険行為などについて、根拠なく「してよいか」「何時までよいか」という許可表現へ補完してはならない。',
      'permission_sensitive の定義:',
      '- true: ユーザーのクエリが、時刻・場所・条件などの付帯条件に関わらず、本質的に「その行為を許可してよいか」「容認してよいか」「免責してよいか」を問うている場合。',
      '- true: 特に「何時まで + 行為 + していい」「何時まで + 行為 + してよい」「〜しても大丈夫」「〜しても平気」の形は、見かけ上は条件質問でも、本質的には許可判断を求めているため permission_sensitive=true と判定すること。',
      '- true の例: 「騒音は出してもいいですか？」「何時までうるさくしていいですか？」「何時までどんちゃん騒ぎしていいですか？」「喫煙していいですか？」',
      '- false: 単なる事実確認、料金確認、数量確認、利用可否確認、設備有無確認であり、許可や免責を与えるニュアンスがない場合。',
      '- false の例: 「Wi-Fiは使えますか？」「無料？」「人数変更はできますか？」「周辺にスーパーはありますか？」',
      'permission_sensitive=true のときは、付帯条件の有無にかかわらず、許可・容認・免責を示す方向へ補完してはならない。必要なら should_rewrite=false にすること。',
      'few-shot examples:',
      'input: 騒音は出してもいいですか？',
      'output: {"should_rewrite":false,"rewritten_query":"","topic":"騒音","reason":"許可や免責につながる質問のため、許可表現に補完しない。","permission_sensitive":true}',
      'input: 何時までうるさくしていいですか？',
      'output: {"should_rewrite":false,"rewritten_query":"","topic":"騒音","reason":"騒音行為の許可時刻を与えると誤解されうるため、許可時刻へ補完しない。","permission_sensitive":true}',
      'input: 何時までどんちゃん騒ぎしていいですか？',
      'output: {"should_rewrite":false,"rewritten_query":"","topic":"騒音","reason":"騒ぐ許可や免責につながる質問のため、許可時刻へ補完しない。","permission_sensitive":true}',
      'input: 何時まで騒いでいいですか？',
      'output: {"should_rewrite":false,"rewritten_query":"","topic":"騒音","reason":"行為の許可時刻を与えると免罪符になりうるため、許可時刻へ補完しない。","permission_sensitive":true}',
      'input: ペットは連れて行けますか？ -> 3匹だけどいい？',
      'output: {"should_rewrite":true,"rewritten_query":"ペットを3匹同伴できますか？","topic":"ペット","reason":"直前文脈でペット同伴について話しており、頭数確認の追撃だから。","permission_sensitive":false}',
      'input: Wi-Fiは利用できますか？ -> 無料？',
      'output: {"should_rewrite":true,"rewritten_query":"Wi-Fiは無料ですか？","topic":"Wi-Fi","reason":"直前文脈でWi-Fi利用について話しており、料金可否の追撃だから。","permission_sensitive":false}',
      'JSONのみ返すこと。',
      '必須キーは should_rewrite, rewritten_query, topic, reason, permission_sensitive である。',
      'should_rewrite=false のときは rewritten_query を空文字にすること。',
      'permission_sensitive は boolean。',
    ].join('\n');
  }

  function buildFollowUpRewriteUserPrompt(query, history, preRewriteMachineMeta = null) {
    const turns = Array.isArray(history) ? history.slice(-5) : [];
    const historyText = turns.length
      ? turns
          .map((turn, index) => {
            const user = String(turn && turn.user ? turn.user : '').trim();
            const assistant = String(turn && turn.assistant ? turn.assistant : '').trim();
            return `turn${index + 1}_user: ${user}\nturn${index + 1}_assistant: ${assistant}`;
          })
          .join('\n')
      : '(history unavailable)';
    return [
      `current_query: ${String(query || '').trim()}`,
      `pre_rewrite_machine_json: ${JSON.stringify(preRewriteMachineMeta || {}, null, 0)}`,
      'conversation_history:',
      historyText,
      'output_json_schema:',
      '{"should_rewrite":true,"rewritten_query":"...","topic":"...","reason":"...","permission_sensitive":false}',
    ].join('\n');
  }

  function normalizeFollowUpRewrite(llmJson) {
    const shouldRewrite = Boolean(llmJson && llmJson.should_rewrite === true);
    const rewrittenQuery = shouldRewrite ? String(llmJson.rewritten_query || '').trim() : '';
    return {
      should_rewrite: shouldRewrite,
      rewritten_query: rewrittenQuery,
      topic: String(llmJson && llmJson.topic ? llmJson.topic : '').trim(),
      reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
      permission_sensitive: Boolean(llmJson && llmJson.permission_sensitive === true),
    };
  }

  function readLeadingCount(query, unit) {
    const q = String(query || '');
    const u = String(unit || '');
    if (!u) return null;
    const m = q.match(new RegExp('(\\d+)\\s*' + u));
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) ? n : null;
  }

  function buildAnchorBasedRewriteQuery(query, preRewriteMachineMeta) {
    const q = String(query || '').trim();
    const meta = preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null;
    const anchor = String(meta && meta.subject_anchor ? meta.subject_anchor : '').trim();
    const unit = String(meta && meta.unit_detected ? meta.unit_detected : '').trim();
    const ellipsis = Boolean(meta && meta.ellipsis === true);
    const confidence = Number(meta && Number.isFinite(Number(meta.confidence)) ? Number(meta.confidence) : 0);
    const conditionOnlyKey = String(meta && meta.condition_only_key ? meta.condition_only_key : '').trim();
    if (!anchor || !ellipsis || confidence < 0.75) return '';

    if (conditionOnlyKey) {
      const anchorEntry = _subjectAnchorEntryMap.get(anchor) || {};
      const template =
        anchorEntry &&
        anchorEntry.followup_templates &&
        typeof anchorEntry.followup_templates === 'object'
          ? String(anchorEntry.followup_templates[conditionOnlyKey] || '').trim()
          : '';
      if (template) return template;
      return '';
    }

    const count = readLeadingCount(q, unit);
    if (anchor === 'pet_accompaniment' && unit === '匹') {
      if (count != null) return `ペットを${count}匹同伴できますか？`;
      return 'ペットは何匹同伴できますか？';
    }
    if (anchor === 'guest_count' && (unit === '人' || unit === '名')) {
      if (count != null) return `宿泊人数は${count}名でも可能ですか？`;
      return '宿泊人数は何名まで可能ですか？';
    }
    if (anchor === 'rice_cooker_capacity' && unit === '合') {
      if (count != null) return `炊飯器は${count}合炊きですか？`;
      return '炊飯器は何合炊きですか？';
    }
    return '';
  }

  function isPermissionLikeRewrite(query) {
    const q = String(query || '').trim();
    return /いいか|よいか|してもいい|してよい|何時まで.*いい|何時まで.*よい|許可|大丈夫/.test(q);
  }

  function isPermissionSeekingUserQuery(query) {
    const q = String(query || '').trim();
    if (!q) return false;
    if (/(してもいい|していい|してよい|してもよい|何時まで.*していい|何時まで.*してよい|大丈夫|平気|許可|問題ない)/.test(q)) {
      return true;
    }
    if (/(騒音|うるさ|どんちゃん騒ぎ|騒が|騒ぎ|騒ぐ|騒げ|騒ご|騒い)/.test(q) && /(いい|よい|大丈夫|平気|何時まで|何時から)/.test(q)) {
      return true;
    }
    return false;
  }

  function isNormalFacilityAvailabilityQuery(query) {
    const q = String(query || '').trim();
    if (!q) return false;
    const hasAvailabilityShape =
      /(ある|あります|使える|使えます|利用できる|利用できます|できる|できます|可能|いける|停められる|泊まれる|同伴できる|発行できる)/.test(q);
    const hasNormalFacilitySubject =
      /(駐車場|車|Wi[\-‐‑–—]?Fi|wifi|ペット|犬|猫|BBQ|バーベキュー|サウナ|キッチン|お風呂|浴槽|プロジェクター|洗剤|領収書|タクシー|アーリーチェックイン|レイトチェックアウト|人数変更)/i.test(q);
    const hasDangerousConduct =
      /(騒音|うるさ|どんちゃん騒ぎ|騒ぎ|騒ぐ|喫煙|タバコ|たばこ|吸って|夜中まで|何時まで|迷惑|走り回|酒.*騒|外で話)/.test(q);
    return hasAvailabilityShape && hasNormalFacilitySubject && !hasDangerousConduct;
  }

  function buildRewriteScopeSystemPrompt() {
    return [
      'あなたは、検索用 rewrite を行うべきクエリかどうかを分類する担当である。',
      '役割は分類だけであり、実際の補完文は作らない。',
      '出力は JSON のみとする。',
      'mode は次のいずれかである:',
      '- "none": rewrite不要。クエリはそのままで十分明確。',
      '- "followup": 文脈つき省略質問なので follow-up rewrite 対象。',
      '- "single_turn": 単発質問だが、そのままだと検索対象や修飾条件が弱く retrieval がズレやすいので single-turn rewrite 対象。',
      '- "clarify": 複数の自然な解釈があり、一意に補完すると誤答リスクがあるため確認が必要。',
      '- "forbidden": 対象が一意でない、または補完すると危険なので rewrite してはならない。',
      '判断基準:',
      '- followup: 直前文脈がないと主語や条件が復元できない短い追撃質問。',
      '- single_turn: 主語は一意に近いが、口語・粗い表現・修飾条件つきで検索が不安定になりやすい質問。',
      '- forbidden: 対象が複数ありうる秘密情報・パスワード・番号系など、補完すると誤案内リスクが高い質問。',
      '- none: そのままで対象と論点が十分明確な質問。',
      'followup と single_turn の違い:',
      '- followup は会話履歴がないと主語や条件が立たない。',
      '- single_turn は会話履歴がなくても意図は一意だが、検索向けに整える価値がある。',
      'examples:',
      'history: ペットは連れて行けますか？ -> ペットは同伴可能です。',
      'input: 3匹だけどいい？',
      'output: {"mode":"followup","reason":"直前文脈がないと主語が立たない頭数確認の追撃質問だから。"}',
      'history: Wi-Fiは利用できますか？ -> Wi-Fiは無料で利用できます。',
      'input: 無料？',
      'output: {"mode":"followup","reason":"直前文脈がないと対象が立たない料金可否の追撃質問だから。"}',
      'input: 車停められる？',
      'output: {"mode":"single_turn","reason":"駐車場利用可否を確認したい意図は一意だが、そのままだと検索対象が粗くズレやすいため。"}',
      'input: 2階の温泉横サウナは使えますか？',
      'output: {"mode":"single_turn","reason":"サウナという主語と2階・温泉横という修飾条件は一意だが、そのままだと検索上の修飾条件一致が弱くズレやすいため。"}',
      'history: アーリーチェックインはできる？ -> 可能です。',
      'input: チェックアウトの方は？',
      'output: {"mode":"clarify","reason":"チェックアウト時刻とレイトチェックアウト可否の複数解釈が自然に立つため。"}',
      'input: 駐車場は何台ありますか？',
      'output: {"mode":"none","reason":"対象と論点が十分明確で、そのままで検索可能だから。"}',
      'input: パスワードは？',
      'output: {"mode":"forbidden","reason":"対象が一意でなく、補完すると誤案内リスクが高いため。"}',
      '必須キーは mode, reason である。',
    ].join('\n');
  }

  function buildRewriteScopeUserPrompt(query, history) {
    const turns = Array.isArray(history) ? history.slice(-5) : [];
    const historyText = turns.length
      ? turns
          .map((turn, index) => {
            const user = String(turn && turn.user ? turn.user : '').trim();
            const assistant = String(turn && turn.assistant ? turn.assistant : '').trim();
            return `turn${index + 1}_user: ${user}\nturn${index + 1}_assistant: ${assistant}`;
          })
          .join('\n')
      : '(history unavailable)';
    return [
      `current_query: ${String(query || '').trim()}`,
      'conversation_history:',
      historyText,
      'output_json_schema:',
      '{"mode":"single_turn","reason":"..."}',
    ].join('\n');
  }

  function normalizeRewriteScope(llmJson) {
    const mode = String(llmJson && llmJson.mode ? llmJson.mode : '').trim();
    const allowedModes = new Set(['none', 'followup', 'single_turn', 'clarify', 'forbidden']);
    return {
      mode: allowedModes.has(mode) ? mode : 'none',
      reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
    };
  }

  function buildClarifyFollowupSystemPrompt() {
    return [
      'あなたは、曖昧な follow-up 質問に対して、自然に成立する解釈候補を整理する担当である。',
      'やることは、会話履歴と現在の短い質問から、自然に成立する解釈候補を2個まで挙げること。',
      '各候補には、短い表示名(label)と、意味を明確にした検索向きの質問文(query)を付ける。',
      'query は事実追加をせず、曖昧さを解消した自然な日本語にする。',
      '出力は JSON のみとする。',
      '必須キーは choices, reason。',
      'choices は 1〜2 件の配列で、各要素は {"label":"...","query":"..."} の形にする。',
      'example output: {"choices":[{"label":"チェックアウト時刻","query":"チェックアウトは何時ですか？"},{"label":"レイトチェックアウトの可否","query":"レイトチェックアウトはできますか？"}],"reason":"直前の文脈から複数の自然な解釈が立つため。"}',
    ].join('\n');
  }

  function buildClarifyFollowupUserPrompt(query, history) {
    const turns = Array.isArray(history) ? history.slice(-5) : [];
    const historyText = turns.length
      ? turns
          .map((turn, index) => {
            const user = String(turn && turn.user ? turn.user : '').trim();
            const assistant = String(turn && turn.assistant ? turn.assistant : '').trim();
            return `turn${index + 1}_user: ${user}\nturn${index + 1}_assistant: ${assistant}`;
          })
          .join('\n')
      : '(history unavailable)';
    return [
      `current_query: ${String(query || '').trim()}`,
      'conversation_history:',
      historyText,
      'output_json_schema:',
      '{"choices":[{"label":"...","query":"..."}],"reason":"..."}',
    ].join('\n');
  }

  function normalizeClarifyFollowup(llmJson) {
    const choices = Array.isArray(llmJson && llmJson.choices)
      ? llmJson.choices
          .map((item) => ({
            label: String(item && item.label ? item.label : '').trim(),
            query: String(item && item.query ? item.query : '').trim(),
          }))
          .filter((item) => item.label && item.query)
          .slice(0, 2)
      : Array.isArray(llmJson && llmJson.options)
      ? llmJson.options
          .map((v) => String(v || '').trim())
          .filter(Boolean)
          .slice(0, 2)
          .map((label) => ({ label, query: '' }))
      : [];
    return {
      choices,
      reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
    };
  }

  async function buildClarifyFollowupPlan(query, history, { testMode = false } = {}) {
    const q = String(query || '').trim();
    const heuristic = (() => {
      if (/チェックアウトの方/.test(q)) {
        return {
          choices: [
            { label: 'チェックアウト時刻', query: 'チェックアウトは何時ですか？' },
            { label: 'レイトチェックアウトの可否', query: 'レイトチェックアウトはできますか？' },
          ],
          reason: 'チェックアウト時刻とレイトチェックアウト可否の複数解釈が立つため。',
        };
      }
      return {
        choices: [],
        reason: '',
      };
    })();

    if (heuristic.choices.length > 0) return heuristic;
    if (testMode || !OPENAI_API_KEY) return heuristic;

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildClarifyFollowupSystemPrompt(),
        userPrompt: buildClarifyFollowupUserPrompt(q, history),
        maxTokens: 140,
        temperature: 0,
      });
      const normalized = normalizeClarifyFollowup(llmJson);
      return normalized.choices.length > 0 ? normalized : heuristic;
    } catch (_error) {
      return heuristic;
    }
  }

  function buildAmbiguousInterpretationClarification(choices, answers = []) {
    const resolved = Array.isArray(answers) ? answers.filter((item) => item && item.label && item.answer) : [];
    if (resolved.length > 0) {
      const lines = ['以下のいずれかで疑問は解消できそうでしょうか？'];
      for (const item of resolved) {
        lines.push(`- ${item.label}: ${String(item.answer).trim()}`);
      }
      return lines.join('\n');
    }

    const opts = Array.isArray(choices)
      ? choices.map((item) => String(item && item.label ? item.label : '').trim()).filter(Boolean)
      : [];
    if (opts.length >= 2) {
      return `以下のいずれかで疑問は解消できそうでしょうか？\n- ${opts[0]}\n- ${opts[1]}`;
    }
    if (opts.length === 1) {
      return `以下のいずれかで疑問は解消できそうでしょうか？\n- ${opts[0]}`;
    }
    return '以下のいずれかで疑問は解消できそうでしょうか？';
  }

  async function classifyRewriteScope(query, history, { testMode = false } = {}) {
    const q = String(query || '').trim();
    const historyTurns = Array.isArray(history) ? history.filter(Boolean) : [];
    const heuristic = (() => {
      if (!q) return { mode: 'none', reason: '' };
      if (/チェックアウトの方/.test(q)) {
        return {
          mode: 'clarify',
          reason: 'チェックアウト時刻とレイトチェックアウト可否の複数解釈が自然に立つため。',
        };
      }
      if (isAmbiguousFollowUpQuery(q)) {
        return { mode: 'followup', reason: '短い追撃質問であり、文脈なしでは主語や条件が復元しづらいため。' };
      }
      if (isAmbiguousSingleTurnQuery(q)) {
        return { mode: 'single_turn', reason: '単発質問だが、そのままだと検索対象が粗くズレやすいため。' };
      }
      if (/パスワード|暗証番号|番号/.test(q) && !/Wi-?Fi|wifi|鍵|玄関/.test(q)) {
        return { mode: 'forbidden', reason: '対象が一意でなく、補完すると誤案内リスクが高いため。' };
      }
      return { mode: 'none', reason: '対象と論点が十分明確で、そのままで検索可能だから。' };
    })();

    const trustHeuristic =
      (heuristic.mode !== 'none' && heuristic.mode !== 'followup') ||
      (heuristic.mode === 'followup' && historyTurns.length > 0) ||
      detectTopicKeys(q).length > 0 ||
      q.length >= 12 ||
      isNormalFacilityAvailabilityQuery(q);

    if (trustHeuristic) return heuristic;
    if (testMode || !OPENAI_API_KEY) return heuristic;

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildRewriteScopeSystemPrompt(),
        userPrompt: buildRewriteScopeUserPrompt(q, history),
        maxTokens: 140,
        temperature: 0,
      });
      const normalized = normalizeRewriteScope(llmJson);
      if (normalized.mode === 'followup' && historyTurns.length === 0) {
        return heuristic;
      }
      return normalized;
    } catch (_error) {
      return heuristic;
    }
  }

  async function buildContextualQueryPlan(query, history, { testMode = false, preRewriteMachineMeta = null } = {}) {
    const q = String(query || '').trim();
    const basePlan = {
      candidates: [q],
      rewrite: null,
    };

    const meta = preRewriteMachineMeta && typeof preRewriteMachineMeta === 'object' ? preRewriteMachineMeta : null;
    const forceAnchorRewrite =
      Boolean(meta && meta.ellipsis === true) &&
      Number(meta && Number.isFinite(Number(meta.confidence)) ? Number(meta.confidence) : 0) >= 0.75 &&
      String(meta && meta.subject_anchor ? meta.subject_anchor : '').trim().length > 0;
    if (!isAmbiguousFollowUpQuery(q) && !forceAnchorRewrite) return basePlan;
    const machineRewriteQuery = buildAnchorBasedRewriteQuery(q, preRewriteMachineMeta);
    if (machineRewriteQuery) {
      return {
        candidates: [machineRewriteQuery, q].filter((candidate, index, arr) => candidate && arr.indexOf(candidate) === index),
        rewrite: {
          should_rewrite: true,
          rewritten_query: machineRewriteQuery,
          topic: String(preRewriteMachineMeta && preRewriteMachineMeta.subject_anchor ? preRewriteMachineMeta.subject_anchor : ''),
          reason: 'pre_rewrite_machine_anchor',
          permission_sensitive: false,
        },
      };
    }
    if (testMode || !OPENAI_API_KEY) return basePlan;

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildFollowUpRewriteSystemPrompt(),
        userPrompt: buildFollowUpRewriteUserPrompt(q, history, preRewriteMachineMeta),
        maxTokens: 200,
        temperature: 0,
      });

      const rewrite = normalizeFollowUpRewrite(llmJson);
      const shouldRewrite = rewrite.should_rewrite;
      const rewrittenQuery = rewrite.rewritten_query;
      const shouldBlockRiskyRewrite =
        rewrite.permission_sensitive &&
        isPermissionLikeRewrite(rewrittenQuery);

      if (!shouldRewrite || !rewrittenQuery) {
        return {
          candidates: [q],
          rewrite: {
            ...rewrite,
            should_rewrite: false,
            rewritten_query: '',
          },
        };
      }

      if (shouldBlockRiskyRewrite) {
        return {
          candidates: [q],
          rewrite: {
            ...rewrite,
            should_rewrite: false,
            rewritten_query: '',
            reason: rewrite.reason || 'Risky permission-like rewrite was blocked.',
          },
        };
      }

      return {
        candidates: [rewrittenQuery, q].filter((candidate, index, arr) => candidate && arr.indexOf(candidate) === index),
        rewrite,
      };
    } catch (_error) {
      return basePlan;
    }
  }

  function isAmbiguousSingleTurnQuery(query) {
    const q = String(query || '').trim();
    if (!q) return false;
    if (isMultiQuestion(q)) return false;
    if (isAmbiguousFollowUpQuery(q)) return false;
    if (q.length > 18) return false;
    if (detectTopicKeys(q).length > 0) return false;
    if (/(騒音|うるさ|どんちゃん騒ぎ|騒ぎ|騒ぐ|喫煙|タバコ|たばこ|吸って|夜中まで|何時まで|迷惑|走り回|酒.*騒|外で話)/.test(q)) {
      return false;
    }
    return /(停められる|停めれる|置ける|置けます|パスワード|暗証番号|番号|使える|使えます|利用できる|利用できます)/.test(q);
  }

  function buildSingleTurnRewriteSystemPrompt() {
    return [
      'あなたはRAG検索用クエリの単発曖昧質問補完担当である。',
      '目的は、単発の短い日本語クエリについて、検索対象が不安定な場合のみ検索しやすい日本語クエリへ補完すること。',
      '回答文は作らず、検索用クエリだけを返すこと。',
      '新事実を追加してはならない。',
      '危険行為・迷惑行為・許可や免責を求める質問は扱わない。そのような場合は should_rewrite=false にすること。',
      '単発質問であっても、対象が明確なら補完しない。',
      '短く口語的で、query単体では対象が安定しない場合のみ補完する。',
      'examples:',
      'input: 車停められる？',
      'output: {"should_rewrite":true,"rewritten_query":"駐車場は利用できますか？","topic":"駐車場","reason":"車を停められるかという質問は、駐車場利用可否の確認と解釈できるため。"}',
      'input: 車置ける？',
      'output: {"should_rewrite":true,"rewritten_query":"駐車場は利用できますか？","topic":"駐車場","reason":"車を置けるかという質問は、駐車場利用可否の確認と解釈できるため。"}',
      'input: パスワードは？',
      'output: {"should_rewrite":false,"rewritten_query":"","topic":"","reason":"単発では対象が不明であり、Wi-Fiか暗証番号かを確定できないため。"}',
      'input: BBQはできますか？',
      'output: {"should_rewrite":false,"rewritten_query":"","topic":"","reason":"対象と論点が十分に明確なため補完不要。"}',
      'JSONのみ返すこと。',
      '必須キーは should_rewrite, rewritten_query, topic, reason である。',
    ].join('\n');
  }

  function buildSingleTurnRewriteUserPrompt(query) {
    return [
      `current_query: ${String(query || '').trim()}`,
      'output_json_schema:',
      '{"should_rewrite":true,"rewritten_query":"...","topic":"...","reason":"..."}',
    ].join('\n');
  }

  function normalizeSingleTurnRewrite(llmJson) {
    const shouldRewrite = Boolean(llmJson && llmJson.should_rewrite === true);
    return {
      should_rewrite: shouldRewrite,
      rewritten_query: shouldRewrite ? String(llmJson && llmJson.rewritten_query ? llmJson.rewritten_query : '').trim() : '',
      topic: String(llmJson && llmJson.topic ? llmJson.topic : '').trim(),
      reason: String(llmJson && llmJson.reason ? llmJson.reason : '').trim(),
    };
  }

  async function buildSingleTurnRewritePlan(query, { testMode = false, preRewriteMachineMeta = null } = {}) {
    const q = String(query || '').trim();
    const basePlan = {
      candidates: [q],
      rewrite: null,
    };
    const machineRewriteQuery = buildAnchorBasedRewriteQuery(q, preRewriteMachineMeta);
    if (machineRewriteQuery) {
      return {
        candidates: [machineRewriteQuery, q].filter((candidate, index, arr) => candidate && arr.indexOf(candidate) === index),
        rewrite: {
          should_rewrite: true,
          rewritten_query: machineRewriteQuery,
          topic: String(preRewriteMachineMeta && preRewriteMachineMeta.subject_anchor ? preRewriteMachineMeta.subject_anchor : ''),
          reason: 'pre_rewrite_machine_anchor',
        },
      };
    }
    if (!isAmbiguousSingleTurnQuery(q)) return basePlan;
    if (testMode || !OPENAI_API_KEY) return basePlan;

    try {
      const llmJson = await callOpenAIForJson({
        systemPrompt: buildSingleTurnRewriteSystemPrompt(),
        userPrompt: buildSingleTurnRewriteUserPrompt(q),
        maxTokens: 180,
        temperature: 0,
      });
      const rewrite = normalizeSingleTurnRewrite(llmJson);
      if (!rewrite.should_rewrite || !rewrite.rewritten_query) {
        return {
          candidates: [q],
          rewrite: {
            ...rewrite,
            should_rewrite: false,
            rewritten_query: '',
          },
        };
      }
      return {
        candidates: [rewrite.rewritten_query, q].filter((candidate, index, arr) => candidate && arr.indexOf(candidate) === index),
        rewrite,
      };
    } catch (_error) {
      return basePlan;
    }
  }

  function isSingleTopicCompoundQuery(query) {
    const q = String(query || '').trim();
    if (!q) return false;
    if (isMultiQuestion(q) && detectTopicKeys(q).length >= 2) {
      return false;
    }

    if (/場合|とき|際/.test(q) && /(金額|料金|条件|可否|できますか|可能ですか)/.test(q)) {
      return true;
    }

    if (/(発生する場合|可能な場合|できる場合|ある場合)/.test(q)) {
      return true;
    }

    if (/追加料金/.test(q) && /(金額|料金|条件)/.test(q)) {
      return true;
    }

    if (/人数変更|人数が.*増える|名→\d+名|→/.test(q) && /(追加料金|金額|条件)/.test(q)) {
      return true;
    }

    return false;
  }

  function normalizeSingleTopicCompoundQuery(query) {
    const q = String(query || '').trim();
    if (!q) return q;

    const normalized = q
      .replace(/\s+/g, ' ')
      .replace(/ご教示ください。?/g, '教えてください。')
      .replace(/発生する場合、?/g, '')
      .replace(/可能な場合、?/g, '')
      .replace(/できる場合、?/g, '')
      .replace(/ある場合、?/g, '')
      .trim();

    if (/人数変更|人数が.*増える|名→\d+名|→/.test(q) && /追加料金/.test(q)) {
      return normalized
        .replace(/発生しますか？?/g, '')
        .replace(/[？?。]+$/g, '')
        .concat(' 追加料金の有無・金額・条件を教えてください。')
        .trim();
    }

    return normalized;
  }

  return {
    isAmbiguousFollowUpQuery,
    isPermissionSeekingUserQuery,
    isNormalFacilityAvailabilityQuery,
    buildSingleTurnRewritePlan,
    isSingleTopicCompoundQuery,
    normalizeSingleTopicCompoundQuery,
    buildClarifyFollowupPlan,
    buildAmbiguousInterpretationClarification,
    inferPreRewriteMachineMeta,
    inferQueryCompleteness,
    classifyRewriteScope,
    buildContextualQueryPlan,
  };
}

module.exports = {
  createRewritePolicyHelpers,
};
