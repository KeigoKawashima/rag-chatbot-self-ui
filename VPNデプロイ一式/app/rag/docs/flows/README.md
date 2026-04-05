# RAG Flow Documents

このディレクトリは、RAGフロー文書を版ごとに保管するための整理フォルダです。

## 方針

- 過去版は削除せず、参照可能な形で残す
- `Current` のような曖昧な名称は避け、版と日付で識別する
- トップ階層の `rag_current_flow.md` は最新版本文ではなく索引として使う

## 版一覧

- [V0 Pre-Optimization Flow (2026-03-04)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v0_pre_optimization_flow_20260304.md)
- [V1 Legacy Flow Snapshot (2026-03-07)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v1_legacy_flow_snapshot_20260307.md)
- [V2 Goal/Preference Handoff Flow (2026-03-16)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v2_goal_preference_handoff_flow_20260316.md)
- [V2.1 Isolated Guard-Lane Flow (2026-03-16)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v2_1_isolated_guardlane_flow_20260316.md)
- [V2.2 Mainline Guard-Lane Deployment Flow (2026-03-16)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v2_2_mainline_guardlane_flow_20260316.md)
- [V2.2 Multi-Facility URL-Routed Mainline (2026-03-18)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v2_2_multi_facility_url_routed_flow_20260318.md)
- [V2.3 Mainline Full Transplant Flow (2026-03-17)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v2_3_mainline_full_transplant_flow_20260317.md)
- [V3 FAQ Tier1 Multi-Chance Flow (2026-03-29)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v3_faq_tier1_multichance_flow_20260329.md)
- [V3.1 FAQ Tier1 Modifier / Derived-Key Flow (2026-04-02)](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/flows/v3_1_faq_tier1_modifier_derived_key_flow_20260402.md)

## 補足

- V1 は、`rag_current_flow.md` が索引化される前の旧フロー文書スナップショットです。
- V2 は、`english_probe -> 主語補填 -> 自然言語プローブ -> retrieval rewrite -> retrieval -> 回答生成` の handoff を明示した版です。
- V2.1 は、V2 から `/chat debug` 依存を外し、`機械検知 -> 4o リライト` の guard-lane を別ノード化した版です。
- V2.2 は、V2.1 の guard-lane を mainline `/chat` に接続し、`回答生成=mini / guard rewrite=4o` を本線運用前提で整理した版です。
- V2.2 (2026-03-18) は、V2.3 の isolated-mainline 本線を前提に、複数施設横展開の URL ルーティング、FacilityConfig、共通 frontend + 施設別 `facility.web.js` を整理した版です。
- V2.3 は、V2.1 の isolated chain 本体を mainline `/chat` に移植し、旧 mainline の permission-sensitive / contract / adjudication を通さない完全移植版です。
- V3 は、V2.3 の mainline に Tier1 固定回答レイヤー、conditional gate、semantic normalization gate (`#1'`) を差し込み、FAQ direct-hit と Tier2 fallback の多段構造を導入した版です。
- V3.1 は、V3 の Tier1 FAQ selector に `#1'-c` modifier normalization gate、`direct_faq_fit` gap 出力、`{main}_{modifier}_{condition}` の derived key 規約を追加し、通常FAQと派生FAQの接続を構造化した版です。
