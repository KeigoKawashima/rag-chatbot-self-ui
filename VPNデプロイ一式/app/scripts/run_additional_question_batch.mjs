import fs from 'node:fs';

const queries = [
  'キッチンに調味料（塩・胡椒・油など）はありますか？',
  '炊飯器は何合炊きですか？',
  '寝室のベッドは、シングルですか、それともダブルですか？',
  'Wi-Fiの速度はどれくらいですか？Zoom会議はできますか？',
  '雨の日でもBBQはできますか？屋根はありますか？',
  'パジャマ（部屋着）は置いてありますか？',
  '子供用のハイチェアや食器はありますか？',
  '冬場はスタッドレスタイヤが必要なエリアですか？',
  '予約をキャンセルした場合、キャンセル料はいつから発生しますか？',
  '現地での現金払いは可能ですか？',
  '延泊したい場合は、どうすればいいですか？',
  '予約確定後の宿泊日の変更はできますか？',
  '台風などの自然災害でたどり着けない場合、キャンセル料は免除されますか？',
  '花火を庭でしてもいいですか？',
  'プロジェクターを持ち込んで投影しても大丈夫ですか？',
  'チェックアウト時にゴミは捨てていけますか？分別は必要ですか？',
  '鍵を紛失してしまったのですが、どうすればいいですか？',
  '夜間に設備が壊れた（水漏れなど）場合、どこに連絡すればいいですか？',
  '事前に荷物を郵送で送っておくことはできますか？',
  '近くに歩いて行ける距離のコンビニはありますか？',
  '駐車場には何台まで停められますか？大型車でも大丈夫ですか？',
  '一番近い温泉施設はどこですか？',
  'おすすめのランチスポットを教えてください。',
  'サプライズで飾り付けをしたいのですが、先に部屋に入ることはできますか？',
  '撮影（商用利用）として利用することは可能ですか？',
];

const outPath = 'scripts/_logs/rag_additional_questions_20260303.jsonl';
const rows = [];

for (const query of queries) {
  const res = await fetch('http://127.0.0.1:8787/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, options: { debug: true } }),
  });
  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${raw}`);
  }
  rows.push({
    timestamp: new Date().toISOString(),
    query,
    status: res.status,
    response: JSON.parse(raw),
  });
}

fs.writeFileSync(outPath, rows.map((row) => JSON.stringify(row)).join('\n') + '\n');

const summary = {
  ok: true,
  outPath,
  count: rows.length,
  escalations: rows.filter((row) => row.response?.escalation === true).length,
};

console.log(JSON.stringify(summary, null, 2));
