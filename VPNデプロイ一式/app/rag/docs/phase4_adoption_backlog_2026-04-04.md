# Phase 4 Adoption Backlog (2026-04-04)

## 目的
- `codex/reorg-phase4` の再編結果を採用するかどうかを、運用観点まで含めて確定する。
- 採用後に運用で迷わないよう、bundle policy と deploy dry-run を先に閉じる。

## 前提
- Phase 4 の物理再編は worktree `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI_phase4` 上で完了済み
- branch: `codex/reorg-phase4`
- 主要 commit:
  - `f7e3e14` `refactor: execute phase4 repository layout reorganization`
  - `21ebe5c` `fix: track canonical runtime spec documents`

## Task 1: Bundle Tracking Policy

### 論点
- `VPNデプロイ一式/app/*` を引き続き Git 追跡するか
- 生成物として非追跡化するか

### 選択肢
1. 現行維持
- bundle を repo で追跡する
- `make sync_deploy_bundle` の結果も commit 対象に含める

2. 生成物化
- `VPNデプロイ一式/app/*` を Git 管理から外す
- bundle は常に `make sync_deploy_bundle` で再生成する

### 判断基準
- deploy 配布物を repo 上で監査したいか
- bundle diff のノイズを許容できるか
- `rag/*` と `apps/backoffice/*` の canonical SoT をどこまで強く保ちたいか

### 完了条件
- 採用方針が 1 つに決まっている
- README / runbook / sync script の説明がその方針と一致している

## Task 2: Phase 4 Adoption Decision

### 論点
- `codex/reorg-phase4` を main 系へ取り込むか

### 確認観点
1. canonical path が一意である
2. shim 互換が残っている
3. `make sync_deploy_bundle` が通る
4. canonical app / shim app の load が通る
5. docs が canonical 構成に追従している

### 採用判断
- 上記 5 点が満たされるなら採用
- blocker が出た場合のみ差し戻し

### 完了条件
- `採用` / `差し戻し` が明文化されている
- 採用の場合は merge 手順まで決まっている

## Task 3: Deploy Dry-Run

### 目的
- canonical path 前提の deploy/runbook が実際に通ることを確認する

### 実施内容
1. `make sync_deploy_bundle`
2. `deploy/vps/scripts/setup_rag_vps.sh` の参照 path を再確認
3. `deploy/vps/systemd/rag-api.service` の `ExecStart` / `ReadWritePaths` を再確認
4. `deploy/vps/nginx/*` の参照 path を再確認
5. `rag/docs/ops/deploy_runbook.md` の手順どおりに dry-run する

### 確認ポイント
- bundle に `.env` が含まれない
- bundle に runtime log が含まれない
- canonical path から bundle が再生成できる
- deploy 手順の path 記述と実体が一致している

### 完了条件
- dry-run 成功
- runbook と実態の差分がなければクローズ
- 差分があれば runbook か deploy 資材を修正して再試行

## 実行順
1. Task 1: Bundle Tracking Policy
2. Task 2: Phase 4 Adoption Decision
3. Task 3: Deploy Dry-Run

## 補足
- この backlog は「Phase 4 の再編作業そのもの」ではなく、「採用して運用へ載せるための残件」を扱う。
- 本体の構造変更は `codex/reorg-phase4` で完了済み。
