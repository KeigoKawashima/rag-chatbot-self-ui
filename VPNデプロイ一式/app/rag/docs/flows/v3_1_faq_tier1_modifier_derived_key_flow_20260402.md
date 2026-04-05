# RAG Flow V3.1 — FAQ Tier1 Modifier / Derived-Key Flow

最終更新: 2026-04-03  
由来: V3 FAQ Tier1 Multi-Chance Flow を基礎に、modifier 正規化 (`#1'-c`) と derived topic key 規約を導入した版

この文書は、2026-04-03 時点の mainline `/chat` における Tier1 FAQ selector の拡張を説明する。  
V3 との違いは、FAQ selector が `main topic` だけでなく `modifier` と `condition` を分離観測し、`derived_topic_key` を構造的に組み立てられるようになった点にある。

2026-04-03 追記として、canonical modifier は Tier1 selector 上で `condition` に近い重みで扱う。canonical modifier が立った query は、対応する derived FAQ が存在しない限り base FAQ に自動フォールバックせず Tier2 を基本とする。

## Mermaid

```mermaid
flowchart TD
    A["ユーザー入力"] --> B["retrieval 用正規化<br/>pre_rewrite_machine / query_completeness / rewrite_scope / followup_rewrite"]
    B --> C["normalized query / cheap signals"]
    C --> D["#1 conditional gate<br/>LLM-first"]
    C --> E["#1' semantic normalization gate<br/>main topic canonicalization"]
    C --> F["#1'-c modifier normalization gate<br/>audience_modifiers / subject_modifiers"]

    E --> G["canonical main topic keys"]
    F --> H["canonical modifier keys"]
    D --> I["condition topic / block flags"]

    G --> J["FAQ precheck<br/>derived_topic_keys generation"]
    H --> J
    I --> J

    J -->|hit and direct fit| K["Tier1 fixed answer"]
    J -->|hit but blocked or unfit| L["自然言語プローブ #2"]
    J -->|miss| L

    L --> M["retrieval_intent / generation_handoff"]
    M --> N["TopK retrieval"]
    N --> O["回答生成"]
    O --> P["guard lane / formatting / escalation"]
    P --> Q["最終回答"]
```

## Mermaid (Implementation-Faithful)

```mermaid
flowchart TD
    A["user query"] --> B["pre_rewrite_machine"]
    B --> C["query_completeness / rewrite_scope"]
    C --> D["followup_rewrite"]
    D --> E["normalized query"]

    E --> F["heuristic topic keys"]
    E --> G["#1 conditional gate"]
    E --> H["#1' semantic normalization gate"]
    E --> I["#1'-c modifier normalization gate"]

    H --> J["canonical main topic keys"]
    I --> K["canonical modifier keys"]
    G --> L["condition_topic / blocked flags"]

    F --> M["FAQ topic precheck"]
    J --> M
    K --> M
    L --> M

    M --> N["selected_faq_id / match_layer / derived_topic_keys"]
    N --> O["FAQ direct-fit gate"]

    O -->|direct_faq_fit=true and not blocked| P["Tier1 fixed answer"]
    O -->|direct_faq_fit=false| Q["fit_gap_type / missing_focus_noun_phrases"]
    O -->|blocked| R["Tier1 blocked"]
    Q --> S["natural language probe #2"]
    R --> S
    M -->|miss| S

    S --> T["isolated probe result"]
    T --> U["retrieval_intent"]
    T --> V["generation_handoff"]
    U --> W["TopK retrieval"]
    W --> X["evidence chunks"]
    V --> Y["LLM answer generation"]
    X --> Y

    Y --> Z["decision_type / escalation_mode"]
    Z --> AA["isolatedResultFinalizer"]
    AA --> AB["answerFormatting / final answer"]
```

この図は、現在の mainline `/chat` における FAQ Tier1 入口から Tier2 handoff までの主要責務を、実装に寄せて表したものである。  
`#1'-c` は `main topic` の代替ではなく、`modifier` を観測・正規化して precheck に渡す層として扱う。

## この版の目的

1. broad FAQ を無理に増やさず、`modifier` を分離して Tier1 の誤吸着を減らす  
2. `main / modifier / condition` を使って派生FAQ候補を構造的に表現する  
3. `direct_faq_fit=false` の時に、FAQ が閉じていない焦点を後段へ引き継げるようにする  
4. child/baby のように main topic 化しづらい query class を、modifier-first で観測可能にする  

## V3 からの変更点

### 1. modifier normalization gate (`#1'-c`) の追加

V3 では `main topic` と `condition topic` を中心に Tier1 selector を構成していた。  
V3.1 では、その中間層として `modifier` を導入した。

この層の責務は次の通り。

- `audience_modifiers`
- `subject_modifiers`

を抽出し、canonical key に正規化すること。

現時点で少なくとも以下のクラスを観測対象とする。

- `child`
- `large_dog`
- `non_dog_pet`
- `tattoo`
- `commercial`
- `per_person`
- `per_night`

