# RAG Flow V2.2 — Multi-Facility URL-Routed Mainline

最終更新: 2026-03-18  
由来: V2.3 の isolated-mainline 本線を前提に、複数施設横展開の URL ルーティングと facility config 注入を整理した版

この文書は、現在の本線が

- `/yado-chat/noel/gensen/`
- `/yado-chat/noel/time/`

のような URL から施設を解決し、対応する KB / index / frontend config を切り替える構成を説明する。

## 目的

この版の目的は 4 つである。

1. 複数施設を **コード分岐ではなく FacilityConfig で切り替える**
2. URL と facility_id の対応を明文化し、deploy ミスを減らす
3. frontend を共通化し、施設固有差分を `facility.web.js` に閉じる
4. `chunkspec -> dataset -> index` だけで新施設を追加しやすい構造にする

## Mermaid

```mermaid
flowchart TD
    A["Browser URL<br/>/yado-chat/noel/gensen/<br/>/yado-chat/noel/time/"] --> B["共通 index.html / main.js"]
    B --> C["facility.web.js<br/>施設固有 welcome / fixedFaqs / ragApiBase"]
    C --> D["POST {ragApiBase}/chat"]

    D --> E["nginx scoped route<br/>/yado-chat/noel/{site}/chat"]
    E --> F["Node /chat"]
    F --> G["detectFacilityContext()<br/>URL / header から brand/site 抽出"]
    G --> H["FacilityConfig 解決"]
    H --> I["facility_id / index_path 注入"]
    I --> J["isolatedMainlineFlow"]

    J --> K["retrieval用正規化"]
    J --> L["自然言語プローブ"]
    K --> M["retrieval intent"]
    L --> M
    M --> N["facility-specific index retrieval"]
    N --> O["mini 回答生成"]
    O --> P["guard-lane 機械検知"]
    P -->|違反あり| Q["4o rewrite"]
    P -->|違反なし| R["answerFormatting"]
    Q --> R
    R --> S["JSON response"]
    S --> T["frontend render"]

    U["<facility_id>.chunkspec.md"] --> V["<facility_id>.dataset.jsonl"]
    V --> W["<facility_id>.index.json"]
    W --> N
    H --> U
```

## どこが施設切替の境界か

施設差分は、原則として次の 4 層に閉じる。

1. `chunkspec`
2. `dataset`
3. `index`
4. `facility.web.js`

ロジック本体は facility 非依存を維持する。

### backend 側の切替点

- [facilityConfig.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/config/facilityConfig.js)
- [app.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/app.js)

`app.js` は request の URL から

- `brand_slug`
- `site_slug`

を取り出し、`FacilityConfig` から

- `facility_id`
- `index_path`
- `source_path`

を解決する。

`answerQuery()` には `indexPath` を注入し、retrieval を施設別 index に切り替える。

### frontend 側の切替点

- 共通 HTML: [index.html](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/hotel-chatbot/frontend/index.html)
- 共通 JS: [main.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/hotel-chatbot/frontend/main.js)
- 施設 config:
  - [facility.web.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/hotel-chatbot/frontend/facility.web.js)
  - [facility.web.noel.time.example.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/hotel-chatbot/frontend/examples/facility.web.noel.time.example.js)

施設固有差分は `facility.web.js` に持つ。

## URL 仕様

現在の正規 URL は次の通り。

- `HKN001GNSN` -> `/yado-chat/noel/gensen/`
- `HKN000TIME` -> `/yado-chat/noel/time/`

この URL は 3 箇所で一致している必要がある。

1. `FacilityConfig.source_path`
2. nginx scoped route
3. frontend `facility.web.js.ragApiBase`

この 3 つがズレると、

- static だけ見える
- API だけ 500
- GNSN の index に落ちる

といった不整合が起きる。

## 施設固有スキーマ

### 1. FacilityConfig

現状の最小スキーマは次の通り。

```json
{
  "facility_id": "HKN000TIME",
  "brand_slug": "noel",
  "site_slug": "time",
  "facility_slug": "noel-time",
  "source_path": "/yado-chat/noel/time/",
  "chunkspec_path": "/abs/.../HKN000TIME.chunkspec.md",
  "dataset_path": "/abs/.../HKN000TIME.dataset.jsonl",
  "index_path": "/abs/.../HKN000TIME.index.json"
}
```

役割:

- URL から施設を解決する
- 施設別の dataset / index へのパスを束ねる

### 2. facility.web.js

frontend 用の施設固有スキーマは次の通り。

```js
window.__FACILITY_WEB_CONFIG__ = {
  facilityId: 'HKN000TIME',
  ragApiBase: '/yado-chat/noel/time',
  supportEmail: 'welcomeguests002@gmail.com',
  title: 'やどチャット',
  welcomeMessage: '...',
  quickActions: [
    { intentId: 'check_time', label: '...', text: '...' }
  ],
  fixedFaqs: [
    { id: 'check_time', label: '...', answer: '...' }
  ]
};
```

