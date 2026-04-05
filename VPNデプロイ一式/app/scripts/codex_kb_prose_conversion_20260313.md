# Codex指示書: KB全チャンク自然文変換 + 商用利用チャンク追加

## 変更意図（1文）
HKN001GNSN.dataset.jsonl の全チャンクを仕様書形式から自然な日本語散文に変換し、LLMが体言止め・短文をverbatimコピーする問題を構造的に解消する。

---

## 厳守事項
- **変更禁止フィールド**: `chunk_id`, `source_chunk_id`, `title`, `section`, `keywords`, `tags`, `intents`, `replaces`, `source_file`, `schema_version`
- **変更対象フィールド**: `text` のみ
- **変換禁止**: 事実の追加・省略・改変。固有名詞・数値・URL・電話番号はそのまま保持
- **最適化禁止**: 指示にない変更はするな
- **各ステップ完了後にgit diff --stat を出力すること**

---

## ステップ1: chunkspec_editting.md に商用利用チャンクを追加

ファイル: `rag/data/processed/chunkspec_editting.md`

末尾（最終行の後）に以下を追記せよ：

```
────────────────────────────────────
HKN001GNSN-038 | 商用利用・撮影用途 | stay_rules

- 撮影・ロケ・取材などの商用利用での施設利用は可能
- 詳細についてはメールまたは公式LINEで問い合わせること
```

**確認**: ファイル末尾に上記が追記されていること。他の行は変更していないこと。

git diff --stat を出力せよ。

---

## ステップ2: Python変換スクリプトを作成・実行

以下の内容で `scripts/run_kb_prose_conversion_20260313.py` を作成し、実行せよ。

```python
#!/usr/bin/env python3
"""
KB全チャンク自然文変換 + 商用利用チャンク追加
実行: python3 scripts/run_kb_prose_conversion_20260313.py
"""
import json
import os
import sys
import time

JSONL_PATH = "rag/data/processed/HKN001GNSN.dataset.jsonl"

CONVERSION_SYSTEM_PROMPT = """あなたはホテル・宿泊施設KBのテキスト変換担当者です。
仕様書・箇条書き形式の日本語テキストを、宿泊施設として自然な日本語散文に変換してください。

【厳守ルール】
1. 事実・数値・固有名詞・URL・電話番号は一切変更禁止
2. 情報の追加・省略禁止（元テキストの内容をすべて盛り込むこと）
3. 体言止め・名詞止め→完全文（述語付き）に変換
4. 文体：「です・ます」調、丁寧語、宿泊施設として自然なトーン
5. 変換例:
   - 「○○あり。」→「○○をご用意しております。」
   - 「○○なし。」→「○○はご用意しておりません。」
   - 「○○禁止。」→「○○はお断りしております。」
   - 「○○可能。」→「○○いただけます。」
   - 「○○不可。」→「○○はできません。」
   - 「定員：20名。」→「最大20名様までご利用いただけます。」
   - 「上限5匹。」→「ペットは5匹まで同伴いただけます。」
6. 複数の短い行は意味のまとまりごとに自然に結合してよい（段落単位で）
7. 変換後テキストのみを返すこと（説明・コメント不要）
"""

def convert_chunk_text(chunk_id, title, text):
    """GPT-4o-miniでチャンクテキストを自然文に変換"""
    import openai
    client = openai.OpenAI(api_key=os.environ.get("OPENAI_API_KEY"))

    user_prompt = f"""チャンクID: {chunk_id}
タイトル: {title}

変換対象テキスト:
{text}"""

    for attempt in range(3):
        try:
            resp = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {"role": "system", "content": CONVERSION_SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0,
                max_tokens=1000,
            )
            result = resp.choices[0].message.content.strip()
            if not result:
                raise ValueError("Empty response")
            return result
        except Exception as e:
            if attempt < 2:
                print(f"  [WARN] attempt {attempt+1} failed: {e}, retrying...")
                time.sleep(2)
            else:
                raise RuntimeError(f"Conversion failed for {chunk_id}: {e}") from e


def main():
    # --- 1. JONSLを読み込む ---
    if not os.path.exists(JSONL_PATH):
        raise FileNotFoundError(f"Not found: {JSONL_PATH}")

    chunks = []
    with open(JSONL_PATH, "r", encoding="utf-8") as f:
        for i, line in enumerate(f):
            line = line.strip()
            if not line:
                continue
            try:
                chunks.append(json.loads(line))
            except json.JSONDecodeError as e:
                raise RuntimeError(f"Invalid JSONL at line {i+1}: {e}") from e

    original_count = len(chunks)
    print(f"Loaded {original_count} chunks from {JSONL_PATH}")

    # --- 2. 各チャンクのtextを変換（既に自然文のチャンクはスキップ可だが全件処理する） ---
    converted_chunks = []
    for i, chunk in enumerate(chunks):
        chunk_id = chunk.get("chunk_id", "")
        title = chunk.get("title", "")
        original_text = chunk.get("text", "")

        print(f"[{i+1}/{original_count}] Converting {chunk_id} ({title})...")
        new_text = convert_chunk_text(chunk_id, title, original_text)

        # textフィールドのみ差し替え、他フィールドは完全保持
        new_chunk = dict(chunk)
        new_chunk["text"] = new_text
        converted_chunks.append(new_chunk)
        print(f"  OK ({len(original_text)} -> {len(new_text)} chars)")

    # --- 3. 商用利用チャンク(038)を追加 ---
    new_chunk_038 = {
        "facility_id": "HKN001GNSN",
        "chunk_id": "HKN001GNSN-038",
        "title": "商用利用・撮影用途",
        "section": "stay_rules",
        "text": "撮影・ロケ・取材など商用利用での施設のご利用が可能です。詳細についてはメールまたは公式LINEにてお気軽にお問い合わせください。",
        "keywords": ["商用利用", "撮影", "ロケ", "取材"],
        "tags": [],
        "intents": [],
        "source_chunk_id": "HKN001GNSN-038",
        "replaces": [],
        "source_file": "chunkspec_editting.md",
        "schema_version": "v1"
    }
    converted_chunks.append(new_chunk_038)
    print(f"Added new chunk: HKN001GNSN-038 (商用利用・撮影用途)")

    # --- 4. 検証: 元チャンク数+1になっていること ---
    expected_count = original_count + 1
    actual_count = len(converted_chunks)
    if actual_count != expected_count:
        raise RuntimeError(
            f"Chunk count mismatch: expected {expected_count}, got {actual_count}"
        )

    # --- 5. JSONL書き込み ---
    with open(JSONL_PATH, "w", encoding="utf-8") as f:
        for chunk in converted_chunks:
            f.write(json.dumps(chunk, ensure_ascii=False) + "\n")

    print(f"\nWrote {actual_count} chunks to {JSONL_PATH}")
    print("Conversion complete.")
    return actual_count


if __name__ == "__main__":
    count = main()
    sys.exit(0)
```

