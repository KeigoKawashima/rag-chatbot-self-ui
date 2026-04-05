# Repository Responsibility Inventory (2026-04-04)

## 目的

主要ディレクトリについて、責務・正本性・目標位置・移行方式を固定する。

## Inventory

| 現位置 | 現責務 | 正本 | 目標位置 | 移行方式 | 備考 |
|---|---|---:|---|---|---|
| `hotel-chatbot/frontend` | Backoffice UI static 配信元 | Yes | `apps/backoffice` | 段階移行 | URL 互換維持が必要 |
| `rag/server` | Node API / backoffice backend | Yes | `services/rag-api/server` | 段階移行 | runtime 本体 |
| `rag/src` | 回答器・RAG ロジック | Yes | `services/rag-api/src` | 段階移行 | AGENTS.md 制約対象 |
| `rag/domain` | domain 辞書 / schema | Yes | `services/rag-api/domain` | 段階移行 | 施設依存を入れない |
| `rag/scripts` | dataset/index/build/ops script | Yes | `services/rag-api/scripts` | 段階移行 | deploy と強結合 |
| `rag/config` | runtime config | Yes | `services/rag-api/config` | 段階移行 | |
| `rag/data` | KB/FAQ/source/processed data | Yes | `data/*` | 段階移行 | facility data 正本 |
| `rag/index` | built index artifact | Yes | `data/runtime/index` | 段階移行 | ただし本番では再生成前提 |
| `rag/deploy/vps` | VPS deploy 資材 | Yes | `deploy/vps` | 段階移行 | 本番 deploy SoT |
| `rag/docs` | docs 正本 | Yes | `docs/*` | 再編 | specs/operations/analysis/backlog に分離 |
| `scripts/_logs` | runtime state/log | No | `runtime/logs` | 統合 | Git 管理境界要整理 |
| `scripts/_runtime` | runtime temp/state | No | `runtime/state` | 統合 | |
| `scripts/_tmp` | temp artifact | No | `runtime/tmp` | 統合 | |
| `rag/_logs` | rag runtime log | No | `runtime/logs` | 統合 | scripts 側と重複 |
| `VPNデプロイ一式/app` | deploy bundle | No | `deploy/bundle` 相当 | 生成物化 | 手編集禁止 |
| `VPNデプロイ一式_backup_*` | 旧 backup | No | `deprecated/old_bundles` | 隔離 | root から退避 |
| `archive/*` | 旧 code/archive | No | `deprecated/archive` | 隔離 | active code ではない |
| `レビュー一式` | review artifact | No | `deprecated/review-artifacts` | 隔離 | |
| `やり取りスクショ` | screenshot artifact | No | `deprecated/screenshots` | 隔離 | |

## すぐ固定すべき点

1. `hotel-chatbot/frontend` は UI SoT
2. `rag/deploy/vps` は deploy SoT
3. `VPNデプロイ一式/app` は生成物であり、編集禁止
4. runtime log/state は docs 正本から外す
