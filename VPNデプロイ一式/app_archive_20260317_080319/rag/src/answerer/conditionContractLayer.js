'use strict';

function createConditionContractLayerHelpers({ callOpenAIForJson }) {
  const SYSTEM_PROMPT = [
    'You are a Japanese hotel information extraction system.',
    'Analyze a user query and evidence text to detect conditional feasibility scenarios.',
    'A conditional scenario exists ONLY when the evidence explicitly states',
    'that the answer differs based on some condition',
    '(e.g., weather/roof, transport method, car type, floor/location).',
    '',
    'If a conditional scenario IS found, output JSON:',
    '{',
    '  "condition_found": true,',
    '  "basis_key": "<snake_case axis key, e.g. roof_presence, transport_method, vehicle_type>",',
    '  "basis_why": "<Japanese 1-sentence: why this condition determines the answer>",',
    '  "bridge_signals": ["<keyword1>", "<keyword2>"],',
    '  "branches": [',
    '    {"target": "<target name in Japanese>", "basis_label": "<condition state>", "accomplish": "<可|不可|要確認|<value>>"},',
    '    {"target": "<target name in Japanese>", "basis_label": "<condition state>", "accomplish": "<可|不可|要確認|<value>>"}',
    '  ]',
    '}',
    '',
    'If NO conditional scenario exists in evidence, output: {"condition_found": false}',
    '',
    'Rules:',
    '- ONLY output condition_found:true if evidence explicitly shows DIFFERENT outcomes per condition',
    '- branches MUST have 2 or more entries',
    '- accomplish values: 可, 不可, 要確認, or a specific value (e.g. "5台")',
    '- Return valid JSON only, no explanation text',
  ].join('\n');

  async function inferConditionContractWithLlm({ query, evidenceChunks, testMode }) {
    if (testMode) return null;
    const q = String(query || '').trim();
    if (!q) return null;
    const chunks = Array.isArray(evidenceChunks) ? evidenceChunks : [];
    if (chunks.length === 0) return null;
    const evidenceText = chunks
      .map((c) => String(c && c.text ? c.text : '').trim())
      .filter(Boolean)
      .join('\n---\n')
      .slice(0, 2000);
    if (!evidenceText) return null;
    const userPrompt = `query: ${q}\n\nevidence:\n${evidenceText}`;
    try {
      const json = await callOpenAIForJson({
        systemPrompt: SYSTEM_PROMPT,
        userPrompt,
        maxTokens: 400,
        temperature: 0,
      });
      if (!json || json.condition_found !== true) return null;
      const rawBranches = Array.isArray(json.branches) ? json.branches : [];
      const validBranches = rawBranches
        .map((b) => ({
          target: String(b && b.target ? b.target : '').trim(),
          basis: String(b && b.basis_label ? b.basis_label : '').trim(),
          accomplish: String(b && b.accomplish ? b.accomplish : '').trim(),
        }))
        .filter((b) => b.target && b.accomplish);
      if (validBranches.length < 2) return null;
      const basisKey = String(json.basis_key || '').trim() || 'condition';
      return {
        type: 'conditional_feasibility',
        required: true,
        basis: [
          {
            key: basisKey,
            why_it_matters: String(json.basis_why || '').trim(),
            bridge_signals: Array.isArray(json.bridge_signals)
              ? json.bridge_signals.map((s) => String(s || '').trim()).filter(Boolean)
              : [],
          },
        ],
        branches: validBranches,
        must_cover_all_branches: true,
      };
    } catch (_) {
      return null;
    }
  }

  return { inferConditionContractWithLlm };
}

module.exports = { createConditionContractLayerHelpers };
