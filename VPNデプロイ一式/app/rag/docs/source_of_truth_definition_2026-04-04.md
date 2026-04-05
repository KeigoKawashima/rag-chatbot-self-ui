# Source of Truth Definition (2026-04-04)

## 目的

この文書は、repository 内で「どれが正本か」を固定する。  
以後、正本ではないものを直接編集してはならない。

## 正本

### 1. Backoffice UI SoT

- `hotel-chatbot/frontend/*`

ここが admin / operator Web アプリの唯一正本。  
本番配信用 static や deploy bundle へは、ここから同期する。

### 2. RAG Runtime Code SoT

- `rag/server/*`
- `rag/src/*`
- `rag/domain/*`
- `rag/scripts/*`
- `rag/config/*`

ここが chatbot runtime と backoffice backend の唯一正本。

### 3. KB / FAQ Data SoT

- `rag/data/processed/*`
- `rag/data/raw/*`
- `rag/data/faq_tier1/*`
- `rag/data/operator_review/*`

特に KB の SoT は:

- `rag/data/processed/<facility>.chunkspec.md`

### 4. Deploy SoT

- `rag/deploy/vps/*`

systemd, nginx, setup script, collect proof, env template の唯一正本。

### 5. Docs SoT

- `rag/docs/*`

ただし docs 内でも用途別の再編を進める。  
`VPNデプロイ一式/app/rag/docs/*` は docs の正本ではない。

## 非正本

### 1. Deploy Bundle

- `VPNデプロイ一式/app/*`

これは配布生成物。  
正本ではない。ここを手編集してはならない。

### 2. Backup / Archive

- `VPNデプロイ一式_backup_*`
- `archive/*`
- `レビュー一式/*`
- `やり取りスクショ/*`

active 開発の正本ではない。

### 3. Runtime Log / Temporary Artifact

- `scripts/_logs/*`
- `scripts/_runtime/*`
- `scripts/_tmp/*`
- `rag/_logs/*`
- `rag/_logs/faq_batch/*`

これらは説明資料ではなく runtime artifact。正本ではない。

## 原則

1. 正本を編集する
2. deploy bundle は正本から一方向生成する
3. 非正本から正本へ逆流させない
4. 本番 hotfix を行ったら deploy SoT へ必ず戻す

## 禁止

- `VPNデプロイ一式/app/*` を直接修正すること
- `VPNデプロイ一式/app/rag/docs/*` を docs 正本として扱うこと
- runtime log を docs と同列に扱うこと
