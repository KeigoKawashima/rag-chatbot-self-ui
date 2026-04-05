# Codex指示書 — TSV安定性テストランナー作成

## 変更の意図（1文で要約してから実装すること）
TSVテストセット51問を3周走らせて各クエリの回答安定性（stable/flaky）を計測し、KB整備優先度判断に使えるレポートを生成するスクリプトを新規作成する。

---

## 変更禁止項目
- 既存ファイルは一切変更しない
- 新規ファイル1件のみ作成: `scripts/run_tsv_stability_batch.mjs`
- ロジックの最適化は行わない（指定通りに実装すること）

## 確認必須項目
- スクリプトが構文エラーなく起動すること（サーバー起動前にimport確認程度でOK）
- 毎回の出力でgit diffを必ず出力（`--stat` と `--patch` 両方）

---

## ステップ1: `scripts/run_tsv_stability_batch.mjs` を新規作成する

### 仕様

**入力**:
- `scripts/rag_eval/tsv_only_20260311.tsv`（タブ区切り、ヘッダー行あり）
- カラム順: `source`, `id`, `query`, `tsv_acc`, `tsv_prio`, `tsv_note`

**処理**:
1. TSVを読み込み、51行（ヘッダー除く）をパース
2. **Pass 1 → Pass 2 → Pass 3** の順に、各パスで51問を全件クエリ（パスをまたいだ後に次のパスへ移る。1問ずつ3回ではない）
3. 各クエリは `http://127.0.0.1:8787/chat` に POST（`{ query, options: { debug: false } }`）
4. レスポンスから `decision_type` を取得（`response.decision_type`、文字列）
5. クエリ単位で3パス分の `decision_type` を保持

**安定性判定**（クエリ単位）:
- 3パスすべて同一の `decision_type` → `stable`、`stable_decision` = そのdecision_type
- 1つでも異なる → `flaky`、`stable_decision` = `null`

**出力1 — JSONLログ**:
- ファイルパス: `scripts/_logs/tsv_stability_TIMESTAMP.jsonl`
- TIMESTAMPは `new Date().toISOString().replace(/[:.]/g, '-')` と同一形式
- 各行: 1クエリ分のオブジェクト（フォーマットは下記）

```json
{
  "query": "朝ごはんはありますか",
  "tsv_acc": 3,
  "tsv_prio": 0,
  "tsv_note": "問題なし",
  "pass_results": [
    {"pass": 1, "decision_type": "escalation"},
    {"pass": 2, "decision_type": "escalation"},
    {"pass": 3, "decision_type": "escalation"}
  ],
  "stability": "stable",
  "stable_decision": "escalation"
}
```

**出力2 — コンソールsummary**（`console.log` で出力、最後にまとめて出力）:
```
=== TSV Stability Report ===
Total: 51
stable_answer:       N
stable_deny:         N
stable_escalation:   N
stable_clarification:N
flaky:               N

--- Flaky Queries ---
[prio=3] 駐車場の有無と台数制限はありますか？  (pass results: answer/escalation/answer)
...

--- High Priority Failures (tsv_prio >= 2, not stable_answer) ---
[acc=0, prio=3] 駐車場の有無と台数制限はありますか？  → flaky
[acc=1, prio=3] 最大何名まで宿泊可能ですか？  → stable_escalation
...
```

**進捗表示**: 各クエリ処理後に `console.error` で `[pass1] 朝ごはんはありますか → escalation` のように出力

**エラーハンドリング**:
- HTTP non-200 → そのクエリの `decision_type` を `"error"` として記録し処理継続（throwしない）
- JSON parse失敗 → `"error"` として記録し処理継続

**終了コード**: 常に 0（CI gateではなく分析ツール）

---

### 実装コード（以下を一字一句正確に実装すること。最適化禁止）

