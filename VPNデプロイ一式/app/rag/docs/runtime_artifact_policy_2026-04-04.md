# Runtime Artifact Policy (2026-04-04)

## 目的

runtime artifact を docs 正本や active source tree と混在させず、Git 管理境界と正式置き場を固定する。

---

## 結論

### Git 追跡するもの

- `rag/_logs/spec/*`
  - 設計仕様文書
- `rag/_logs/pending/*`
  - 保留中の検討メモ

これらは runtime artifact ではなく、説明資料として扱う。

### Git 追跡しないもの

- `scripts/_logs/*`
- `scripts/_tmp/*`
- `scripts/_runtime/*`
- `rag/_logs/runs/*`
- `rag/_logs/rag-eval/*`
- `rag/_logs/deployment/*`
- `rag/_logs/faq_batch/*`
- `logs/*`

---

## 正式置き場

| 用途 | 正式置き場 | 備考 |
|---|---|---|
| 回帰・プローブ実行ログ | `scripts/_logs/` | 日付単位の出力を想定 |
| 一時スクリプト | `scripts/_tmp/` | 実験用。正式化したら `scripts/` へ昇格 |
| PID / dev runtime | `scripts/_runtime/` | PID や短命 state |
| 評価スナップショット | `rag/_logs/runs/` | 自動生成 |
| FAQ batch 出力 | `rag/_logs/faq_batch/` | 旧 `rag/docs/runtime_logs/` から移設 |
| サーバーログ | `scripts/_logs/` または `rag/_logs/` | root `logs/` は廃止 |
| 設計仕様メモ | `rag/_logs/spec/` | Git 追跡を継続 |
| 保留メモ | `rag/_logs/pending/` | Git 追跡を継続 |

---

## 今回固定したこと

1. `rag/docs/runtime_logs/` は廃止し、`rag/_logs/faq_batch/` に移した
2. docs 内の参照も `rag/_logs/faq_batch/` に張り替えた
3. root `logs/` は廃止し、runtime log は docs 配下に置かない
4. `.gitignore` に以下を追加した
   - `rag/docs/runtime_logs/`
   - `logs/`

---

## 判断保留

### `rag/_logs/spec/` / `rag/_logs/pending/`

現時点では据え置く。

理由:
- 中身は設計資料・保留メモであり runtime artifact ではない
- すぐ `rag/docs/*` へ昇格させると既存リンクと導線の再整理が必要

将来、docs taxonomy 再編の中で `specs / backlog` へ寄せるか再判断する。

### `scripts/_tmp/` の命名

`_tmp` はやや misleading だが、既に ignore 済みであり、直ちに rename する必要はない。

将来、実験用 runner の比率が増えた時点で
- `scripts/_experimental/`
- `scripts/_scratch/`
のような命名へ寄せるか再判断する。
