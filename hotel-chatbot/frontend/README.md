# hotel-chat-v2 frontend

- SoT: `hotel-chatbot/frontend` is the only Source of Truth for this UI.
- MUST: use this directory as the sync source for production UI deployment (`/opt/rag-app/hotel-chatbot/frontend`).
- DO NOT: edit `archive/hotel-chat-v2/frontend` for feature or bug changes.
- Archive status: `archive/hotel-chat-v2/frontend` is frozen reference-only content.

## Formal Routes

Backoffice の正式系は以下のみ。

- `admin/kb/*`
- `admin/faq/*`
- `operator/kb/*`
- `operator/faq/*`

これらが、現行の KB / FAQ / operator 運用 UI の正本。

## Legacy Entrypoints

以下の旧 UI entrypoint は `deprecated/frontend_legacy/*` へ退避済み。新規修正しない。

- `deprecated/frontend_legacy/admin-review/*`
- `deprecated/frontend_legacy/admin-triage/*`
- `deprecated/frontend_legacy/admin-apply/*`
- `deprecated/frontend_legacy/operator-review/*`
- `deprecated/frontend_legacy/admin/review/index.html`
- `deprecated/frontend_legacy/admin/review/main.js`
- `deprecated/frontend_legacy/admin/triage/index.html`
- `deprecated/frontend_legacy/admin/apply/index.html`
- `deprecated/frontend_legacy/admin/apply/main.js`

必要がある場合は、legacy 側を直すのではなく正式系へ移植する。

## Shared Assets Kept In Place

以下は path 名に legacy の名残があるが、正式系が依存している shared asset。退避対象ではない。

- `admin/review/styles.css`
- `admin/triage/styles.css`
- `admin/triage/main.js`
- `admin/apply/styles.css`

このディレクトリ配下のロジックを変更した場合は、必ず unit test を実行してから提出してください。

## Test command

```bash
node --version
node --test hotel-chatbot/frontend/logic/engine.test.mjs
```
