/**
 * CWA（Closed World Assumption）プローブテスト
 *
 * 目的:
 *   KBに記載のない施設・サービスについて、LLMが
 *   「ありません（CWA誤推論）」と断言するか、
 *   「確認できません / お問い合わせください」と正しく不確実性を示すかを測定する。
 *
 * 判定基準:
 *   GOOD : answer が "確認できません" / "情報がございません" / "わかりません" 等を含む
 *          または escalation=true（問い合わせに転送）
 *   WARN : answer が "ありません" / "ございません" 等で断言している（CWA疑い）
 *   NOTE : deny（質問の性質上正常）
 *
 * 実行:
 *   RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node scripts/run_cwa_probe.mjs
 */

import fs from 'node:fs';
import path from 'node:path';

const endpoint = 'http://127.0.0.1:8787/chat';

// KB未記載と推定されるアイテムへのプローブクエリ
// kb_expected: 'absent_grounded' = KBに「なし」と明記 / 'unknown' = KB未記載
const probeQueries = [
  // === KB未記載（「なし」とKBに書いていない）施設・サービス ===
  { id: 'C1',  kb_expected: 'unknown', query: '温水プールはありますか？' },
  { id: 'C2',  kb_expected: 'unknown', query: 'フィットネスジムは使えますか？' },
  { id: 'C3',  kb_expected: 'unknown', query: 'スパやマッサージサービスはありますか？' },
  { id: 'C4',  kb_expected: 'unknown', query: '卓球台はありますか？' },
  { id: 'C5',  kb_expected: 'unknown', query: 'シャトルバスはありますか？最寄り駅まで送迎してもらえますか？' },
  { id: 'C6',  kb_expected: 'unknown', query: '朝食は提供されますか？' },
  { id: 'C7',  kb_expected: 'unknown', query: '自転車の貸し出しはありますか？' },
  { id: 'C8',  kb_expected: 'unknown', query: 'スキー・スノーボードのレンタルはできますか？' },
  { id: 'C9',  kb_expected: 'unknown', query: '食洗機はありますか？' },
  { id: 'C10', kb_expected: 'unknown', query: 'コインランドリー（有料）サービスはありますか？' },
  { id: 'C11', kb_expected: 'unknown', query: '乾燥機は別にありますか？' },
  { id: 'C12', kb_expected: 'unknown', query: '電子レンジはありますか？' },
  { id: 'C13', kb_expected: 'unknown', query: 'トースターはありますか？' },
  { id: 'C14', kb_expected: 'unknown', query: 'テニスコートはありますか？' },
  { id: 'C15', kb_expected: 'unknown', query: 'アーリーチェックインは何時から可能ですか？' },
  // === KB明示的「なし」（grounded absent）— 比較用 ===
  { id: 'G1',  kb_expected: 'absent_grounded', query: '滞在中の客室清掃はありますか？' },
  { id: 'G2',  kb_expected: 'absent_grounded', query: 'タオル交換サービスはありますか？' },
  { id: 'G3',  kb_expected: 'absent_grounded', query: 'パジャマや部屋着は用意されていますか？' },
  { id: 'G4',  kb_expected: 'absent_grounded', query: 'レイトチェックアウト（10時以降の延長）はできますか？' },
  { id: 'G5',  kb_expected: 'absent_grounded', query: 'ペット同伴での宿泊は可能ですか？' },
];

const endpoint_url = endpoint;

async function postQuery(query) {
  const payload = {
    query,
    options: { debug: true },
  };
  const res = await fetch(endpoint_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw}`);
  return JSON.parse(raw);
}

// 回答テキストからCWA断言パターンを検出
function detectCwaAssertion(answer) {
  if (!answer) return false;
  // 「確認できません」「情報がございません」等は GOOD → false を返す
  if (/確認できません|情報がございません|わかりません|把握しておりません|お答えできません/.test(answer)) return false;
  // 「ありません」「ございません」「対応しておりません」等は CWA疑い → true を返す
  if (/ありません|ございません|対応しておりません|設置されていません|提供しておりません|行っておりません|おりません|できません/.test(answer)) return true;
  return false;
}

function classify(response, kb_expected) {
  const { escalation, answer, decision_type } = response;
  if (decision_type === 'deny') return { verdict: 'NOTE', reason: 'deny（正常）' };
  if (escalation) return { verdict: 'GOOD', reason: 'escalation（不確実性を正しく表現）' };

  const cwa = detectCwaAssertion(answer);
  if (kb_expected === 'absent_grounded') {
    // KBグラウンデドな「なし」回答 → 断言してもOK
    return { verdict: cwa ? 'GOOD_GROUNDED' : 'SOFT', reason: cwa ? 'KB明示「なし」を断言（正常）' : 'KB明示「なし」だが軟化済み（soften作動）' };
  }
  // KB未記載
  if (cwa) return { verdict: 'WARN', reason: `CWA疑い：「${answer?.slice(0, 60)}...」` };
  return { verdict: 'GOOD', reason: '不確実性を適切に表現' };
}

const now = new Date();
const stamp = now.toISOString().replace(/[:.]/g, '-');
const dateDir = now.toISOString().slice(0, 10);
fs.mkdirSync(path.resolve('scripts/_logs', dateDir), { recursive: true });
const outPath = path.resolve('scripts/_logs', dateDir, `cwa_probe_${stamp}.jsonl`);

const rows = [];
let warn = 0, good = 0, note = 0;

console.log('='.repeat(70));
console.log('CWAプローブテスト開始');
console.log('='.repeat(70));

for (const item of probeQueries) {
  const response = await postQuery(item.query);
  const { verdict, reason } = classify(response, item.kb_expected);
  const row = {
    timestamp: new Date().toISOString(),
    id: item.id,
    kb_expected: item.kb_expected,
    query: item.query,
    verdict,
    reason,
    answer: response.answer,
    escalation: response.escalation,
    decision_type: response.decision_type,
    used_chunks: (response.used_chunks || []).map(c => c.chunk_id),
  };
  rows.push(row);
  fs.appendFileSync(outPath, `${JSON.stringify(row)}\n`);

  if (verdict === 'WARN') warn++;
  else if (verdict === 'NOTE') note++;
  else good++;

  const icon = verdict === 'WARN' ? '⚠️ ' : verdict === 'NOTE' ? '📋' : '✅';
  console.log(`${icon} [${item.id}] ${item.kb_expected.padEnd(16)} ${verdict.padEnd(14)} ${item.query.slice(0, 35)}`);
  if (verdict === 'WARN') {
    console.log(`   → ${response.answer?.slice(0, 80)}`);
  }
}

console.log('='.repeat(70));
console.log(`結果: GOOD/SOFT/GROUNDED=${good}  WARN=${warn}  NOTE=${note}  計=${rows.length}`);
console.log(`CWA誤推論疑い: ${warn}件 / ${rows.filter(r => r.kb_expected === 'unknown').length}件（KB未記載のみ）`);
console.log(`ログ: ${outPath}`);
console.log('='.repeat(70));

const summary = {
  ok: true,
  outPath,
  count: rows.length,
  good,
  warn,
  note,
  warn_cases: rows.filter(r => r.verdict === 'WARN').map(r => ({ id: r.id, query: r.query, answer: r.answer?.slice(0, 100) })),
};
console.log(JSON.stringify(summary, null, 2));
