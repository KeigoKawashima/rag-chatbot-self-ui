# Repository Reorganization Open Decisions (2026-04-04)

## 目的

repository reorganization の残論点について、選択肢・利点・欠点・推奨判断を固定する。  
この文書は「まだ決めていないこと」を放置するためではなく、**なぜ今はその判断を採るのか**を明文化するための decision memo である。

本 memo の判断軸は以下とする。

- 短期:
  - 貸別荘型施設への横展開に耐えるか
- 中期:
  - 旅館業全般への横展開に耐えるか

長期:
- 全ジャンル展開

は参考論点に留め、現行 repository への最適化対象には含めない。  
長期最適化は、別環境または別プロダクト境界を切る前提で扱う。

---

## Decision 1: `run_tests.js` / `analysis_report.md` を root から外すか

### 現状

- root に以下が残っている
  - `run_tests.js`
  - `analysis_report.md`
- 直接参照元:
  - [scripts/rag_eval/run_and_log.sh](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/scripts/rag_eval/run_and_log.sh)
- 旧評価 runner は以下を前提にしている
  - `node run_tests.js`
  - `analysis_report.md` を run artifact にコピー

### 選択肢

#### A. 今すぐ `deprecated/` に移す

- 利点:
  - root がさらにクリーンになる
  - active / non-active の分離が強くなる
- 欠点:
  - `scripts/rag_eval/run_and_log.sh` が即壊れる
  - 旧評価運用の再現性が落ちる

#### B. `scripts/rag_eval/` 配下完結にリライトしてから移す

- 利点:
  - root 依存を解消できる
  - 旧評価 runner の責務が明確になる
- 欠点:
  - 旧 runner 自体の温存を前提にする
  - 今の reorganization とは別のリファクタ作業が必要

#### C. `run_tests.js` を正式な evaluation entrypoint として昇格する

- 利点:
  - 役割が固定される
  - 旧 runner が「旧」ではなくなる
- 欠点:
  - 本当に今後も保守する価値があるか未確認
  - 既存の評価資産をそのまま正本化してしまうリスクがある

#### D. 当面据え置き、legacy dependency として明示する

- 利点:
  - 影響最小
  - reorganization の本線を止めない
- 欠点:
  - root にノイズが残る
  - 技術的負債が先送りされる

### 暫定判断

この論点は **解消済み**。  
`scripts/rag_eval/run_tests.js` を正式 entrypoint にし、root の `run_tests.js` / `analysis_report.md` は `deprecated/legacy_analysis/root_misc/` へ退避した。

### 理由

- 旧評価 runner の root 依存は、中期負債として放置すべきでなかった
- `scripts/rag_eval/` 配下で閉じる形に直しても責務逸脱は小さかった
- これにより root の active / legacy の境界が明確になった

### 実施結果

- `scripts/rag_eval/run_tests.js` を正式 entrypoint とした
- `scripts/rag_eval/run_and_log.sh` は root ではなく `scripts/rag_eval/run_tests.js` を起動する
- 収集対象は
  - `scripts/rag_eval/rag_eval_results.json`
  - `scripts/rag_eval/rag_eval_report.md`
  - `scripts/rag_eval/rag_eval_report_answer_only.md`
  に変更した
- root の `run_tests.js` / `analysis_report.md` は退避済み

### 横展開適合性

- 短期:
  - root 汚染を減らせる
- 中期:
  - 旅館業全般への横展開でも、評価 entrypoint の責務が明確

### 次の着手条件

- `scripts/rag_eval/run_and_log.sh` の存続方針を決めるタイミング
- 旧評価 runner を正式化するか廃止するかを判断するタイミング

---

## Decision 2: docs の物理再編を今やるか

### 現状

- `rag/docs/*` は README と sub-README により導線が整ってきた
- ただし物理構造は依然として用途別フォルダの混在
- master plan の 4 区分は現在 **概念分類** である

### 選択肢

#### A. 今すぐ `specs / operations / analysis / backlog` の物理ディレクトリを作る

- 利点:
  - 見た目の一貫性が上がる
  - 初見でも分類しやすい
- 欠点:
  - リンク修正コストが大きい
  - 既存文書・README・bundle への波及が大きい
  - dirty worktree 環境では事故りやすい

#### B. README / index による概念分類を維持し、物理再編は保留する

- 利点:
  - 低リスク
  - 導線問題だけを先に解ける
  - 今の docs 利用者体験は十分改善できる
- 欠点:
  - root の見た目はまだ雑然とする
  - 概念と物理配置の差が残る

### 暫定判断

**B を採用する。**  
docs は当面、**物理正本を維持したまま README / index による分類で運用する。**

### 理由

- いま必要なのは「迷わない導線」であって、大規模 rename ではない
- `faq_tier1/README.md` や `flows/README.md` により、大きい塊の入口はすでに改善済み
- 物理再編は将来やれるが、今やる優先度は低い

### 中期最終解

- `specs / operations / analysis / backlog` の物理分類へ移行する
- ただし active 文書群と README 導線が十分安定した後に実施する

### 横展開適合性

- 短期:
  - README / index ベースで十分
- 中期:
  - 物理分類がある方が保守しやすい

### 物理再編の着手条件

- docs の active/legacy がさらに固まり、リンク修正範囲が読めること
- worktree が現在よりクリーンであること

---

## Decision 3: Phase 4 の物理ディレクトリ再編を今やるか

### 現状

- `apps/backoffice`
- `services/rag-api`
- `deploy/vps`
- `runtime/*`
への再配置構想はある
- ただし repository 全体は依然として大きく dirty

### 選択肢

#### A. すぐ物理再編に入る

- 利点:
  - 理想構造に早く近づく
  - docs と実体の差を縮められる
- 欠点:
  - 大規模 rename により差分の意味が壊れる
  - deploy / bundle / scripts / docs の同時更新が必要
  - 現在の feature work と衝突しやすい

#### B. 着手条件を定義して凍結する

- 利点:
  - 今やるべき整理だけに集中できる
  - Phase 4 を「やらない」のではなく「やる条件を明確にする」状態にできる
- 欠点:
  - 当面は現構造を使い続ける必要がある

### 暫定判断

**B を採用する。**  
Phase 4 は **着手条件が満たされるまで凍結**する。

### 着手条件

1. `sync_deploy_bundle` 運用が安定している
2. formal / legacy / deprecated の線引きが docs 上で固定されている
3. runtime artifact policy が運用に乗っている
4. 大規模 rename を受け止められる専用ブランチを切れる
5. worktree が現在より明確にクリーンである

### 中期最終解

- `apps/backoffice`
- `services/rag-api`
- `deploy/vps`
- `runtime/*`

への責務分離を実施する

### 横展開適合性

- 短期:
  - 現構造でも運用可能
- 中期:
  - 旅館業全般への横展開を考えると、責務分離された物理構造が望ましい

---

## 現時点の結論

- `run_tests.js` / `analysis_report.md`
  - **暫定: legacy dependency として据え置き**
  - **中期: root から撤去**
- docs 物理再編
  - **暫定: 保留**
  - **中期: 物理分類へ移行**
- Phase 4 物理再編
  - **暫定: 着手条件を定義して凍結**
  - **中期: 実施**

この判断により、reorganization は「正本固定」「導線整理」「隔離」に集中し、過剰な rename による事故を避ける。
