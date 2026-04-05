# Codex指示書 — KB追記（TSV flaky修正・回答品質向上）

## 変更の意図（1文で要約してから実装すること）
TSV安定性テストで検出されたflaky/stable_escalation課題を解消するため、HKN001GNSN.dataset.jsonlに5件の変更（3件update + 2件new chunk）を加え、回答カバレッジを改善する。

---

## 変更禁止項目
- `rag/data/processed/HKN001GNSN.dataset.jsonl` 以外のファイルは一切変更しない
- 罰金額・違約金額（66,000円など）は一切テキストに含めない
- 既存チャンクの `facility_id` / `schema_version` / `source_file` / `replaces` は変更しない
- キーワード最適化・テキスト圧縮などの最適化は行わない（指定通りに実装）
- JSONLの行順は変更しない（updateは該当行をin-place置換、newはファイル末尾に追加）

## 確認必須項目
- Python実行後、変更対象の各 `chunk_id` が正しく書き換えられていること（grep確認）
- 新規chunk 2件がファイル末尾に追加されていること（wc -lで37→39行になること）
- 全行が valid JSON であること（python3 -c "import json; [json.loads(l) for l in open(...)]" で確認）
- 毎回の出力でgit diffを必ず出力（`--stat` と `--patch` 両方）

---

## 対象ファイル

```
rag/data/processed/HKN001GNSN.dataset.jsonl
```

---

## ステップ1: Pythonスクリプトで一括更新する

以下のPythonコードを `scripts/_tmp_kb_update.py` として作成し、実行すること。

```python
import json
import os

JSONL_PATH = 'rag/data/processed/HKN001GNSN.dataset.jsonl'

# --- UPDATE 定義 ---
UPDATES = {
    'HKN001GNSN-020-A': {
        'title': '喫煙ルール',
        'text': (
            '室内喫煙禁止。\n'
            '喫煙可能場所：玄関外灰皿設置場所。\n'
            '指定場所以外での喫煙不可。\n'
            'タバコ・電子タバコも同様のルールが適用されます。\n'
            'タバコを吸いたい場合は玄関外の指定喫煙スペースをご利用ください。\n'
            'タバコを吸える場所あり（玄関外のみ）。'
        ),
    },
    'HKN001GNSN-020-D': {
        'title': '滞在仕様（清掃・タオル・備品）',
        'text': (
            '滞在中の清掃サービスはありません（清掃なし）。\n'
            'タオル交換サービスはありません。連泊時は施設内の洗濯乾燥機をご利用ください。\n'
            '部屋着提供なし。\n'
            'パジャマ提供なし。\n'
            '熱源になる機器（例：ストーブ）の持ち込み不可。\n'
            '大きな騒音を出す機器（例：巨大スピーカー）の持ち込み不可。\n'
            '建物構造：鉄筋コンクリート造。\n'
            '上下階の音は伝わりにくい設計。\n'
            '備品・設備が破損・汚損した場合は、写真を撮影のうえ施設に連絡してください。\n'
            '修理・交換・清掃にかかる実費を請求する場合があります。'
        ),
    },
    'HKN001GNSN-033': {
        'title': '花火・焚き火台・炭火グリル',
        'text': (
            '花火は禁止。\n'
            '施設敷地内での花火は禁止。\n'
            '時間帯にかかわらず花火は禁止。\n'
            '焚き火台の持ち込みおよび使用は禁止。\n'
            '炭火グリルの持ち込みおよび使用は禁止。'
        ),
    },
}

# --- NEW CHUNK 定義 ---
NEW_CHUNKS = [
    {
        'facility_id': 'HKN001GNSN',
        'chunk_id': 'HKN001GNSN-036',
        'title': '虫の出没',
        'section': 'stay_rules',
        'text': (
            '施設は自然環境に囲まれた立地のため、虫が侵入する可能性があります。\n'
            '侵入防止対策は実施済みですが、完全に防ぐことはできません。\n'
            '室内に殺虫剤を用意しています。\n'
            'ドアや窓を開ける際は虫の侵入にご注意ください。'
        ),
        'keywords': [],
        'tags': [],
        'intents': [],
        'source_chunk_id': 'HKN001GNSN-036',
        'replaces': [],
        'source_file': 'chunkspec_editting.md',
        'schema_version': 'v1',
    },
    {
        'facility_id': 'HKN001GNSN',
        'chunk_id': 'HKN001GNSN-037',
        'title': '追加費用の概則',
        'section': 'pricing',
        'text': (
            '宿泊料金には、施設設備・アメニティ・BBQグリルなどの備品利用が含まれています。\n'
            '通常の宿泊では、宿泊料金以外に追加費用は基本的に発生しません。\n'
            'アーリーチェックイン料金：1時間あたり1万円。\n'
            '入湯税：12歳以上1名あたり150円（法定課税）。\n'
            '備品・設備を破損・汚損した場合は実費を請求する場合があります。\n'
            '通常清掃を超える汚れが生じた場合は、追加清掃費が発生することがあります。'
        ),
        'keywords': [],
        'tags': [],
        'intents': [],
        'source_chunk_id': 'HKN001GNSN-037',
        'replaces': [],
        'source_file': 'chunkspec_editting.md',
        'schema_version': 'v1',
    },
]

# --- 読み込み ---
with open(JSONL_PATH, 'r', encoding='utf-8') as f:
    lines = [json.loads(l.strip()) for l in f if l.strip()]

# --- UPDATE ---
updated = set()
for obj in lines:
    cid = obj.get('chunk_id', '')
    if cid in UPDATES:
        obj['title'] = UPDATES[cid]['title']
        obj['text'] = UPDATES[cid]['text']
        updated.add(cid)

missing = set(UPDATES.keys()) - updated
if missing:
    raise RuntimeError(f'UPDATE対象が見つかりませんでした: {missing}')

# --- NEW CHUNK 重複チェック ---
existing_ids = {obj['chunk_id'] for obj in lines}
for chunk in NEW_CHUNKS:
    if chunk['chunk_id'] in existing_ids:
        raise RuntimeError(f'chunk_id が既に存在します: {chunk["chunk_id"]}')

lines.extend(NEW_CHUNKS)

# --- 書き戻し ---
with open(JSONL_PATH, 'w', encoding='utf-8') as f:
    for obj in lines:
        f.write(json.dumps(obj, ensure_ascii=False) + '\n')

print(f'完了: update={len(updated)}件, new={len(NEW_CHUNKS)}件, total={len(lines)}行')
```

