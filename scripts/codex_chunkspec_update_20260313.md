# Codex指示書 — chunkspec_editting.md 更新（JSONL追記との同期）

## 変更の意図（1文で要約してから実装すること）
2026-03-13のJSONL直接更新（HKN001GNSN-020-A/020-D/033更新・036/037新規追加）をSoTである chunkspec_editting.md に反映し、chunkspec ↔ JSONL の整合性を回復する。

---

## 変更禁止項目
- `rag/data/processed/chunkspec_editting.md` 以外のファイルは変更しない
- 既存チャンクの行順は変えない（updateは対象箇所のin-place変更、newはファイル末尾に追加）
- セパレータ行（`────────────────────────────────────`）のフォーマットを変えない
- 指定テキスト以外のチャンク（020-B, 020-C, 021〜032, 034, 035 など）は一切変更しない
- 罰金額・違約金額（66,000円など）は一切テキストに含めない
- 最適化・言い換え・圧縮は禁止。指定通りに実装すること

---

## 確認必須項目
- 各変更箇所をgrepで確認すること
- 新規チャンク2件がファイル末尾に追加されていること（wc -l で変化を確認）
- 毎回の出力で `git diff --stat` と `git diff` を必ず出力

---

## 対象ファイル

```
rag/data/processed/chunkspec_editting.md
```

---

## ステップ1: Pythonスクリプトで一括更新する

以下のPythonコードを `scripts/_tmp_chunkspec_update.py` として作成し、実行すること。

```python
import re

CHUNKSPEC_PATH = 'rag/data/processed/chunkspec_editting.md'

with open(CHUNKSPEC_PATH, 'r', encoding='utf-8') as f:
    content = f.read()

original = content  # 差分確認用

# ============================================================
# UPDATE 1: HKN001GNSN-020-A — タバコ/電子タバコ synonym追記
# ============================================================
# 現在の020-Aセクション（末尾の空行までを置換）
OLD_020A = """\
HKN001GNSN-020-A | 喫煙ルール | stay_rules

- 室内喫煙禁止
- 喫煙可能場所：玄関外灰皿設置場所
- 指定場所以外での喫煙不可"""

NEW_020A = """\
HKN001GNSN-020-A | 喫煙ルール | stay_rules

- 室内喫煙禁止
- 喫煙可能場所：玄関外灰皿設置場所
- 指定場所以外での喫煙不可
- タバコ・電子タバコも同様のルールが適用されます
- タバコを吸いたい場合は玄関外の指定喫煙スペースをご利用ください
- タバコを吸える場所あり（玄関外のみ）"""

if OLD_020A not in content:
    raise RuntimeError('UPDATE 1: 020-A の既存テキストが見つかりません')
content = content.replace(OLD_020A, NEW_020A, 1)

# ============================================================
# UPDATE 2: HKN001GNSN-020-D — 備品破損対応追記
# ============================================================
OLD_020D = """\
HKN001GNSN-020-D | 滞在仕様（清掃・タオル・備品） | stay_rules

- 滞在中の清掃サービスはありません（清掃なし）
- タオル交換サービスはありません。連泊時は施設内の洗濯乾燥機をご利用ください
- 部屋着提供なし
- パジャマ提供なし
- 熱源になる機器（例：ストーブ）の持ち込み不可
- 大きな騒音を出す機器（例：巨大スピーカー）の持ち込み不可
- 建物構造：鉄筋コンクリート造
- 上下階の音は伝わりにくい設計"""

NEW_020D = """\
HKN001GNSN-020-D | 滞在仕様（清掃・タオル・備品） | stay_rules

- 滞在中の清掃サービスはありません（清掃なし）
- タオル交換サービスはありません。連泊時は施設内の洗濯乾燥機をご利用ください
- 部屋着提供なし
- パジャマ提供なし
- 熱源になる機器（例：ストーブ）の持ち込み不可
- 大きな騒音を出す機器（例：巨大スピーカー）の持ち込み不可
- 建物構造：鉄筋コンクリート造
- 上下階の音は伝わりにくい設計
- 備品・設備が破損・汚損した場合は、写真を撮影のうえ施設に連絡してください
- 修理・交換・清掃にかかる実費を請求する場合があります"""

if OLD_020D not in content:
    raise RuntimeError('UPDATE 2: 020-D の既存テキストが見つかりません')
content = content.replace(OLD_020D, NEW_020D, 1)

# ============================================================
# UPDATE 3: HKN001GNSN-033 — タイトル変更＋焚き火台/炭火グリル追記
# ============================================================
OLD_033 = """\
HKN001GNSN-033 | 花火 | stay_rules

- 花火は禁止
- 施設敷地内での花火は禁止
- 時間帯にかかわらず花火は禁止"""

NEW_033 = """\
HKN001GNSN-033 | 花火・焚き火台・炭火グリル | stay_rules

- 花火は禁止
- 施設敷地内での花火は禁止
- 時間帯にかかわらず花火は禁止
- 焚き火台の持ち込みおよび使用は禁止
- 炭火グリルの持ち込みおよび使用は禁止"""

if OLD_033 not in content:
    raise RuntimeError('UPDATE 3: 033 の既存テキストが見つかりません')
content = content.replace(OLD_033, NEW_033, 1)

# ============================================================
# NEW 1: HKN001GNSN-036 — 虫の出没（ファイル末尾に追加）
# ============================================================
NEW_036 = """\

────────────────────────────────────
HKN001GNSN-036 | 虫の出没 | stay_rules

- 施設は自然環境に囲まれた立地のため、虫が侵入する可能性があります
- 侵入防止対策は実施済みですが、完全に防ぐことはできません
- 室内に殺虫剤を用意しています
- ドアや窓を開ける際は虫の侵入にご注意ください"""

# 末尾の既存最終チャンク（035）の後ろに追加されていないことを確認してから追記
if 'HKN001GNSN-036' in content:
    raise RuntimeError('NEW 1: 036 が既に存在します')
content = content.rstrip('\n') + '\n' + NEW_036 + '\n'

# ============================================================
# NEW 2: HKN001GNSN-037 — 追加費用の概則（ファイル末尾に追加）
# ============================================================
NEW_037 = """\

────────────────────────────────────
HKN001GNSN-037 | 追加費用の概則 | pricing

- 宿泊料金には、施設設備・アメニティ・BBQグリルなどの備品利用が含まれています
- 通常の宿泊では、宿泊料金以外に追加費用は基本的に発生しません
- アーリーチェックイン料金：1時間あたり1万円
- 入湯税：12歳以上1名あたり150円（法定課税）
- 備品・設備を破損・汚損した場合は実費を請求する場合があります
- 通常清掃を超える汚れが生じた場合は、追加清掃費が発生することがあります"""

if 'HKN001GNSN-037' in content:
    raise RuntimeError('NEW 2: 037 が既に存在します')
content = content.rstrip('\n') + '\n' + NEW_037 + '\n'

# ============================================================
# 書き戻し
# ============================================================
if content == original:
    raise RuntimeError('変更が適用されませんでした（内容が同一）')

with open(CHUNKSPEC_PATH, 'w', encoding='utf-8') as f:
    f.write(content)

print('完了: chunkspec_editting.md を更新しました')
print(f'  - UPDATE: 020-A（タバコ追記）')
print(f'  - UPDATE: 020-D（備品破損追記）')
print(f'  - UPDATE: 033（焚き火台/炭火グリル追記）')
print(f'  - NEW: 036（虫の出没）')
print(f'  - NEW: 037（追加費用の概則）')
```

