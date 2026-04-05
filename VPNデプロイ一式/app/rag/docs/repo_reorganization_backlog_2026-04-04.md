# Repository Reorganization Plan (2026-04-04)

## 目的

この repository は、RAG 本体、backoffice UI、deploy 資材、runtime log/state、分析メモ、旧配布 bundle が同居し、**正本の不明確さ**と**責務の混線**が進んでいる。  
本計画の目的は、以下を同時に達成すること。

- 正本を 1 系統に固定する
- deploy bundle を生成物として扱う
- docs を用途別に分離する
- runtime log/state/生成物の置き場を統制する
- legacy 経路を凍結し、段階的に縮退する

未決論点の比較と推奨判断は [Repository Reorganization Open Decisions](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/reorganization_open_decisions_2026-04-04.md) を参照する。

---

## 問題の整理

### 1. Docs 系の問題

- [F1] docs の正本が二重化している。
  - `rag/docs/*`
  - `VPNデプロイ一式/app/rag/docs/*`
  が並存し、内容や更新時刻がズレうる

- [F2] docs 配下に runtime log・実行生成物・監査メモが混在している。
  - 例:
    - `rag/_logs/faq_batch`

- [F3] 日付サフィックス付き文書が増え、現行版導線が弱い。
  - `*_2026-03-xx.md`
  - `flows/*`
  から「今読むべき 1 枚」が分かりづらい

- [F4] docs 間の責務分離が弱い。
  - 設計
  - 運用手順
  - 検証結果
  - backlog
  が同階層で混ざっている

- [F5] deploy bundle 側に docs が追従しきれず、配布物側だけ見ると古い仕様を読むリスクがある。

### 2. フォルダ全体管理の問題

- [F6] ソースの正本が複数ある。
  - `rag/*`
  - `VPNデプロイ一式/app/rag/*`
  が実質ミラーだが、同期運用が手動でドリフトしやすい

- [F7] worktree が大きく dirty になりやすく、差分単位の意味づけが難しい

- [F8] 生成物・実験物・一時成果物の格納先が統制されていない
  - `scripts/_logs`
  - `rag/_logs/faq_batch`
  - `scripts/rag_eval/*.json`
  - `scripts/_runtime`
  - `scripts/_tmp`

- [F9] 旧経路と新経路の共存が長期化している
  - `admin/triage|review|apply`
  - `admin/kb/*`
  のような legacy / 正式系併存

- [F10] deploy 設定が二重管理になりがち
  - nginx
  - systemd
  - env
  - runtime writable path

- [F11] archive / backup が本線と同階層にあり、探索ノイズが大きい
  - 旧 root 直下に
    - `VPNデプロイ一式_backup_*`
    - `archive/*`
    - `レビュー一式`
    - `やり取りスクショ`
    - `index/*`
    - `codex_instruction_*.md`
    が露出していた
  - 現在は `deprecated/*` に隔離済み

- [F11-1] root の `run_tests.js` と `analysis_report.md` は旧評価 runner 依存だったが、`scripts/rag_eval/run_tests.js` へ置換して隔離済み

- [F12] 命名規則が混在している
  - 日本語ディレクトリ
  - 日付サフィックス
  - 用途ベース命名
  が混ざり、機械処理しづらい

- [F13] `rag/src/answerer/answerer.js` の legacy 経路凍結方針が未整備
  - `isolatedMainlineFlow.js` が mainline である前提が文書化不足
  - 旧経路へ新規修正が入り込む余地がある

- [F14] `rag/domain/*` の各 JSON が現本線から使われているか未監査
  - 特に
    - `policy_rule_chunk_tokens.json`
    - `topic_trigger_map.json`
    - `topic_coverage_templates.json`
  の死活確認が必要

---

## 正本方針

### 正本

- **RAG / backoffice / deploy の唯一正本はこの repo 直下の現行ツリー**
  - `rag/*`
  - `hotel-chatbot/frontend/*`
  - `rag/deploy/vps/*`

