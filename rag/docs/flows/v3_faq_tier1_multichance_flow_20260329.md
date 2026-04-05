# RAG Flow V3 — FAQ Tier1 Multi-Chance Flow

最終更新: 2026-03-29  
由来: V2.3 mainline を基礎に、Tier1 固定回答レイヤーと `#1'` semantic normalization gate を本線へ導入した版

この文書は、2026-03-29 時点の現行 mainline `/chat` の責務分離を説明する。  
V2.3 との違いは、FAQ Tier1 を retrieval / generation より前に多段で差し込み、通常質問を direct-hit で閉じられるようにした点にある。

## Mermaid

```mermaid
flowchart TD
    A["ユーザー入力"] --> B["retrieval 用正規化<br/>pre_rewrite_machine / query_completeness / rewrite_scope / followup_rewrite"]
    B --> C["normalized query / cheap signals"]
    C --> D["#1 conditional gate<br/>LLM-first"]
    C --> E["#1' semantic normalization gate<br/>operational equivalence"]

    E -->|safe| F["promoted main topic keys"]
    E -->|unsafe| G["derived main topic keys"]

    F --> H["FAQ selector #1 precheck"]
    G --> H
    D --> H

    H -->|hit and not blocked| I["Tier1 fixed answer"]
    H -->|miss or blocked| J["自然言語プローブ #2"]

    J --> K["retrieval_intent 生成"]
    K --> L["TopK retrieval"]
    L --> M["evidence chunks"]
    J --> N["generation_handoff"]
    M --> O["回答生成"]
    N --> O

    O --> P["guard lane / answerFormatting"]
    P --> Q["最終回答"]
```

## この版の目的

1. 通常質問を Tier1 で早く閉じる  
2. conditional / personal context を Tier1 直返しから安全に外す  
3. canonical rule keyword が表層に出ていない query を、意味不変なら早い段で正規化する  
4. Tier1 miss / blocked の時は従来どおり V2 系の probe + retrieval + generation に流す  

## V2.3 からの変更点

### 1. FAQ selector #1 の追加

通常質問の direct-hit 用に、FAQ レコードと query-derived signal を照合する precheck を追加した。

- FAQ レコードは `query_topic_keys[]` を持つ
- 同じ key を複数 FAQ が所有することは禁止
- `single_topic_key_match` の時だけ Tier1 固定回答を返す

この層は cheap path であり、full natural language probe を回さない。

### 2. conditional gate (#1) の追加

Tier1 直返しが危険な query を先に block する。

主に見るもの:

- `reason_or_condition_is_personal_context`
- `answer_changes_if_reasons_or_conditions_removed`
- `condition_topic`
- `should_block_base_faq_direct`

この層は LLM-first で動き、heuristic は fallback に限定する。

現在の `condition_topic` は少なくとも以下を返す。

- `rain`
- `free`
- `generic_condition`
- `""`

### 3. semantic normalization gate (#1') の追加

表層に canonical rule keyword が出ていなくても、施設運用上同じルール束で処理できるなら、canonical topic に読み替える。

判定基準は semantic similarity ではなく operational equivalence である。

- 適用ルール
- 判断基準
- 必要条件
- 回答骨子

が変わらない時だけ `semantic_normalization_safe=true` にする。

例:

- `サプライズで事前入室して飾り付けしたい` → `checkin_early`
- `雨の日に気をつけることはありますか？` → unsafe

### 4. promoted main topic の導入

`#1'` が safe と判断した canonical topic は、cheap suggestion のままではなく promoted main topic として扱う。

ただし、これは raw heuristic の昇格ではない。

- pre_rewrite_machine の提案
- `#1'` の operational equivalence 判定

を通ったものだけ main topic に昇格する。

## 現在の #1 direct-hit 対象

2026-03-29 時点の direct-hit 対象は以下。

- `checkin`
- `checkin_early`
- `checkout`
- `checkout_late`
- `bbq`
- `receipt`
- `wifi`
- `kitchen`
- `id_card_requirement`
- `smoking_rule`
- `laundry`
- `cancel_policy`
- `projector`
- `transport_taxi`

`coupon` は fixed answer はあるが、cheap path で key が立たないため後回し。

## 現在のログ観測点

Tier1 まわりは以下を追えば責務分離が見える。

- `debug_retrieval.heuristic_topic_keys`
- `debug_retrieval.pre_rewrite_machine`
- `debug_retrieval.query_completeness`
- `debug_retrieval.rewrite_scope`
- `debug_retrieval.followup_rewrite`
- `debug_retrieval.faq_tier1.semantic_gate`
- `debug_retrieval.faq_tier1.conditional_gate`
- `debug_retrieval.faq_tier1.conditional_gate_candidates`
- `debug_retrieval.faq_tier1.precheck`
- `debug_retrieval.faq_tier1.route`

`#1'` 由来の昇格は特に次で追う。

- `debug_retrieval.pre_rewrite_machine.promoted_main_topic_keys`
- `debug_retrieval.pre_rewrite_machine.main_topic_promotion`
- `debug_retrieval.faq_tier1.precheck.main_topic_source = "semantic_gate_promoted"`

raw / normalized の両候補で `#1` を見た時は、次で比較できる。

- `debug_retrieval.faq_tier1.conditional_gate_candidates.raw`
- `debug_retrieval.faq_tier1.conditional_gate_candidates.normalized`

## レイテンシ上の意味

Tier1 hit の時は、以下を skip する。

- full natural language probe (#2)
- retrieval
- answer generation

事実ベースで確認できている数値は 2 系統ある。

### 1. ローカル対照実験

対象:

- `プロジェクターはありますか？`
- 3 パス平均

結果:

- before: `1300.7ms`
- after: `140.7ms`
- delta: `1160.0ms`

内訳:

- before avg `natural_language_probe_ms`: `660.7ms`
- after avg `natural_language_probe_ms`: `0.0ms`

根拠:

- [faq_selector1_latency_2026-03-28.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/faq_tier1/faq_selector1_latency_2026-03-28.md)

### 2. 本番 HTTP 往復込み実測

対象:

- `プロジェクターはありますか？`
- `BBQはできますか？`

結果:

- `プロジェクターはありますか？`
  - 3 パス平均: 約 `2.10s`
- `BBQはできますか？`
  - 3 パス平均: 約 `9.63s`

解釈:

- Tier1 direct-hit は、実機体感でも Tier2 より大幅に短い
- ただし `140.7ms` は backend ローカル対照値であり、通信や描画を含む最終体感値ではない

## この版の前提

- cheap signal は補助であり、最終意図確定の正系ではない
- `topic_keys.json` は V0 系の残骸を含む coarse signal であり、正系 schema としては扱わない
- `#1` は direct-hit と block の責務に限定する
- `#1'` は canonical keyword への安全な読み替えだけを見る
- `#2` は cheap path で拾えない query を semantic に吸収する本命経路である

## 残課題

1. `#2` から `derived_topic_key` を返す仕様  
2. `事前入室` 系を `checkin_early` に吸収する semantic path の本線化  
3. `coupon` を selector #1 に上げるための cheap signal 設計  
4. 500 問回帰で heuristic / promoted main topic / Tier1 hit の壊れ方を観測すること  