実行コマンド:
```bash
python3 scripts/_tmp_chunkspec_update.py
```

---

## ステップ2: 確認コマンドを実行する

```bash
# (1) 行数確認（448行 → 増加していること）
wc -l rag/data/processed/chunkspec_editting.md

# (2) 各変更をgrep確認
grep -n "タバコ・電子タバコ" rag/data/processed/chunkspec_editting.md
grep -n "備品・設備が破損" rag/data/processed/chunkspec_editting.md
grep -n "焚き火台・炭火グリル" rag/data/processed/chunkspec_editting.md
grep -n "HKN001GNSN-036" rag/data/processed/chunkspec_editting.md
grep -n "HKN001GNSN-037" rag/data/processed/chunkspec_editting.md

# (3) 末尾20行確認（036/037が正しく追加されているか）
tail -40 rag/data/processed/chunkspec_editting.md
```

---

## ステップ3: git diff を出力する

```bash
git diff --stat
git diff
```

---

## エッジケース・確認事項

1. **テキスト完全一致**: OLD_*変数はファイル内テキストと完全一致が必要。スペース・改行が違う場合はRuntimeErrorで停止。
2. **二重適用防止**: `replace(..., 1)` で1箇所のみ置換。
3. **NEW重複チェック**: 追加前に `chunk_id in content` チェック実装済み。
4. **罰金額**: 66,000円・22,000円等は含めない。スクリプト内を再確認すること。
5. **一時ファイル削除**: `scripts/_tmp_chunkspec_update.py` は実行後削除してよい（git管理対象外）。

---

## 変更しないもの（確認）

- `rag/data/processed/HKN001GNSN.dataset.jsonl`（JSONL更新は2026-03-13済み）
- `rag/index/HKN001GNSN.index.json`（インデックス再ビルド不要）
- `rag/src/` 配下の全JSファイル
- chunkspec内の 020-A以外・020-D以外・033以外の既存チャンク

---

## 次のステップ（Codex実行後に報告すること）

1. `wc -l` の結果
2. grepで5件の変更が確認できること
3. `git diff --stat` の結果
