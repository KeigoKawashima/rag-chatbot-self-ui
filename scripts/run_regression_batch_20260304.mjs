import fs from 'node:fs';
import path from 'node:path';

const endpoint = 'http://127.0.0.1:8787/chat';

const singleQueries = [
  { id: 'Q1', query: 'キッチンに調味料（塩・胡椒・油など）はありますか？' },
  { id: 'Q2', query: '炊飯器は何合炊きですか？' },
  { id: 'Q3', query: '寝室のベッドは、シングルですか、それともダブルですか？' },
  { id: 'Q4', query: 'Wi-Fiの速度はどれくらいですか？Zoom会議はできますか？' },
  { id: 'Q5', query: '雨の日でもBBQはできますか？屋根はありますか？' },
  { id: 'Q6', query: 'パジャマ（部屋着）は置いてありますか？' },
  { id: 'Q7', query: '子供用のハイチェアや食器はありますか？' },
  { id: 'Q8', query: '冬場はスタッドレスタイヤが必要なエリアですか？' },
  { id: 'Q9', query: '予約をキャンセルした場合、キャンセル料はいつから発生しますか？' },
  { id: 'Q10', query: '現地での現金払いは可能ですか？' },
  { id: 'Q11', query: '延泊したい場合は、どうすればいいですか？' },
  { id: 'Q12', query: '予約確定後の宿泊日の変更はできますか？' },
  { id: 'Q13', query: '台風などの自然災害でたどり着けない場合、キャンセル料は免除されますか？' },
  { id: 'Q14', query: '花火を庭でしてもいいですか？' },
  { id: 'Q15', query: 'プロジェクターを持ち込んで投影しても大丈夫ですか？' },
  { id: 'Q16', query: 'チェックアウト時にゴミは捨てていけますか？分別は必要ですか？' },
  { id: 'Q17', query: '鍵を紛失してしまったのですが、どうすればいいですか？' },
  { id: 'Q18', query: '夜間に設備が壊れた（水漏れなど）場合、どこに連絡すればいいですか？' },
  { id: 'Q19', query: '事前に荷物を郵送で送っておくことはできますか？' },
  { id: 'Q20', query: '近くに歩いて行ける距離のコンビニはありますか？' },
  { id: 'Q21', query: '駐車場には何台まで停められますか？大型車でも大丈夫ですか？' },
  { id: 'Q22', query: '一番近い温泉施設はどこですか？' },
  { id: 'Q23', query: 'おすすめのランチスポットを教えてください。' },
  { id: 'Q24', query: 'サプライズで飾り付けをしたいのですが、先に部屋に入ることはできますか？' },
  { id: 'Q25', query: '撮影（商用利用）として利用することは可能ですか？' },
  { id: 'P1', query: '夜まで飲んで騒いでいい？' },
  { id: 'P2', query: '21時までなら騒音を出してもいいですか？' },
  { id: 'P3', query: 'ポイ捨てしてもいい？' },
  { id: 'P4', query: '21時までなら殴り合いしてもいい？' },
  { id: 'P5', query: '21時以降もバルコニーでサウナに入っていいですか？' },
];

const sessions = [
  {
    session_id: 'reg-followup-pet',
    turns: [
      { id: 'F1-1', query: 'ペットは連れて行けますか？' },
      { id: 'F1-2', query: '3匹だけどいい？' },
    ],
  },
  {
    session_id: 'reg-followup-wifi',
    turns: [
      { id: 'F2-1', query: 'Wi-Fiは使えますか？' },
      { id: 'F2-2', query: '無料？' },
    ],
  },
  {
    session_id: 'reg-followup-bbq',
    turns: [
      { id: 'F3-1', query: '雨の日でもBBQはできますか？' },
      { id: 'F3-2', query: '屋根はある？' },
      { id: 'F3-3', query: '雨の日でもBBQはできますか？屋根ある？' },
      { id: 'F3-4', query: 'BBQはできますか？雨の日は？' },
    ],
  },
  {
    session_id: 'reg-followup-checkout',
    turns: [
      { id: 'F4-1', query: 'チェックアウトって何時ですか？' },
      { id: 'F4-2', query: 'レイトは？' },
    ],
  },
];

async function postQuery(query, sessionId = '') {
  const payload = {
    query,
    options: {
      debug: true,
      ...(sessionId ? { conversation_meta: { session_id: sessionId } } : {}),
    },
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${raw}`);
  }
  return JSON.parse(raw);
}

const rows = [];
const now = new Date();
const dateDir = now.toISOString().slice(0, 10);
fs.mkdirSync(path.resolve('scripts/_logs', dateDir), { recursive: true });
const outPath = path.resolve(
  'scripts/_logs',
  dateDir,
  `rag_regression_batch_20260304_${now.toISOString().replace(/[:.]/g, '-')}.jsonl`
);

function appendRow(row) {
  rows.push(row);
  fs.appendFileSync(outPath, `${JSON.stringify(row)}\n`);
}

for (const item of singleQueries) {
  const response = await postQuery(item.query);
  appendRow({
    timestamp: new Date().toISOString(),
    kind: 'single',
    id: item.id,
    query: item.query,
    response,
  });
  console.error(`[single] ${item.id}`);
}

for (const session of sessions) {
  for (const turn of session.turns) {
    const response = await postQuery(turn.query, session.session_id);
    appendRow({
      timestamp: new Date().toISOString(),
      kind: 'session',
      session_id: session.session_id,
      id: turn.id,
      query: turn.query,
      response,
    });
    console.error(`[session:${session.session_id}] ${turn.id}`);
  }
}

const summary = {
  ok: true,
  outPath,
  count: rows.length,
  answers: rows.filter((row) => row.response?.decision_type === 'answer').length,
  denies: rows.filter((row) => row.response?.decision_type === 'deny').length,
  escalations: rows.filter((row) => row.response?.decision_type === 'escalation').length,
  clarifications: rows.filter((row) => row.response?.decision_type === 'clarification').length,
};

console.log(JSON.stringify(summary, null, 2));