### 非正本

- `VPNデプロイ一式/app/*`
  - **配布生成物**
  - 正本ではない
  - 手編集禁止

- `deprecated/*`
  - active 開発の正本ではない

### 原則

- `rag/*` を更新したら、必要に応じて deploy bundle を**一方向生成**する
- bundle から正本へ逆流しない

---

## 目標構成

```text
apps/
  backoffice/
    admin/
    operator/
    shared/

services/
  rag-api/
    server/
    src/
    domain/
    scripts/

data/
  source/
  derived/
  runtime/

deploy/
  vps/

docs/
  specs/
  operations/
  analysis/
  backlog/

runtime/
  logs/
  state/
  tmp/

deprecated/
  legacy_routes/
  old_bundles/
  old_archives/
```

補足:

- すぐ全部移すのではなく、**責務と導線を先に固定**する
- `deprecated/` は即削除ではなく、期限付き隔離用

---

## 改善順序（完成版）

1. 正本を宣言する
2. deploy bundle を一方向生成に変える
3. docs を用途別に分離する
4. runtime log/state/生成物の境界を固定する
5. legacy 経路を凍結し `deprecated/` へ隔離する
6. 物理ディレクトリ再編を段階的に行う

---

## Task 1: Responsibility Inventory

### やること

- 現ディレクトリの責務を棚卸しし、以下を表にする
  - 現位置
  - 責務
  - 正本かどうか
  - 目標位置
  - 移行方式
  - 即時移行可否

### 優先対象

- `hotel-chatbot/frontend`
- `rag/server`
- `rag/src`
- `rag/domain`
- `rag/scripts`
- `rag/data`
- `rag/index`
- `rag/docs`
- `rag/deploy`
- `scripts/_logs`
- `scripts/_runtime`
- `scripts/_tmp`
- `VPNデプロイ一式`

### 完了条件

- 主要ディレクトリの inventory 表ができている

---

## Task 2: Source-of-Truth Definition

### やること

- 正本を明文化する
- 以下を仕様として固定する
  - backoffice UI SoT
  - RAG runtime SoT
  - deploy SoT
  - docs SoT
  - runtime state/log SoT

### 完了条件

- 「どれが正本か」で迷わない文書がある

---

## Task 3: Deploy Bundle One-Way Generation

### やること

- `VPNデプロイ一式/app/*` を手編集対象から外す
- `make sync_deploy_bundle` 相当の一方向生成を設計する
- bundle 生成元を `rag/*` と `hotel-chatbot/frontend/*` に固定する
- `rag/deploy/vps/scripts/sync_deploy_bundle.sh` の存在・対象 path・実行成功を確認する

### 完了条件

- bundle は生成物という扱いに固定される
- 手作業コピーを禁止できる
- 一方向生成が実行検証済みである

---

## Task 4: Docs Taxonomy Split

### やること

- `rag/docs` を以下に再編する
  - `docs/specs`
  - `docs/operations`
  - `docs/analysis`
  - `docs/backlog`
- `docs/README` で現行導線を固定する
- `faq_tier1/README.md` と `flows/README.md` を docs index から辿れるようにする
- 日付付き文書は filename 直読みではなく index 経由で辿る方針を固定する

### 補足

- `runtime_logs` 的なものは docs 正本から外す
- docs は「説明・仕様・分析・計画」のみを置く

### 完了条件

- 現行仕様書の導線が 1 箇所に固定される
- 分析ログと仕様書が混ざらない
- FAQ Tier1 と flow 系に sub-index 経由で辿れる

---

## Task 5: Runtime Artifact Policy

### やること

- 生成物・ログ・一時ファイルの Git 管理境界を固定する
- 追跡対象 / 除外対象を定義する
- `.gitignore` と運用ルールを揃える

### 主な対象

