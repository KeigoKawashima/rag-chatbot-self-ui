# Repository Reorganization Master Plan (2026-04-04)

## 1. この文書の目的

この文書は、現在の repository が抱える構造上の問題、正本の定義、禁止事項、改善順序、直近タスクを **1 枚で引ける完成版** として固定する。

以後、repository 整理に関する判断はこの文書を基準に行う。

未決論点の選択肢と推奨判断は [Repository Reorganization Open Decisions](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/reorganization_open_decisions_2026-04-04.md) を参照すること。

---

## 2. 結論

### 2.1 正本

- UI 正本:
  - `hotel-chatbot/frontend/*`
- RAG runtime 正本:
  - `rag/server/*`
  - `rag/src/*`
  - `rag/domain/*`
  - `rag/scripts/*`
  - `rag/config/*`
- KB / FAQ data 正本:
  - `rag/data/*`
  - 特に SoT は `rag/data/processed/<facility>.chunkspec.md`
- deploy 正本:
  - `rag/deploy/vps/*`
- docs 正本:
  - `rag/docs/*`

### 2.2 非正本

- `VPNデプロイ一式/app/*`
  - 配布生成物
  - 手編集禁止
- `deprecated/archive/*`
- `deprecated/old_bundles/*`
- `deprecated/review_artifacts/*`
- `deprecated/screenshots/*`
- `deprecated/index_snapshots/*`
- `deprecated/codex_instructions/*`
  - active 開発の正本ではない

### 2.3 基本原則

1. 正本を編集する  
2. bundle は正本から一方向生成する  
3. 非正本から正本へ逆流させない  
4. legacy 経路は凍結し、段階的に隔離する  

---

## 3. 今の問題

### 3.1 正本が複数に見える

- `rag/*` と `VPNデプロイ一式/app/rag/*` が実質ミラー化している
- `hotel-chatbot/frontend/*` と `VPNデプロイ一式/app/hotel-chatbot/frontend/*` も二重に見える
- docs も `rag/docs/*` と `VPNデプロイ一式/app/rag/docs/*` が並存している

結果:
- どちらを直すべきか迷う
- 手動同期でドリフトする
- 本番 hotfix が repo SoT に戻らないリスクがある

### 3.2 `hotel-chatbot/frontend` 内も未整理

- `admin/kb/*`, `admin/faq/*`, `operator/kb/*`, `operator/faq/*` が正式系
- しかし以下の旧系がまだ同居している
  - `admin-review`
  - `admin-triage`
  - `admin-apply`
  - `operator-review`
  - `admin/review`
  - `admin/triage`
  - `admin/apply`

結果:
- UI 正本の親ディレクトリは合っていても、内部の正式系が見えづらい

### 3.3 docs の責務が混ざっている

- 設計
- runbook
- 分析
- backlog
- runtime log
が近接している

結果:
- 現行仕様書の導線が弱い
- 日付付き文書が増えるほど判断コストが上がる

### 3.4 runtime artifact の置き場が曖昧

- `scripts/_logs`
- `scripts/_runtime`
- `scripts/_tmp`
- `rag/_logs`
- `rag/_logs/faq_batch`

結果:
- 何が説明資料で、何が実行生成物かが混ざる
- Git 管理境界も曖昧になる

### 3.5 deploy 資材と bundle の役割が濁っている

- `rag/deploy/vps/*` が deploy 正本であるべき
- しかし `VPNデプロイ一式/app/*` をそのまま配る文化が残っている

結果:
- 「本番に適用したもの」と「配布用コピー」が混線しやすい

### 3.6 root の探索ノイズが大きかった

- `archive`
- `VPNデプロイ一式_backup_*`
- `レビュー一式`
- `やり取りスクショ`
- root `index/`
- 実験的 instruction md

上記のうち明らかな非アクティブ資産は、現在は `deprecated/*` に隔離済み。

結果:
- active code を追うだけでも認知負荷が高い

### 3.7 `answerer.js` の legacy リスクが明文化されていない

