# Frontend Formal / Legacy Map (2026-04-04)

## 目的

`hotel-chatbot/frontend/*` を UI 正本として維持したまま、どの経路が正式系で、どの経路が legacy かを固定する。

---

## 結論

### 正式系

- `hotel-chatbot/frontend/admin/kb/*`
- `hotel-chatbot/frontend/admin/faq/*`
- `hotel-chatbot/frontend/operator/kb/*`
- `hotel-chatbot/frontend/operator/faq/*`

これらのみを backoffice UI の active route とする。

### 正式系の補助

- `hotel-chatbot/frontend/admin/header-shell.js`
- `hotel-chatbot/frontend/admin/header-nav.js`
- `hotel-chatbot/frontend/operator/header-shell.js`
- `hotel-chatbot/frontend/operator/header-nav.js`

これらは正式系の共通ヘッダー実装。

### legacy / deprecated

以下の旧 UI entrypoint は `deprecated/frontend_legacy/*` へ退避済み。

- `deprecated/frontend_legacy/admin-review/*`
- `deprecated/frontend_legacy/admin-triage/*`
- `deprecated/frontend_legacy/admin-apply/*`
- `deprecated/frontend_legacy/operator-review/*`
- `deprecated/frontend_legacy/admin/review/index.html`
- `deprecated/frontend_legacy/admin/review/main.js`
- `deprecated/frontend_legacy/admin/triage/index.html`
- `deprecated/frontend_legacy/admin/apply/index.html`
- `deprecated/frontend_legacy/admin/apply/main.js`

### 正式系が依存する shared asset

以下は path 名に legacy の名残があるが、正式系ページが参照している。

- `hotel-chatbot/frontend/admin/review/styles.css`
- `hotel-chatbot/frontend/admin/triage/styles.css`
- `hotel-chatbot/frontend/admin/triage/main.js`
- `hotel-chatbot/frontend/admin/apply/styles.css`

---

## 運用ルール

1. 新規修正は正式系または正式系の shared asset にのみ入れる
2. legacy entrypoint にバグがあっても、原則として正式系へ寄せる
3. bundle 側 `VPNデプロイ一式/app/hotel-chatbot/frontend/*` は生成物であり、修正対象ではない
4. 仕様書・README・deploy bundle はこの分類に従わせる

---

## 完了条件

- `hotel-chatbot/frontend/README.md` に同じ分類が反映されている
- docs index からこの文書に到達できる
- 今後 `frontend` 内でどこを触るべきか迷わない
