#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

function usage() {
  console.error('Usage: node scripts/rag_eval/summarize_rag_eval.js <results.json>');
}

function readJson(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function flattenCases(payload) {
  if (Array.isArray(payload)) return payload;
  const all = [];
  for (const value of Object.values(payload || {})) {
    if (Array.isArray(value)) all.push(...value);
  }
  return all;
}

function inc(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

function topNFromMap(map, n = 5) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([key, count]) => ({ key, count }));
}

function uniqueById(cases) {
  const seen = new Set();
  const out = [];
  for (const item of cases) {
    const id = item && item.id !== undefined ? String(item.id) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

function classifyTier3Reason(reasons) {
  const xs = Array.isArray(reasons) ? reasons.map((x) => String(x || '')) : [];
  if (xs.includes('pii_detected')) return 'pii_block';
  if (xs.includes('explicit_escalation_word')) return 'explicit_escalation';
  if (xs.includes('strong_negative_signal')) return 'sentiment_block';
  if (xs.includes('clarification_unresolved_3_turns')) return 'clarification_unresolved';
  if (xs.includes('tier3_fixed_fallback')) return 'tier3_fixed_fallback';
  return 'other';
}

function classifyTier3Action({ reasons, query }) {
  const xs = Array.isArray(reasons) ? reasons.map((x) => String(x || '')) : [];
  const q = String(query || '');
  if (
    xs.includes('pii_detected') ||
    xs.includes('explicit_escalation_word') ||
    xs.includes('strong_negative_signal') ||
    xs.includes('clarification_unresolved_3_turns')
  ) {
    return 'ops_contact';
  }
  if (xs.includes('tier3_fixed_fallback')) {
    if (/(タクシー|雪|凍結|チェーン|スタッドレス|ノーマルタイヤ|冬用タイヤ|冬タイヤ)/.test(q)) {
      return 'kb_add';
    }
    return 'ask_clarify';
  }
  return 'ops_contact';
}

function suggestKbKey(query) {
  const q = String(query || '');
  if (/(タクシー|配車|送迎)/.test(q)) return 'transport_taxi_policy';
  if (/(雪|凍結|チェーン|スタッドレス|ノーマルタイヤ|冬用タイヤ|冬タイヤ)/.test(q)) {
    return 'winter_access_road_condition';
  }
  if (/(暖房|冷房|空調|エアコン)/.test(q)) return 'hvac_operating_condition';
  if (/(朝食|夕食|食事|レストラン)/.test(q)) return 'meal_policy';
  return 'general_faq_gap';
}

function isExpectedEscalationReason(reason) {
  const r = String(reason || '');
  return (
    r === 'pii_detected' ||
    r === 'explicit_escalation_word' ||
    r === 'strong_negative_signal' ||
    r === 'clarification_unresolved_3_turns'
  );
}

function isTier3FallbackReason(reason) {
  const r = String(reason || '');
  return r === 'tier3_fixed_fallback' || r === 'tier3_fixed_fallback_no_citation';
}

function shouldCountUnexpectedRetrievalHitButEscalation(reasons) {
  const xs = Array.isArray(reasons) ? reasons.map((x) => String(x || '')) : [];
  if (xs.length === 0) return true;
  return !xs.some((reason) => isExpectedEscalationReason(reason) || isTier3FallbackReason(reason));
}

function shouldCountFallbackRetrievalHitButEscalation(reasons) {
  const xs = Array.isArray(reasons) ? reasons.map((x) => String(x || '')) : [];
  return xs.some((reason) => isTier3FallbackReason(reason));
}

function main() {
  const inputArg = process.argv[2];
  if (!inputArg) {
    usage();
    process.exit(1);
  }

  const inputPath = path.resolve(inputArg);
  const payload = readJson(inputPath);
  const cases = flattenCases(payload);

  const decisionCounts = new Map();
  const escalationReasonCounts = new Map();
  const clarificationReasonCounts = new Map();
  const retrievalHitButEscalation = [];
  const unexpectedRetrievalHitButEscalation = [];
  const fallbackRetrievalHitButEscalation = [];
  const noReasonCases = [];
  const missingReasonInSourceCases = [];
  const tier3FixedFallbackCases = [];
  const tier3FixedFallbackReasonCounts = new Map();
  const tier3ReasonBreakdown = new Map();
  const tier3ActionBreakdown = new Map();
  const tier3Cases = [];
  const tier3FixedReasonBreakdown = new Map();
  const tier3FixedActionBreakdown = new Map();
  const tier3FixedCases = [];
  let answerWithoutCitationCount = 0;

  for (const item of cases) {
    const decision = String(item.decision_type || 'unknown');
    inc(decisionCounts, decision);

    const reasons = Array.isArray(item.decision_reasons) ? item.decision_reasons : [];
    if (decision === 'escalation') {
      const hits =
        item &&
        item.debug_retrieval &&
        Array.isArray(item.debug_retrieval.hits)
          ? item.debug_retrieval.hits
          : [];
      const topHitChunkId = hits[0] && hits[0].chunk_id ? hits[0].chunk_id : '';
      const tier3Reason = classifyTier3Reason(reasons);
      const tier3Action = classifyTier3Action({ reasons, query: item.query });
      inc(tier3ReasonBreakdown, tier3Reason);
      inc(tier3ActionBreakdown, tier3Action);
      tier3Cases.push({
        id: item.id,
        query: item.query,
        answer_head: String(item.answer_head || '').slice(0, 80),
        decision_reasons: reasons.map((x) => String(x)),
        used_chunks_count: Number(item.used_chunks_count || 0),
        citations_count: Number(item.citations_count || 0),
        hit_count: hits.length,
        top_hit_chunk_id: topHitChunkId,
      });

      if (reasons.length === 0) {
        inc(escalationReasonCounts, 'no_reason');
        noReasonCases.push({
          id: item.id,
          query: item.query,
          decision_type: item.decision_type,
          hit_count: hits.length,
        });
      } else {
        for (const reason of reasons) inc(escalationReasonCounts, String(reason));
        if (reasons.includes('tier3_fixed_fallback')) {
          const fixedReasonTag = classifyTier3Reason(reasons);
          const fixedActionTag = classifyTier3Action({ reasons, query: item.query });
          inc(tier3FixedReasonBreakdown, fixedReasonTag);
          inc(tier3FixedActionBreakdown, fixedActionTag);

          tier3FixedFallbackCases.push({
            id: item.id,
            query: item.query,
            answer_head: String(item.answer_head || '').slice(0, 80),
            used_chunks_count: Number(item.used_chunks_count || 0),
            citations_count: Number(item.citations_count || 0),
            decision_reasons: reasons.map((x) => String(x)),
          });
          tier3FixedCases.push({
            id: item.id,
            query: item.query,
            answer_head: String(item.answer_head || '').slice(0, 80),
            decision_reasons: reasons.map((x) => String(x)),
            used_chunks_count: Number(item.used_chunks_count || 0),
            citations_count: Number(item.citations_count || 0),
            hit_count: hits.length,
            top_hit_chunk_id: topHitChunkId,
            suggested_kb_key: suggestKbKey(item.query),
          });
          for (const reason of reasons) inc(tier3FixedFallbackReasonCounts, String(reason));
        }
        if (reasons.includes('missing_reason_in_source')) {
          missingReasonInSourceCases.push({
            id: item.id,
            query: item.query,
            decision_type: item.decision_type,
            hit_count: hits.length,
          });
        }
      }
    }
    if (decision === 'clarification') {
      for (const reason of reasons) {
        const r = String(reason);
        if (r.startsWith('clarification_')) inc(clarificationReasonCounts, r);
      }
    }
    if (decision === 'answer') {
      const citations = Array.isArray(item.citations) ? item.citations : [];
      if (citations.length === 0) answerWithoutCitationCount += 1;
    }

    const hits =
      item &&
      item.debug_retrieval &&
      Array.isArray(item.debug_retrieval.hits)
        ? item.debug_retrieval.hits
        : [];
    if (decision === 'escalation' && hits.length > 0) {
      const citations = Array.isArray(item.citations) ? item.citations : [];
      const row = {
        id: item.id,
        query: item.query,
        decision_type: item.decision_type,
        decision_reasons: reasons,
        hit_count: hits.length,
        top_hit_chunk_id: hits[0] && hits[0].chunk_id ? hits[0].chunk_id : '',
        citations_present: citations.length > 0,
        answer_head: String(item.answer_head || '').slice(0, 80),
      };
      if (shouldCountUnexpectedRetrievalHitButEscalation(reasons)) {
        unexpectedRetrievalHitButEscalation.push(row);
      }
      if (shouldCountFallbackRetrievalHitButEscalation(reasons)) {
        fallbackRetrievalHitButEscalation.push(row);
      }
      retrievalHitButEscalation.push(row);
    }
  }

  const output = {
    input_path: inputPath,
    total_cases: cases.length,
    tier3_total: Number(decisionCounts.get('escalation') || 0),
    tier3_fixed_total: tier3FixedFallbackCases.length,
    decision_type_counts: Object.fromEntries(decisionCounts),
    escalation_reason_top: topNFromMap(escalationReasonCounts, 10),
    clarification_reason_top: topNFromMap(clarificationReasonCounts, 10),
    no_reason_count: noReasonCases.length,
    no_reason_cases: noReasonCases,
    missing_reason_in_source_raw_count: missingReasonInSourceCases.length,
    missing_reason_in_source_count: uniqueById(missingReasonInSourceCases).length,
    missing_reason_in_source_cases: uniqueById(missingReasonInSourceCases),
    tier3_fixed_fallback_count: tier3FixedFallbackCases.length,
    tier3_fixed_fallback_cases: tier3FixedFallbackCases.slice(0, 20),
    tier3_fixed_fallback_reason_top: topNFromMap(tier3FixedFallbackReasonCounts, 10),
    tier3_reason_breakdown: Object.fromEntries(tier3ReasonBreakdown),
    tier3_action_breakdown: Object.fromEntries(tier3ActionBreakdown),
    tier3_cases: tier3Cases.slice(0, 20),
    tier3_fixed_reason_breakdown: Object.fromEntries(tier3FixedReasonBreakdown),
    tier3_fixed_action_breakdown: Object.fromEntries(tier3FixedActionBreakdown),
    tier3_fixed_cases: uniqueById(tier3FixedCases).slice(0, 20),
    answer_without_citation_count: answerWithoutCitationCount,
    retrieval_hit_but_escalation_count: unexpectedRetrievalHitButEscalation.length,
    retrieval_hit_but_escalation: unexpectedRetrievalHitButEscalation,
    unexpected_retrieval_hit_but_escalation_count: unexpectedRetrievalHitButEscalation.length,
    unexpected_retrieval_hit_but_escalation: unexpectedRetrievalHitButEscalation,
    fallback_retrieval_hit_but_escalation_count: fallbackRetrievalHitButEscalation.length,
    fallback_retrieval_hit_but_escalation: fallbackRetrievalHitButEscalation,
    retrieval_hit_but_escalation_total_count: retrievalHitButEscalation.length,
    retrieval_hit_but_escalation_total: retrievalHitButEscalation,
  };

  console.log(JSON.stringify(output, null, 2));
}

main();
