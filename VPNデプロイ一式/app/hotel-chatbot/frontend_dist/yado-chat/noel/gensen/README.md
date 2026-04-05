# hotel-chat-v2 frontend

- SoT: `hotel-chatbot/frontend` is the only Source of Truth for this UI.
- MUST: use this directory as the sync source for production UI deployment (`/opt/rag-app/hotel-chatbot/frontend`).
- DO NOT: edit `archive/hotel-chat-v2/frontend` for feature or bug changes.
- Archive status: `archive/hotel-chat-v2/frontend` is frozen reference-only content.

このディレクトリ配下のロジックを変更した場合は、必ず unit test を実行してから提出してください。

## Test command

```bash
node --version
node --test hotel-chatbot/frontend/logic/engine.test.mjs
```
