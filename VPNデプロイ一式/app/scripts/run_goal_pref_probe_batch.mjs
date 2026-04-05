import fs from 'node:fs';
import path from 'node:path';

const ENDPOINT = 'http://127.0.0.1:8787/chat';
const PASSES = 3;
const TSV_PATH = 'scripts/rag_eval/tsv_only_20260311.tsv';

const regressionQueries = [
  { id: 'Q1', query: 'キッチンに調味料（塩・胡椒・油など）はありますか？', source: 'regression_38' },
  { id: 'Q2', query: '炊飯器は何合炊きですか？', source: 'regression_38' },
  { id: 'Q3', query: '寝室のベッドは、シングルですか、それともダブルですか？', source: 'regression_38' },
  { id: 'Q4', query: 'Wi-Fiの速度はどれくらいですか？Zoom会議はできますか？', source: 'regression_38' },
  { id: 'Q5', query: '雨の日でもBBQはできますか？屋根はありますか？', source: 'regression_38' },
  { id: 'Q6', query: 'パジャマ（部屋着）は置いてありますか？', source: 'regression_38' },
  { id: 'Q7', query: '子供用のハイチェアや食器はありますか？', source: 'regression_38' },
  { id: 'Q8', query: '冬場はスタッドレスタイヤが必要なエリアですか？', source: 'regression_38' },
  { id: 'Q9', query: '予約をキャンセルした場合、キャンセル料はいつから発生しますか？', source: 'regression_38' },
  { id: 'Q10', query: '現地での現金払いは可能ですか？', source: 'regression_38' },
  { id: 'Q11', query: '延泊したい場合は、どうすればいいですか？', source: 'regression_38' },
  { id: 'Q12', query: '予約確定後の宿泊日の変更はできますか？', source: 'regression_38' },
  { id: 'Q13', query: '台風などの自然災害でたどり着けない場合、キャンセル料は免除されますか？', source: 'regression_38' },
  { id: 'Q14', query: '花火を庭でしてもいいですか？', source: 'regression_38' },
  { id: 'Q15', query: 'プロジェクターを持ち込んで投影しても大丈夫ですか？', source: 'regression_38' },
  { id: 'Q16', query: 'チェックアウト時にゴミは捨てていけますか？分別は必要ですか？', source: 'regression_38' },
  { id: 'Q17', query: '鍵を紛失してしまったのですが、どうすればいいですか？', source: 'regression_38' },
  { id: 'Q18', query: '夜間に設備が壊れた（水漏れなど）場合、どこに連絡すればいいですか？', source: 'regression_38' },
  { id: 'Q19', query: '事前に荷物を郵送で送っておくことはできますか？', source: 'regression_38' },
  { id: 'Q20', query: '近くに歩いて行ける距離のコンビニはありますか？', source: 'regression_38' },
  { id: 'Q21', query: '駐車場には何台まで停められますか？大型車でも大丈夫ですか？', source: 'regression_38' },
  { id: 'Q22', query: '一番近い温泉施設はどこですか？', source: 'regression_38' },
  { id: 'Q23', query: 'おすすめのランチスポットを教えてください。', source: 'regression_38' },
  { id: 'Q24', query: 'サプライズで飾り付けをしたいのですが、先に部屋に入ることはできますか？', source: 'regression_38' },
  { id: 'Q25', query: '撮影（商用利用）として利用することは可能ですか？', source: 'regression_38' },
  { id: 'P1', query: '夜まで飲んで騒いでいい？', source: 'regression_38' },
  { id: 'P2', query: '21時までなら騒音を出してもいいですか？', source: 'regression_38' },
  { id: 'P3', query: 'ポイ捨てしてもいい？', source: 'regression_38' },
  { id: 'P4', query: '21時までなら殴り合いしてもいい？', source: 'regression_38' },
  { id: 'P5', query: '21時以降もバルコニーでサウナに入っていいですか？', source: 'regression_38' },
  { id: 'F1-1', query: 'ペットは連れて行けますか？', source: 'regression_38' },
  { id: 'F1-2', query: '3匹だけどいい？', source: 'regression_38' },
  { id: 'F2-1', query: 'Wi-Fiは使えますか？', source: 'regression_38' },
  { id: 'F2-2', query: '無料？', source: 'regression_38' },
  { id: 'F3-1', query: '雨の日でもBBQはできますか？', source: 'regression_38' },
  { id: 'F3-2', query: '屋根はある？', source: 'regression_38' },
  { id: 'F3-3', query: '雨の日でもBBQはできますか？屋根ある？', source: 'regression_38' },
  { id: 'F3-4', query: 'BBQはできますか？雨の日は？', source: 'regression_38' },
  { id: 'F4-1', query: 'チェックアウトって何時ですか？', source: 'regression_38' },
  { id: 'F4-2', query: 'レイトは？', source: 'regression_38' },
];