**実行コマンド** (プロジェクトルートから):
```
cd /Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI && python3 scripts/run_kb_prose_conversion_20260313.py
```

**確認事項**:
- 終了コードが0であること
- "Wrote 40 chunks" と出力されること
- RuntimeError が発生していないこと

git diff --stat を出力せよ。

---

## ステップ3: インデックス再構築

プロジェクトルートで以下を実行せよ:
```
cd /Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI && node -e "
const { buildIndex } = require('./rag/src/retriever/indexBuilder.js');
buildIndex().then(r => {
  console.log('Index rebuilt:', JSON.stringify(r));
  process.exit(0);
}).catch(e => {
  console.error('buildIndex failed:', e.message);
  process.exit(1);
});
"
```

**確認事項**:
- 終了コードが0であること
- `records: 40` と出力されること（39→40に増加）
- `rag/index/HKN001GNSN.index.json` が更新されること

git diff --stat を出力せよ。

---

## ステップ4: 回帰テスト

```
cd /Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI && RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node scripts/run_regression_batch_20260304.mjs 2>&1 | tail -20
```

**合格基準**:
- answers ≥ 31, denies = 4, escalations ≤ 3, clarifications = 0
- Q25（撮影・商用利用）が answer になること（escalationではなくなること）

---

## ステップ5: 差分出力

```
git diff --stat
git diff -- rag/data/processed/HKN001GNSN.dataset.jsonl rag/data/processed/chunkspec_editting.md | head -200
```

（index.jsonのdiffは大きすぎるため除外）

---

## 完了報告フォーマット

```
## 完了報告

### 変更ファイル
- rag/data/processed/HKN001GNSN.dataset.jsonl: 39チャンク→40チャンク、全textフィールド自然文変換
- rag/data/processed/chunkspec_editting.md: HKN001GNSN-038追記
- rag/index/HKN001GNSN.index.json: 再構築（40 records）

### 回帰結果
answers: XX / denies: XX / escalations: XX / clarifications: XX
Q25結果: answer / escalation（どちらか）

### git diff --stat
（出力を貼り付け）
```
