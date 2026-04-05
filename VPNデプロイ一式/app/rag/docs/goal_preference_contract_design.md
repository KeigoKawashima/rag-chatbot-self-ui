# Goal/Preference 起点の契約JSON設計（本命メモ）

## なぜこの設計が必要か
最終回答の品質は、回答文の上手さではなく「回答骨子の安定性」で決まる。
骨子が不安定なままRerank/HyDE/モデル強化を行っても、こじ付け回答と情報欠落は残る。

この設計の中心は以下の2点:
- ユーザー質問への直接回答
- 意思決定に必要な情報の充足

---

## 現在の障害（棚卸し）

### 1) 責務重複
- `topic_keys` と `frame:dimension trigger` が同じ発火責務を重複して持つ
- どちらが主経路か曖昧で、修正効果が読みにくい

### 2) 目的/希望の未固定
- 現状の契約は topic/attribute 側に偏り、ユーザー意図の達成判定が弱い
- 「直接回答はできるが意思決定に不足」が発生しやすい

### 3) 契約判定の不安定性
- 文面依存の充足判定が残るため、もっともらしい誤答が通る
- hard/soft の境界が暗黙知化しやすい

### 4) 先に機能追加しすぎるリスク
- 中間設計が未固定のまま HyDE/追加分類を入れると複雑化が先行
- 調査・回帰の観測が困難になる

---

## シンプル化方針（削るべきもの）
- まず「発火責務の一本化」前にトリガー経路を増やさない
- topic語彙の個別追加を主戦略にしない
- 後段の文面整形で根本問題を解決しようとしない

---

## JSONを2層に分離する（中間JSON / 契約JSON）

## 1. 中間JSON（推論誘導用）
LLMに思考ステップを誘導するための一時構造。最終契約に全部は引き継がない。

```json
{
  "intent_decomposition": {
    "primary_goal": "",
    "user_preference": "",
    "question_interpretation": [],
    "goal_status": {
      "primary_goal_met": false,
      "preference_met": false
    },
    "missing_for_decision": []
  }
}
```

用途:
- 「何を聞いているか」ではなく「何を達成したいか」を固定
- `missing_for_decision` を後段契約に写像する元情報にする

## 2. 契約JSON（最終拘束用）
後段の判定・再試行・エスカレーションに使う安定I/F。

```json
{
  "answer_contract": {
    "direct_answer": {
      "status": "yes|no|conditional|unknown",
      "answer_text_constraint": []
    },
    "decision_support": {
      "required_items": [],
      "missing_items": [],
      "must_include_alternatives": false
    },
    "evidence_scope": {
      "must_cite": true,
      "topic_aligned": true
    }
  }
}
```

---

## どの時点でどのJSONが必要か（処理順）

1. クエリ理解（正規化/分類）
- 出力: `question_frame`, `target_dimension`, `normalized_query`

2. 中間JSON生成（intent_decomposition）
- 出力: `primary_goal`, `user_preference`, `missing_for_decision`

3. Retrieval
- 出力: candidate chunks（TopK）

4. 契約JSON生成
- 入力: 中間JSON + retrieval evidence
- 出力: `direct_answer`, `required_items`, `must_include_alternatives`

5. 生成・裁定
- 契約JSONを満たす回答を生成
- 未充足なら retry or escalation

6. 後段整形
- 文面調整のみ（事実・契約を改変しない）

---

## 実装判断基準（このフェーズで守ること）
- 先に `primary_goal / user_preference / missing_for_decision` の安定率を測る
- 次に `required_items` 充足率を測る
- その後にモデル強化（上位モデル起用）を検討する

順序を逆にしないこと:
- モデルを上げる前に、契約I/Fが安定していることを確認する

---

## フェーズ完了条件
- 直接回答と意思決定支援の2軸が契約JSONで分離されている
- 回帰分析で `required_items` の hard項目未充足 answer が抑制される
- 中間JSONの一部が不安定でも、契約JSON側で最終判断が揺れない