重要なのは、この層は **main topic を置き換えるものではない** こと。

例:

- `子供用の食器や割れないコップはありますか？`
  - main: `kitchen`
  - modifier: `child`
- `大型犬でも宿泊可能ですか？`
  - main: `pet`
  - modifier: `large_dog`
- `タトゥーがあっても温泉に入れますか？`
  - main: `bath`
  - modifier: `tattoo`

### 2. derived topic key の完成規約

Tier1 selector / FAQ catalog 間で共有する完成キーの規約を固定する。

基本形:

- `{main}_{modifier}_{condition}`

内部では以下を分離して保持する。

- `main_topic`
- `modifier_keys[]`
- `condition_topic`

この3つから `derived_topic_keys[]` を生成する。

加えて、複数 main key がいずれも既知であり、1本の固定回答に自然に統合できる場合だけ combined FAQ key を許可する。

例:

- `checkin + checkout -> checkin_checkout`
- `checkin_early + checkout_late -> checkin_early_checkout_late`

一方で、

- 一部だけ既知で一部が未確認
- 1本の固定回答にまとめると主眼がぼける

場合は combined FAQ を作らず、既知部分は FAQ / 残りは Tier2 handoff に分ける。

### 3. null-main fallback 規約

`main_topic` が立たないが FAQ として意味を持つ query を扱うため、V3.1 では次の fallback を導入した。

- `{null}_{modifier}_{condition} -> {modifier}_{condition}`
- `{main}_{null}_{condition} -> {main}_{condition}`
- `{main}_{modifier}_{null} -> {main}_{modifier}`

ただし、以下は **まだ採用しない**。

- `{null}_{modifier}_{null} -> {modifier}`

理由:

- `modifier` 単独で FAQ へ落とすと誤吸着しやすい
- `large_dog`
- `tattoo`
- `commercial`

のような query class は、まだ main topic との組合せ前提で扱う方が安全である

### 4. `direct_faq_fit` の gap 出力

V3 でも `direct_faq_fit` は存在したが、V3.1 では **なぜ閉じないか** を後段へ引き継げるようにした。

`direct_faq_fit=false` の時、少なくとも次を返す。

- `fit_gap_type`
  - `missing_subpart`
  - `missing_condition`
  - `scope_mismatch`
  - `unknown`
- `missing_focus_noun_phrases[]`

例:

- `プロジェクターやスクリーン、音響設備はありますか？`
  - `selected_faq_id = projector`
  - `missing_focus_noun_phrases = ["音響設備"]`

この情報は、将来

- 部分未確認文
- Tier2 handoff
- FAQ 派生設計

に使う。

## child / baby 系に対する現時点の設計判断

V3.1 では `baby_items` を broad main topic としては採用しない。

理由:

- child/baby 系 query は `#1` で安定して同一 main topic に乗っていない
- `kitchen`
- `pricing_basic`
- `guest_capacity`
- 個別名詞
- no topic

に散っている

したがって、現時点の正しい扱いは:

- child/baby はまず `modifier=child`
- main topic は `kitchen` / `pricing_basic` / `guest_capacity` など施設事実に近い軸

とする

例:

- `幼児は無料ですか？`
  - main: `null`
  - modifier: `child`
  - condition: `free`
  - fallback derived key: `child_free`

## 現在の FAQ selector まわりの観測点

V3.1 では、Tier1 まわりを次で追える。

- `debug_retrieval.faq_tier1.semantic_gate`
- `debug_retrieval.faq_tier1.modifier_gate_c`
- `debug_retrieval.faq_tier1.conditional_gate`
- `debug_retrieval.faq_tier1.precheck`
- `debug_retrieval.faq_tier1.route`
- `debug_retrieval.faq_tier1.direct_fit_gate`

特に新規に見るべきもの:

- `debug_retrieval.faq_tier1.modifier_gate_c.audience_modifiers`
- `debug_retrieval.faq_tier1.modifier_gate_c.subject_modifiers`
- `debug_retrieval.faq_tier1.precheck.modifier_keys`
- `debug_retrieval.faq_tier1.precheck.derived_topic_keys`
- `debug_retrieval.faq_tier1.direct_fit_gate.fit_gap_type`
- `debug_retrieval.faq_tier1.direct_fit_gate.missing_focus_noun_phrases`

timing:

- `phase_timing_ms.faq_modifier_gate_c_ms`

## この版で入った FAQ selector 上の意味

### 1. 通常FAQと派生FAQの接続が明示化された

V3 では FAQ id と `query_topic_keys[]` の接続が中心だった。  
V3.1 では、そこに `modifier` と `condition` を加えることで、

- 通常FAQ
- 派生FAQ
- Tier2/Tier3 維持

の境界を、query class ごとに後から整理しやすくなった。

### 2. Tier1 の誤吸着を観測しやすくなった

例:

- `赤ちゃんのベビーチェアやベビー食器はありますか？`
  - main: `kitchen`
  - modifier: `child`
  - noun phrase: `ベビーチェア`

