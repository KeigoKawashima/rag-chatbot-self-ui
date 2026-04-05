# RAG Flow V2.2 — Mainline Guard-Lane Deployment Flow

最終更新: 2026-03-16  
由来: V2.1 の隔離 guard-lane 構成を、本線 `/chat` に接続した版

この文書は、現在 UI から到達する本線フローを説明する。
V2.1 との違いは、isolated harness 上の検証構成をそのまま mainline orchestration に接続した点にある。

## 目的

この版の目的は 3 つである。

1. UI から到達する `/chat` の最終回答で、内部語 `記載 / 明記 / 明示` を抑制する
2. 回答生成本体のレイテンシを抑えるため、通常生成は `gpt-4.1-mini` に固定する
3. 問題がある回答だけを別ノードの `gpt-4o` へ送り、guard-lane rewrite で修正する

この版では、mainline の retrieval / contract / adjudication は既存線を維持する。
新規に本線へ入れたのは、**最終回答の後段 guard-lane** だけである。

## Mermaid

```mermaid
flowchart TD
    A["ユーザー入力"] --> B["本線 query normalization<br/>rewritePolicy / permissionRisk / contracts"]
    B --> C["TopK retrieval"]
    C --> D["evidence chunks"]
    D --> E["回答生成ノード<br/>gpt-4.1-mini"]
    E --> F["mainline post-processing<br/>formatting / adjudication / observability"]
    F --> G["guard-lane 機械検知<br/>明示 / 明記 / 記載"]
    G -->|違反なし| H["最終整形済み answer"]
    G -->|違反あり| I["guard-lane rewrite ノード<br/>gpt-4o"]
    I --> H
    H --> J["/chat response"]
    J --> K["UI"]
```

## この版のポイント

### 1. guard-lane は本線後段の別ノード

この版では、回答生成ノード自身に self-review を背負わせない。

構造は次の通り。

- 回答生成ノード
  - evidence に基づいて普通に回答する
- guard-lane 機械検知
  - `記載 / 明記 / 明示` のみを検知する
- guard-lane rewrite
  - 検知された場合だけ `gpt-4o` で guest-facing wording に直す

ここで重要なのは、**retry を回答生成 JSON の中に持たない**ことだ。
retry の成否を自己申告させると、違反語の自己認識失敗に引きずられる。
そのため、検知は機械処理に分離している。

### 2. モデルの責務分離

この版でのモデル構成は次の通り。

- query analysis / retrieval 既存線: 既存 mainline のまま
- 回答生成: `RAG_ANSWER_MODEL=gpt-4.1-mini`
- guard-lane rewrite: `RAG_GUARD_REWRITE_MODEL=gpt-4o`

この意思決定の背景は以下である。

- `gpt-4o` は内部語除去や guest-facing な wording 修正に強い
- ただし回答生成本体まで `gpt-4o` にすると TPM 制限に当たりやすい
- 主要ケースでは `gpt-4.1-mini` の回答品質は維持できていた
- したがって、通常生成を `mini`、違反時だけ `4o` にするのが最適

## 本線で使う JSON スキーマ

V2.2 で新たに本線で常時使う JSON は多くない。
本線に追加したのは **guard-lane 用観測 JSON** である。

### 1. 回答生成ノード出力

回答生成ノード自体は、既存 prompt の JSON 契約を維持する。

```json
{
  "answer": "<Japanese answer>",
  "citations": ["HKN..."],
  "escalation": false,
  "escalation_mode": "none|full_contact|partial_answer_with_contact",
  "answer_condition_type": "universal|conditional",
  "support_strength_type": "strict|soft"
}
```

追加的に debug 時のみ、

- `reasoning_note`
- `support_assessment`

などを持つ。

### 2. guard-lane detection

guard-lane の機械検知は、単一責務である。

```json
{
  "banned_internal_wording_detected": true
}
```

ここで見るのは次の語のみ。

- `記載`
- `明記`
- `明示`

### 3. guard-lane rewrite result

違反時だけ、別ノードで rewrite する。

```json
{
  "answer": "<guard-lane 後の最終回答>",
  "detection": {
    "banned_internal_wording_detected": true
  },
  "rewrite": {
    "retried_for_internal_wording": true,
    "retry_raw_answer": "<4o raw rewrite output>"
  }
}
```

最終的には `finalResult.answer` にこの `answer` を戻す。

## なぜ内部語を禁止するか

内部語禁止は tone の好みではなく、product risk 制御である。

禁止理由:

1. ユーザーに内部資料の存在を示唆する
2. `その資料を見せてください` という要求を誘発する
3. しかしチャット側には KB を開示する権限がない
4. その結果、対応不能なクレーム経路を作る

したがって、次のような説明はさせない。

- `記載がありません`
- `明記されていません`
- `明示されていません`
- `資料上確認できません`

代わりに、

- `この場では確認できません`
- `不明です`

のように、**顧客向けの結果だけ**を伝える。

## 本線実装で何を変えたか

### 1. `callOpenAIForJson` のモデル override

本線で `gpt-4.1-mini` と `gpt-4o` を役割分離するため、
`callOpenAIForJson()` は `model` 引数を取れるようにした。

これにより、

- 通常 answer generation
- guard-lane rewrite

で別モデルを使える。

### 2. `guardLane.js` を新設

新規モジュール:

- [guardLane.js](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/src/answerer/guardLane.js)

責務:

- internal wording の機械検知
- 必要時のみ `gpt-4o` rewrite
- 最終回答の sanitize / soft-contact 補完

### 3. `answerer.js` には接続だけを追加

AGENTS 原則に従い、`answerer.js` には新しい大きなロジックを置いていない。
追加したのは以下だけである。

- `guardLane.js` の require
- `callOpenAIForJson()` の `model` override
- 最終 `respond()` の直前で `applyGuardLane()` を実行
- `phase_timing_ms.guard_lane`
- debug 時の `debug_guard_lane`

## 観測可能性

この版では、mainline debug に次が追加される。

- `debug_guard_lane`
  - detection
  - rewrite
- `phase_timing_ms.guard_lane`

つまり、

- 一次回答で違反語が出たか
- rewrite が走ったか
- 最終回答がどう変わったか

をログで追える。

## V2.1 との関係

V2.1 は isolated harness の検証版である。
V2.2 はそのうち、**本線に安全に戻せる部分だけを先に反映した版**である。

まだ V2.2 に入れていないもの:

- isolated harness 側の自然言語プローブ全体
- retrieval_intent の独立ノード化
- generation_handoff の全面採用

理由:

- それらを一気に本線へ戻すと比較不能になる
- まずは回答末端の品質問題を UI 側で改善する方が安全

## 現時点の判断

この版は、**本線デプロイ可能版** として扱う。

前提:

- retrieval / contract / permission-sensitive 既存線は維持
- 回答生成は `mini`
- internal wording だけを後段の `4o` guard-lane で修正

このため、UI から見える改善は次に集中する。

- `記載 / 明記 / 明示` の抑制
- contact wording の自然化
- answer formatting の安定化

一方で、`Q23` のような recommendation 系や、自然言語プローブ起点の全面刷新は、引き続き次段階の課題として残す。