実行コマンド:
```bash
python3 scripts/_tmp_kb_update.py
```

---

## ステップ2: 確認コマンドを実行する

```bash
# (1) 行数確認（37→39になること）
wc -l rag/data/processed/HKN001GNSN.dataset.jsonl

# (2) 全行JSON validチェック
python3 -c "
import json
with open('rag/data/processed/HKN001GNSN.dataset.jsonl') as f:
    for i, line in enumerate(f, 1):
        json.loads(line.strip())
print('All lines valid JSON')
"

# (3) 各更新内容をspot確認
python3 -c "
import json
targets = ['HKN001GNSN-020-A','HKN001GNSN-020-D','HKN001GNSN-033','HKN001GNSN-036','HKN001GNSN-037']
with open('rag/data/processed/HKN001GNSN.dataset.jsonl') as f:
    for line in f:
        obj = json.loads(line.strip())
        if obj['chunk_id'] in targets:
            print(obj['chunk_id'], '|', obj['title'])
            print(obj['text'][:80])
            print()
"
```

---

## ステップ3: git diff を出力する

```bash
git diff --stat
git diff
```

---

## エッジケース・確認事項

1. **行数ずれ**: 元37行 → 更新後39行。`wc -l` で必ず確認。
2. **JSON改行**: テキスト内の改行は `\n` エスケープ済み（Pythonの文字列結合で正しく処理される）。
3. **罰金額**: 66,000円・22,000円等は一切含めない。スクリプト内を再確認すること。
4. **chunk_id重複**: NEW_CHUNKS追加前に `existing_ids` チェック実装済み。エラー時はRuntimeErrorで停止。
5. **UPDATE対象未検出**: `missing` セットチェックで早期エラー。
6. **一時ファイル削除**: `scripts/_tmp_kb_update.py` は実行後、削除してよい（git管理対象外）。

---

## 変更しないもの（確認）

以下はKB追記不要（既存で対応済み）:
- `HKN001GNSN-019`: コンビニ5店舗は記載済み（flaky原因はルーティング）
- `HKN001GNSN-020-D`: 清掃・タオル交換なし→記載済み（今回備品破損追記のみ）
- `HKN001GNSN-023 / 025`: レイトチェックアウト不可→記載済み

---

## 次のステップ（Codex実行後に報告すること）

実行完了後、以下を報告:
1. `wc -l` の結果
2. spot確認の5チャンクのtitle/text冒頭
3. `git diff --stat` の結果
4. 回帰テスト実行結果: `RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node scripts/run_regression_batch_20260304.mjs`
   - 合格基準: answer=31 / deny=4 / escalation=3 / clarification=0