- `rag/src/answerer/answerer.js` は 5000 行超で、歴史的な経路を抱えたまま残っている
- 現在の本線は `isolatedMainlineFlow.js` 系に寄っているが、旧経路の凍結方針が文書化されていない

結果:
- 新規修正が旧経路へ入り込みやすい
- 本線と legacy の責務境界が曖昧なままになる

### 3.8 `rag/domain/*` の死活が未監査

- `rag/domain/*` は RAG runtime 正本として位置づけている
- しかし、どの JSON が現本線から参照されているかの死活確認が未完了
- 特に以下は監査対象:
  - `policy_rule_chunk_tokens.json`
  - `topic_trigger_map.json`
  - `topic_coverage_templates.json`

結果:
- 未使用データを正本扱いし続けるリスクがある
- 凍結対象と active 対象の切り分けができない

---

## 4. UI に関する正式見解

### 4.1 UI の正本は `hotel-chatbot/frontend/*`

これは維持する。

根拠:
- `hotel-chatbot/frontend/README.md`
- `archive/hotel-chat-v2/frontend/README.md`
- `VPNデプロイ一式/app/hotel-chatbot/frontend/README.md`
のすべてが同じ方針を示している

### 4.2 ただし内部の正式系を明記する

正式系:
- `hotel-chatbot/frontend/admin/kb/*`
- `hotel-chatbot/frontend/admin/faq/*`
- `hotel-chatbot/frontend/operator/kb/*`
- `hotel-chatbot/frontend/operator/faq/*`

legacy:
- `deprecated/frontend_legacy/admin-review/*`
- `deprecated/frontend_legacy/admin-triage/*`
- `deprecated/frontend_legacy/admin-apply/*`
- `deprecated/frontend_legacy/operator-review/*`
- `deprecated/frontend_legacy/admin/review/index.html`
- `deprecated/frontend_legacy/admin/review/main.js`
- `deprecated/frontend_legacy/admin/triage/index.html`
- `deprecated/frontend_legacy/admin/apply/index.html`
- `deprecated/frontend_legacy/admin/apply/main.js`

ただし、以下は path 名に legacy の名残がある shared asset であり、現行 formal UI が参照する。

- `hotel-chatbot/frontend/admin/review/styles.css`
- `hotel-chatbot/frontend/admin/triage/styles.css`
- `hotel-chatbot/frontend/admin/triage/main.js`
- `hotel-chatbot/frontend/admin/apply/styles.css`

この切り分けを文書・ディレクトリ構造の両方で明示する必要がある。

---

## 5. docs の正式構造

今後の docs は、概念上この 4 区分に分ける。

- `docs/specs`
  - 現行仕様
  - SoT 定義
  - UI / runtime の正式仕様
- `docs/operations`
  - deploy runbook
  - update runbook
  - secrets policy
- `docs/analysis`
  - 回帰分析
  - 監査
  - 調査メモ
- `docs/backlog`
  - 実行タスク
  - 残課題
  - 移行計画

当面は `rag/docs/*` を物理正本にしたまま、README と命名でこの分類に寄せる。

---

## 6. bundle に関する正式方針

### 6.1 `VPNデプロイ一式/app/*` は生成物

ここは編集しない。  
正本から一方向生成する。

### 6.2 同期コマンド

```bash
make sync_deploy_bundle
```

実体:
- `rag/deploy/vps/scripts/sync_deploy_bundle.sh`

### 6.3 同期コマンドの検証を必須化する

`make sync_deploy_bundle` を公式導線にするだけでは不十分。以下を Task D の前提条件として固定する。

- `rag/deploy/vps/scripts/sync_deploy_bundle.sh` が存在すること
- 正本定義に一致する path だけを bundle に含めること
- 実行が成功し、`VPNデプロイ一式/app/*` が一方向生成で更新されること
- bundle 側で手編集差分を持たないこと

### 6.4 禁止

- `VPNデプロイ一式/app/*` の手編集
- bundle 側 docs を正本扱いすること
- bundle 側の変更をそのまま本線差分とみなすこと

---

## 7. 直近の禁止事項