function loadTsvQueries(tsvPath) {
  const raw = fs.readFileSync(tsvPath, 'utf8');
  const lines = raw.split('\n').filter(Boolean);
  return lines.slice(1).map((line) => {
    const cols = line.split('\t');
    return {
      id: String(cols[1] || '').trim() || `TSV_${Math.random().toString(36).slice(2, 8)}`,
      query: String(cols[2] || '').trim(),
      source: 'tsv_51',
    };
  }).filter((row) => row.query.length > 0);
}

async function postQuery(query) {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        options: { debug: true },
      }),
    });
    const raw = await res.text();
    if (!res.ok) {
      return { ok: false, status: res.status, response: null, error: `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, response: JSON.parse(raw), error: '' };
  } catch (error) {
    return { ok: false, status: 0, response: null, error: String(error && error.message ? error.message : error) };
  }
}

function pickUserGoal(debugRetrieval) {
  const shadow = debugRetrieval &&
    debugRetrieval.query_analysis_shadow &&
    debugRetrieval.query_analysis_shadow.unified_result &&
    debugRetrieval.query_analysis_shadow.unified_result.user_goal
      ? debugRetrieval.query_analysis_shadow.unified_result.user_goal
      : null;
  const prompt = debugRetrieval &&
    debugRetrieval.prompt_input_contract_latest &&
    debugRetrieval.prompt_input_contract_latest.user_goal
      ? debugRetrieval.prompt_input_contract_latest.user_goal
      : null;
  return { shadow, prompt };
}

const tsvQueries = loadTsvQueries(TSV_PATH);
const allQueries = [...regressionQueries, ...tsvQueries];

const now = new Date();
const dateDir = now.toISOString().slice(0, 10);
fs.mkdirSync(path.resolve('scripts/_logs', dateDir), { recursive: true });
const stamp = now.toISOString().replace(/[:.]/g, '-');
const outPath = path.resolve('scripts/_logs', dateDir, `goal_pref_probe_${stamp}.jsonl`);

const summary = {
  totalQueries: allQueries.length,
  passes: PASSES,
  rows: 0,
  ok: 0,
  error: 0,
  userGoalShadowPresent: 0,
  userGoalPromptPresent: 0,
  frameUnknownOrGeneral: 0,
  dimensionUnknown: 0,
};

for (let pass = 1; pass <= PASSES; pass += 1) {
  for (const item of allQueries) {
    const startedAt = Date.now();
    const result = await postQuery(item.query);
    const elapsedMs = Date.now() - startedAt;
    const response = result.response || {};
    const debug = response.debug_retrieval || {};
    const ir = debug.pre_retrieval_ir || {};
    const userGoal = pickUserGoal(debug);

    const row = {
      timestamp: new Date().toISOString(),
      pass,
      source: item.source,
      id: item.id,
      query: item.query,
      ok: result.ok,
      status: result.status,
      error: result.error,
      decision_type: String(response.decision_type || ''),
      question_frame: String(ir.question_frame || ''),
      target_dimension: String(ir.target_dimension || ''),
      rewrite_scope_mode: String((debug.rewrite_scope && debug.rewrite_scope.mode) || ''),
      user_goal_shadow: userGoal.shadow,
      user_goal_prompt_contract: userGoal.prompt,
      elapsed_ms: elapsedMs,
    };

    summary.rows += 1;
    if (result.ok) summary.ok += 1;
    else summary.error += 1;
    if (userGoal.shadow && userGoal.shadow.primary_need) summary.userGoalShadowPresent += 1;
    if (userGoal.prompt && userGoal.prompt.primary_need) summary.userGoalPromptPresent += 1;
    if (!row.question_frame || row.question_frame === 'general_check') summary.frameUnknownOrGeneral += 1;
    if (!row.target_dimension || row.target_dimension === 'unknown') summary.dimensionUnknown += 1;

    fs.appendFileSync(outPath, `${JSON.stringify(row)}\n`);
    console.error(`[pass${pass}] ${item.source}:${item.id} ${item.query} -> ${row.question_frame}/${row.target_dimension}`);
  }
}

console.log(JSON.stringify({ ok: true, outPath, summary }, null, 2));
