#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_PATH = path.resolve('scripts/_logs/rag_chat.jsonl');
const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_PATH;

function safeParse(line) {
  try {
    return JSON.parse(line);
  } catch (_) {
    return null;
  }
}

function inc(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

function topN(map, n = 10) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([key, count]) => ({ key, count }));
}

function toBucket(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 'unknown';
  if (n <= 0) return '0';
  if (n === 1) return '1';
  if (n === 2) return '2';
  return '3+';
}

function main() {
  if (!fs.existsSync(inputPath)) {
    console.log(
      JSON.stringify(
        {
          input_path: inputPath,
          total: 0,
          decision_type_counts: {},
          clarification_streak_distribution: {},
          streak_reach_3_count: 0,
          top_clarification_reasons: [],
          top_escalation_reasons: [],
          same_fingerprint_repeat_count: 0,
        },
        null,
        2
      )
    );
    return;
  }

  const lines = fs.readFileSync(inputPath, 'utf8').split(/\r?\n/).filter(Boolean);
  const rows = lines.map(safeParse).filter(Boolean);

  const decisionCounts = new Map();
  const streakDist = new Map();
  const clarificationReasonCounts = new Map();
  const escalationReasonCounts = new Map();
  const fpCounts = new Map();
  let streakReach3 = 0;

  for (const row of rows) {
    const decision = String(row.decision_type || 'unknown');
    inc(decisionCounts, decision);

    const bucket = toBucket(row.clarification_streak_after);
    inc(streakDist, bucket);

    if (Number(row.clarification_streak_after) >= 3) {
      streakReach3 += 1;
    }

    const reasons = Array.isArray(row.decision_reasons) ? row.decision_reasons : [];
    if (decision === 'clarification') {
      for (const r of reasons) {
        const key = String(r);
        if (key.startsWith('clarification_')) inc(clarificationReasonCounts, key);
      }
    }
    if (decision === 'escalation') {
      for (const r of reasons) {
        inc(escalationReasonCounts, String(r));
      }
    }

    const fp = String(row.query_fingerprint || '');
    if (fp) inc(fpCounts, fp);
  }

  let repeatCount = 0;
  for (const count of fpCounts.values()) {
    if (count >= 2) repeatCount += 1;
  }

  const out = {
    input_path: inputPath,
    total: rows.length,
    decision_type_counts: Object.fromEntries(decisionCounts),
    clarification_streak_distribution: Object.fromEntries(streakDist),
    streak_reach_3_count: streakReach3,
    top_clarification_reasons: topN(clarificationReasonCounts),
    top_escalation_reasons: topN(escalationReasonCounts),
    same_fingerprint_repeat_count: repeatCount,
  };

  console.log(JSON.stringify(out, null, 2));
}

main();