役割:

- welcome 文言
- quick action
- Tier1 固定応答
- API base
- fallback support mail

## chunkspec / dataset / index の命名規則

各施設は次の命名規則に揃える。

- `rag/data/processed/<facility_id>.chunkspec.md`
- `rag/data/processed/<facility_id>.dataset.jsonl`
- `rag/index/<facility_id>.index.json`

例:

- [HKN001GNSN.chunkspec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN001GNSN.chunkspec.md)
- [HKN000TIME.chunkspec.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/data/processed/HKN000TIME.chunkspec.md)

## 設計上の意思決定

### 1. `chunkspec_editting.md` は廃止

単施設の暫定名では横展開できない。
したがって、SoT は `<facility_id>.chunkspec.md` に統一する。

### 2. `prepare_dataset.mjs` は `--facility` で回す

固定 facility_id をスクリプトに埋めると、施設追加時に毎回コードを書き換えることになる。
そのため、現在は次の実行形式に統一している。

```bash
node rag/scripts/prepare_dataset.mjs --facility HKN001GNSN
node rag/scripts/prepare_dataset.mjs --facility HKN000TIME
```

### 3. frontend は HTML 複製ではなく config 差し替え

HTML を施設ごとに複製すると、UI 修正が横展開で破綻する。
そのため、

- 共通 `index.html`
- 共通 `main.js`
- 施設別 `facility.web.js`

に分離している。

### 4. `prompt_config` の施設依存は最小化する

施設固有クエリに寄った意味補正は入れない。
例えば `「バルコニーでサウナ」= 整う利用` のような局所補正は削除対象であり、
FacilityConfig にも入れない。

残すのは、せいぜい `whole_property_rental` のような施設種別レベルの一般設定だけである。

### 5. multi-question は「複数なら常に分割」ではない

multi-question 対応の目的は、**複数質問をすべて分割することではなく、retrieval の根拠混線を防ぐこと**である。

ここで重要なのは、これは実装の直接制御条件ではなく、**設計意図・判断原理**だという点である。

つまり、

- `複数質問なら必ず分割`

という hard rule を置くのではなく、

- 互いに独立した根拠束を必要とする場合は分割価値が高い
- 同一論点の派生確認で同じ KB chunk / 同じ根拠束で自然に答えられる場合は、結果として分割不要になることが多い

という原理で扱う。

例:

- 分割価値が高い:
  - `アーリーチェックインはできますか？周辺にスーパーはありますか？`
- 分割不要になりやすい:
  - `雨の日でもBBQはできますか？屋根ある？`

実装上は、自然言語プローブの `sub_questions` と retrieval 上の分離必要性を組み合わせて扱う。

## 観測可能性

本線 `/chat` は production log に次を残す。

- `normalized_query`
- `used_chunk_ids`
- `decision_reasons`
- `phase_timing_ms`

施設切替の確認では、`healthz.indexPath` ではなく
**実際の `/chat` 応答でどの chunk_id を引いたか** を見る。

理由:

- `healthz` は runtime default の indexPath を返す
- request-scoped facility routing の確認には不十分

## rollout 手順

新施設追加の最小手順は次の通り。

1. `<facility_id>.chunkspec.md` を作成
2. `node rag/scripts/prepare_dataset.mjs --facility <facility_id>`
3. `node rag/scripts/build_index.mjs --facility <facility_id>`
4. `FacilityConfig` に施設を追加
5. `facility.web.js` を施設用に作成
6. nginx に `/yado-chat/<brand>/<site>/` の scoped route を追加
7. static と backend を deploy
8. `/chat` の `used_chunk_ids` で施設別 retrieval を確認

## 既知の注意点

### 1. nginx route を忘れると TIME は static だけ見える

実際に起きた不具合:

- `/yado-chat/noel/time/` の static は 200
- しかし `/yado-chat/noel/time/chat` が route 未定義で 500

### 2. `X-Original-URI` を proxy しないと backend が施設を判定できない

この場合、backend は request-scoped facility を見失い、
default の `GNSN` index に落ちる。

### 3. remote index の embedder mismatch

local で `local-hash`、remote runtime で `openai` のままだと
施設追加時に 500 になる。

したがって、新施設 index は **remote の本番 embedder 条件で再構築する**。

## 現時点の残件

- `prompt_config` の残る施設種別依存を `FacilityConfig` へ寄せるかの整理
- `semanticConsistencyLayer.js` のような施設固定メールの洗い出し
- `TIME` 用 prompt / CTA の facility-specific 化をどこまでやるかの整理
