# Phase 4 Readiness Checklist (2026-04-04)

## 目的

Phase 4 の物理ディレクトリ再編

- `apps/backoffice`
- `services/rag-api`
- `deploy/vps`
- `runtime/*`

へ進める条件をチェックリスト化する。  
この文書は「いつ着手してよいか」を判定するための gate であり、実移動手順ではない。

---

## 着手条件

### 1. 正本固定

- [x] `hotel-chatbot/frontend/*` を UI 正本と明記した
- [x] `rag/*` を runtime 正本と明記した
- [x] `rag/deploy/vps/*` を deploy 正本と明記した
- [x] `VPNデプロイ一式/app/*` を生成物と明記した

### 2. 導線整理

- [x] `rag/docs/README.md` に現行導線がある
- [x] `faq_tier1/README.md` への入口がある
- [x] `flows/README.md` への入口がある
- [x] deprecated 資産への入口がある

### 3. legacy / deprecated 線引き

- [x] `frontend` formal / legacy を文書化した
- [x] legacy frontend entrypoint を `deprecated/frontend_legacy/*` に隔離した
- [x] root の明白な非アクティブ資産を `deprecated/*` に隔離した
- [x] `run_tests.js` / `analysis_report.md` の root 依存を解消した

### 4. runtime artifact policy

- [x] `scripts/_logs`, `scripts/_runtime`, `scripts/_tmp`, `rag/_logs/faq_batch` の扱いを固定した
- [x] `rag/docs` 配下に runtime artifact を置かない方針を固定した

### 5. deploy bundle

- [x] `make sync_deploy_bundle` を official path とした
- [x] `.env` を bundle に含めない
- [x] `scripts/` の bundle 同期ルールを固定した

### 6. 実行環境

- [ ] worktree が大規模 rename を受け止められる程度に整理されている
- [ ] active feature work と reorganization work を分ける専用ブランチを切れる
- [ ] deploy / bundle / docs の同時更新に耐えるレビュー単位が作れる

---

## 判定

### 現在の状態

- 1〜5 はほぼ満たしている
- **未達は 6 のみ**

### 結論

Phase 4 は **設計上は準備が進んでいるが、実行開始はまだ早い**。  
worktree の整理と専用ブランチ前提が整った時点で着手する。