この時、`kitchen` FAQ で無理に閉じると誤吸着だが、V3.1 では

- modifier
- missing noun phrase

が見えるため、誤吸着を backlog 化しやすい。

## この版の前提

- cheap signal は補助であり、FAQ selector の正系契約は `main / modifier / condition` の組で考える
- `modifier_gate_c` は観測と canonicalization の層であり、個別 query patch の層ではない
- `condition_topic` と `modifier` は別物として扱う
  - `rain / winter / bad_weather` は原則 `condition_topic`
  - `child / tattoo / large_dog / commercial / per_person` は原則 `modifier`
- `{null}_{modifier}_{null}` は時期尚早なので無効のままにする

## Tier1 backlog の切り方

V3.1 では、Tier1 改善 backlog に入れる対象を明確に制限する。

- まず各 query class について、
  - `本来 Tier1 で閉じるべきか`
  - `最初から Tier2/Tier3 で扱うべきか`
  を切る
- 個別事情
- KB不足
- retrieval / interpretation 問題

は Tier1 backlog ではなく、Tier2/Tier3 側の責務として扱う

その上で、

- `本来 Tier1 で閉じるべきなのに閉じていない`

ケースだけを FAQ 改善 backlog に入れる

この時、原因帰結は次の2つに限定する。

1. `key の問題`
   - `main / modifier / condition` から導出される完成キーが未整備
   - あるいは selector がその完成キーへ着地できていない
2. `文面の問題`
   - key は正しい
   - しかし FAQ 文面単体では query の主眼を閉じられない
   - その結果 `direct_faq_fit=false` になる

この整理により、Tier1 の議論は

- `key を足すべきか`
- `文面を足すべきか`

のどちらかに畳めるようにする。

## modifier が立った時の Tier1 原則

V3.1 では、canonical modifier が観測された query に対して次を原則とする。

- `derived key` が FAQ catalog に存在するときだけ、その派生FAQを Tier1 候補にする
- `derived key` が存在しない場合は、原則 Tier2 に落とす
- raw noun phrase が見えているだけでは、この原則を発火させない

例:

- `bbq + food`
  - `bbq_food` が未整備なら Tier2
- `pet + fee`
  - `pet_fee` が未整備なら Tier2
- `kitchen + capacity`
  - `kitchen_capacity` が未整備なら Tier2

`modifier_requires_derived_match` は canonical modifier を基準に発火させる。  
そのため、raw noun phrase が観測されるだけの query を過剰に Tier2 へ落とさない。

## `#1'-b` の置換規律

V3.1 では、`#1'-b heuristic topic adjudication gate` の置換規律を次とする。

- `replace` は「heuristic main topic が主語として誤り」の時だけ許可する
- `料金`
- `食材`
- `人数分`
- `音響設備`

のような generic aspect を理由に、specific main topic を generic topic へ潰してはならない

そのような query は、

- `keep_main_and_add_modifier`

を優先し、

- main は保持
- aspect は modifier に落とす

とする

例:

- `ペットの宿泊料金`
  - `pet + fee`
- `BBQ用の食材`
  - `bbq + food`
- `食器やカトラリーは最大何名分`
  - `kitchen + capacity`

## combined FAQ の原則（2026-04-03 追記）

combined FAQ は、複数 main key を1本の固定回答へまとめる特例である。  
許可条件は次の2つ。

1. 関与する main key がいずれも既知である
2. それらを1本にまとめても、回答の主眼がぼけず自然である

許容例:

- `checkin + checkout`
- `checkin_early + checkout_late`

非許容例:

- `ベビーチェア + ベビー食器`
  - `ベビー食器` は既知
  - `ベビーチェア` は未確認
  - よって combined FAQ は作らず、既知部分のみ FAQ / 未確認部分は Tier2 handoff にする
- `食器やカトラリーは最大何名分`
  - `kitchen + capacity`

## 現時点で確認済みの成立例

- `child_free`
  - `raw_main_topic_keys = []`
  - `audience_modifiers = ["child"]`
  - `condition_topic = "free"`
  - `derived_topic_keys = ["child_free"]`

- `pet_large_dog`
  - main: `pet`
  - modifier: `large_dog`

- `bath_tattoo`
  - main: `bath`
  - modifier: `tattoo`

ただし、FAQ catalog に実際に入れるのは **SoT があるものだけ** とする。

## 残課題

1. `modifier_gate_c` を live 本番ログで観測し、child 系 query の安定性を確認すること  
2. `direct_faq_fit=false` 時の `missing_focus_noun_phrases` を Tier2 answer / escalation に実際に使うこと  
3. `pet_large_dog` / `bath_tattoo` のような高ROI派生FAQについて、SoT を確認した上で catalog 追加すること  
4. `blocked FAQ candidate` を
   - 通常FAQ拡張
   - 派生FAQ
   - Tier2/Tier3維持
   - low_priority_nonessential
   に再仕分けすること  