```js
import fs from 'node:fs';
import path from 'node:path';

const TSV_PATH = 'scripts/rag_eval/tsv_only_20260311.tsv';
const ENDPOINT = 'http://127.0.0.1:8787/chat';
const PASSES = 3;

// --- TSV parse ---
const tsvRaw = fs.readFileSync(TSV_PATH, 'utf8');
const tsvLines = tsvRaw.split('\n').filter(Boolean);
const tsvHeader = tsvLines[0].split('\t'); // source, id, query, tsv_acc, tsv_prio, tsv_note
const tsvRows = tsvLines.slice(1).map((line) => {
  const cols = line.split('\t');
  return {
    source: cols[0] || '',
    id: cols[1] || '',
    query: cols[2] || '',
    tsv_acc: Number(cols[3] ?? 0),
    tsv_prio: Number(cols[4] ?? 0),
    tsv_note: cols[5] || '',
  };
}).filter((row) => row.query.trim().length > 0);

// --- per-query result accumulator ---
// Map: query -> { meta, passResults: [] }
const accumulator = new Map();
for (const row of tsvRows) {
  accumulator.set(row.query, {
    meta: { tsv_acc: row.tsv_acc, tsv_prio: row.tsv_prio, tsv_note: row.tsv_note },
    passResults: [],
  });
}

// --- fetch helper ---
async function postQuery(query) {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, options: { debug: false } }),
    });
    const raw = await res.text();
    if (!res.ok) return 'error';
    const json = JSON.parse(raw);
    return String(json.decision_type || 'error');
  } catch (_e) {
    return 'error';
  }
}

// --- 3 passes ---
fs.mkdirSync(path.resolve('scripts/_logs'), { recursive: true });
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const outPath = path.resolve('scripts/_logs', `tsv_stability_${timestamp}.jsonl`);

for (let pass = 1; pass <= PASSES; pass++) {
  for (const row of tsvRows) {
    const decision_type = await postQuery(row.query);
    accumulator.get(row.query).passResults.push({ pass, decision_type });
    console.error(`[pass${pass}] ${row.query} → ${decision_type}`);
  }
}

// --- compute stability & write JSONL ---
const outputRows = [];
for (const row of tsvRows) {
  const entry = accumulator.get(row.query);
  const decisions = entry.passResults.map((r) => r.decision_type);
  const allSame = decisions.every((d) => d === decisions[0]);
  const stability = allSame ? 'stable' : 'flaky';
  const stable_decision = allSame ? decisions[0] : null;
  const outputRow = {
    query: row.query,
    tsv_acc: entry.meta.tsv_acc,
    tsv_prio: entry.meta.tsv_prio,
    tsv_note: entry.meta.tsv_note,
    pass_results: entry.passResults,
    stability,
    stable_decision,
  };
  outputRows.push(outputRow);
  fs.appendFileSync(outPath, `${JSON.stringify(outputRow)}\n`);
}

// --- summary ---
const stableAnswer       = outputRows.filter((r) => r.stability === 'stable' && r.stable_decision === 'answer').length;
const stableDeny         = outputRows.filter((r) => r.stability === 'stable' && r.stable_decision === 'deny').length;
const stableEscalation   = outputRows.filter((r) => r.stability === 'stable' && r.stable_decision === 'escalation').length;
const stableClarification= outputRows.filter((r) => r.stability === 'stable' && r.stable_decision === 'clarification').length;
const flakyRows          = outputRows.filter((r) => r.stability === 'flaky');
const highPrioProblems   = outputRows.filter((r) => r.tsv_prio >= 2 && r.stable_decision !== 'answer');

console.log('');
console.log('=== TSV Stability Report ===');
console.log(`Total: ${outputRows.length}`);
console.log(`stable_answer:        ${stableAnswer}`);
console.log(`stable_deny:          ${stableDeny}`);
console.log(`stable_escalation:    ${stableEscalation}`);
console.log(`stable_clarification: ${stableClarification}`);
console.log(`flaky:                ${flakyRows.length}`);
console.log(`log: ${outPath}`);

if (flakyRows.length > 0) {
  console.log('');
  console.log('--- Flaky Queries ---');
  for (const r of flakyRows) {
    const passStr = r.pass_results.map((p) => p.decision_type).join('/');
    console.log(`[prio=${r.tsv_prio}] ${r.query}  (${passStr})`);
  }
}

if (highPrioProblems.length > 0) {
  console.log('');
  console.log('--- High Priority Failures (tsv_prio >= 2, not stable_answer) ---');
  for (const r of highPrioProblems) {
    const label = r.stability === 'flaky'
      ? 'flaky'
      : `stable_${r.stable_decision}`;
    console.log(`[acc=${r.tsv_acc}, prio=${r.tsv_prio}] ${r.query}  → ${label}`);
  }
}
```

---

## ステップ2: git diff を出力する

```bash
git diff --stat
git diff
```

---

## エッジケース・確認事項

1. **TSVの空行**: `filter(Boolean)` と `row.query.trim().length > 0` で除外済み。
2. **タブ区切りの列数ずれ**: `cols[N] ?? 0` / `|| ''` でデフォルト値を保証。
3. **サーバーが起動していない場合**: `postQuery` が `'error'` を返し処理継続。全問 `"error"` になるがスクリプトはクラッシュしない。
4. **3パスの順序**: 1問を3回ではなく「全51問 × 3周」の順で実行すること（ホットキャッシュ回避）。コードは `for pass` の外側ループが正しく実装されている。
5. **decision_type 未定義**: `String(json.decision_type || 'error')` でフォールバック。
6. **_logsディレクトリ**: `mkdirSync` で事前作成済み。