- `scripts/_logs`
- `scripts/_runtime`
- `scripts/_tmp`
- `rag/_logs/faq_batch`
- `scripts/rag_eval/*.json`

### 完了条件

- runtime artifact の置き場が統一される
- Git 管理境界が明確になる

---

## Task 6: Legacy Route Freeze

### やること

- legacy 経路を即削除せず、凍結対象として明示する
- 例:
  - `admin/triage|review|apply`
  - `deprecated/frontend_legacy/operator-review/*`
- 新規修正禁止の方針を固定する

### 完了条件

- 正式経路と legacy 経路が明文化される
- 誤編集の温床を減らせる

---

## Task 7: Deprecated Isolation

### やること

- 旧 bundle / backup / archive を `deprecated/` 方針で隔離する計画を作る
- 対象:
  - `VPNデプロイ一式_backup_*`
  - `archive/*`
  - `レビュー一式`
  - `やり取りスクショ`
  - `index/*`
  - `codex_instruction_*.md`

### 完了条件

- root の探索ノイズを減らす方針が決まる

---

## Task 8: Backoffice UI Relocation Plan

### やること

- `hotel-chatbot/frontend` を将来的に `apps/backoffice` へ寄せる移行計画を切る

---

## Task 9: `answerer.js` Legacy Freeze

### やること

- `rag/src/answerer/answerer.js` の旧経路に対する新規修正禁止方針を固定する
- `isolatedMainlineFlow.js` 系が本番 mainline であることを明文化する
- 必要なら凍結コメントや運用ガードを入れる

### 完了条件

- `answerer.js` の active/legacy 境界が運用上明確である

---

## Task 10: `rag/domain/*` Dead/Live Audit

### やること

- `rag/domain/*` の各 JSON がどこから参照されているか監査する
- 未使用なら凍結候補として明記する
- active/legacy 一覧を残す

### 完了条件

- `rag/domain/*` の正本扱いが実使用に基づいて説明できる
- 既存 URL と deploy を壊さない段階移行にする

### 完了条件

- UI の物理移動計画が固まる

---

## Task 9: RAG Runtime Relocation Plan

### やること

- `rag/server`, `rag/src`, `rag/domain`, `rag/scripts` を `services/rag-api` 的な構造へ寄せる設計を切る
- ただし先に SoT を固定し、無理な一括移動はしない

### 完了条件

- runtime code の再配置方針が決まる

---

## Task 10: Migration Safety Rules

### やること

- 整理中でも以下を壊さないルールを固定する
  - URL 互換
  - deploy 不変条件
  - runtime path 互換
  - `/chat` 可用性
  - branch staging 運用

### 完了条件

- 整理作業中に本番系を止めない手順がある

---

## 推奨実行順

1. `Task 1` Responsibility Inventory
2. `Task 2` Source-of-Truth Definition
3. `Task 3` Deploy Bundle One-Way Generation
4. `Task 4` Docs Taxonomy Split
5. `Task 5` Runtime Artifact Policy
6. `Task 6` Legacy Route Freeze
7. `Task 7` Deprecated Isolation
8. `Task 8` Backoffice UI Relocation Plan
9. `Task 9` RAG Runtime Relocation Plan
10. `Task 10` Migration Safety Rules

---

## 直近でやるべきこと

### Phase 1

- `Task 1`
- `Task 2`
- `Task 3`

ここで、
- 正本を固定
- deploy bundle を生成物に固定
まで終える

### Phase 2

- `Task 4`
- `Task 5`
- `Task 6`

ここで、
- docs
- runtime artifact
- legacy
を分ける

### Phase 3

- `Task 7`
- `Task 8`
- `Task 9`
- `Task 10`

ここで物理再編へ入る

---

## 判断基準

- 正本が 1 つに見えるか
- deploy bundle が生成物として扱われているか
- docs が読み物として機能するか
- runtime log/state が code と混ざっていないか
- legacy を誤って触らない構造になっているか
- 変更の diff 単位が読みやすくなるか
