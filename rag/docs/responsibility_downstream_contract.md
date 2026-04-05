# 責務→後段達成目標 I/F 契約（固定版）

## 目的
この文書は、各責務が「後段で何を達成するために不可欠か」をI/Fで定義する。
実装案の採否は、本契約への寄与で判断する。

---

## 1. クエリ正規化責務

### 後段達成目標
- Retrieval が正しい根拠候補をTopKに含められる状態を作る
- Coverage/Adjudication が発火可能な分類情報を供給する

### 必須I/F（出力契約）
- `question_frame`（非`general_check`を可能な限り）
- `target_dimension`（非`unknown`を可能な限り）
- `needs_context_fill`, `resolved_query_draft`（補完可否）
- `rewrite_scope` と実際の検索用クエリ

### 受け入れ基準（観測）
- `general_check` 率
- `unknown` dimension 率
- rewrite実行率（必要ケースでのみ）

### 未達時の後段影響
- coverageテンプレート不発火
- KB近傍流用（こじつけ回答）
- permission/adjudication の文脈欠落

---

## 2. Retrieval責務

### 後段達成目標
- 生成が「正しいことを言える」根拠を最低1つ持つ
- deny/escalation でも根拠提示可能にする

### 必須I/F（出力契約）
- `candidateEvidenceChunks`（TopK）
- `activeEvidenceChunks`（trialごと採用集合）
- `chunk_id`, `score`, `text/title`, `keywords`

### 受け入れ基準（観測）
- KB存在ケースでTopK正答含有率
- Top1正答率（参考）
- KB不在ケースの誤answer率（本責務単体ではなくguard連携で評価）

### 未達時の後段影響
- 誤答/こじつけ
- 根拠なしdeny
- trial増加時のノイズ拡大

---

## 3. 事実整合性責務（契約・裁定）

### 後段達成目標
- 回答が根拠と矛盾しない
- 関連はあるが厳密一致しない場合の中間経路を制御する

### 必須I/F（出力契約）
- `coverage_contract`（hard/soft属性）
- `missing_parent_topics`, `gated_missing_parent_topics`
- permission系 `exact_behavior/place/condition` と裁定結果
- `decision_reasons`, `escalation_mode`

### 受け入れ基準（観測）
- hard属性欠落でanswer通過率
- exact_support_missing時の根拠提示率
- トピック不一致時のanswer率

### 未達時の後段影響
- 「正しそうだが根拠不一致」の回答が通過
- 安全側固定文のみで説明力欠落
- coverage gateの過剰発火/過小発火

---

## 4. 意思決定充足責務（回答完成度）

### 後段達成目標
- ユーザーが次の行動を取れる情報を返す

### 必須I/F（出力契約）
- トピック別必須属性（可否/条件/費用/連絡導線 等）
- 質問種別別必須属性（availability/procedure/value/permission）
- 否定時の代替導線または問い合わせ導線

### 受け入れ基準（観測）
- 必須属性充足率（hard）
- 補足属性充足率（soft）
- QAレビューでの「目的未達」率

### 未達時の後段影響
- 事実は近いが使えない回答
- 追加質問を強制するUX低下

---

## 5. 境界ルール（責務衝突を防ぐ）

- 正規化責務は「分類と補完」まで。事実判断をしない。
- Retrieval責務は「候補提示」まで。可否判断をしない。
- 事実整合性責務は「通過/不通過判断」を担う。文体最適化をしない。
- 意思決定充足責務は「必要情報の充足」を担う。根拠改変をしない。

---

## 6. 実行順序（固定）

1. 正規化責務のI/F改善
2. KB不在/トピック不一致ガード（整合性責務）
3. Retrieval再計測（TopK正答含有率）
4. coverage/permission裁定の調整
5. 充足性（hard/soft）の最終調整

上記順を崩して局所修正を行うことを禁止する。