1. `VPNデプロイ一式/app/*` を編集しない  
2. `rag/docs/*` 以外の docs を正本扱いしない  
3. legacy route を新規修正しない  
4. runtime log を docs 正本に混ぜない  
5. 本番 hotfix を deploy SoT に戻さず放置しない  

---

## 8. 実行順

### Phase 1: 正本固定

1. Source of Truth を固定する
2. bundle を一方向生成にする
3. UI 正式系 / legacy 系を明文化する

### Phase 2: 導線整理

4. docs README で現行導線を固定する
5. docs を `specs / operations / analysis / backlog` の概念で整理する
   - `faq_tier1/README.md`
   - `flows/README.md`
   を docs index から辿れるようにする
6. runtime artifact の正式置き場を決める

### Phase 3: legacy 縮退

7. legacy route を `deprecated` 方針で凍結する
8. archive / backup を active root から隔離する

### Phase 4: 物理再編

9. `apps/backoffice` への UI 再配置計画
10. `services/rag-api` への runtime 再配置計画

---

## 9. タスク一覧

### Task A: UI 正式系 / legacy 系の明文化

やること:
- `hotel-chatbot/frontend` 内の正式系を README か spec に固定
- legacy 系を `deprecated` として明記

完了条件:
- `frontend` 内で「どこを触るべきか」が一目で分かる

### Task B: docs index の固定

やること:
- `rag/docs/README.md` を現行導線の入口にする
- 仕様・運用・分析・backlog へのリンクを固定

完了条件:
- 「今読むべき 1 枚」へたどり着ける

### Task C: runtime artifact policy の固定

やること:
- `_logs`, `_runtime`, `_tmp`, `runtime_logs` の扱いを整理
- Git 管理対象 / 非対象を定義

完了条件:
- 実行生成物が説明資料と混ざらない

### Task D: bundle 生成の運用化

やること:
- `make sync_deploy_bundle` を公式導線にする
- `rag/deploy/vps/scripts/sync_deploy_bundle.sh` の存在・対象 path・実行成功を確認する
- 手動コピー禁止を明文化する

完了条件:
- bundle を正本と誤認しない
- bundle が一方向生成で再現できる

### Task E: legacy / archive 隔離計画

やること:
- `archive`, `VPNデプロイ一式_backup_*`, `レビュー一式`, `やり取りスクショ`
  の隔離計画を作る

完了条件:
- root の探索ノイズを下げる計画がある

### Task F: `answerer.js` Legacy Freeze

やること:
- `isolatedMainlineFlow.js` 系が本番 mainline であることを文書化する
- `rag/src/answerer/answerer.js` 内の旧経路に対して、今後の新規修正禁止方針を固定する
- 必要なら `// DEPRECATED: V1 legacy path — do not modify` のような凍結印を段階的に付ける

完了条件:
- `answerer.js` のどこが active でどこが legacy か、運用上迷わない

### Task G: `rag/domain/*` Dead/Live Audit

やること:
- `rag/domain/*` の各 JSON がどの経路から参照されているか grep/require ベースで監査する
- 未使用であれば凍結候補として明示する
- active データと凍結候補を一覧化する

完了条件:
- `rag/domain/*` を一律正本扱いするのではなく、active/legacy が判別できる

---

## 10. 直近でやるべきこと

1. `hotel-chatbot/frontend` 内の正式系 / legacy 系一覧を文書化  
2. `rag/domain/*` の死活監査を行う  
3. `rag/docs` の分類表を作る  
4. runtime artifact の Git 管理境界を決める  
5. `answerer.js` の legacy 凍結方針を文書化する  

---

## 11. 最終判断

今の repository は、まだ動いてはいるが、
- 正本の見え方
- docs の導線
- bundle の扱い
- legacy の残り方
が限界に近い。

したがって、今後の前提はこれで固定する。

- 正本は `rag/*` と `hotel-chatbot/frontend/*`
- bundle は生成物
- docs は `rag/docs/*` 正本
- legacy は凍結して縮退
- 物理移動は Phase 4 まで待つ

この方針に従わない整理は、再び同じ混線を作るだけなので行わない。
