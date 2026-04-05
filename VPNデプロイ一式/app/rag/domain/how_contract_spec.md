# HOW / Contract 責務仕様書

作成日: 2026-03-13

## 優先順位ルール（不変）

回答生成時の制約適用順序：

1. **事実拘束** — KBに根拠のある事実のみ回答する。推論・補完・一般知識による回答は禁止。
2. **安全** — 禁止事項・制約は必ず伝える。安全に関わる制約を緩和しない。
3. **HOW** — answer_expectation（yes/no first, condition_branch 等）に従って回答構造を整形する。
4. **文体整形** — 自然な日本語散文・適切な敬語・体言止めなし。

優先順位が競合する場合は常に上位ルールを優先する。

---

## HOW の適用範囲（境界定義）

| 区分 | 責務 | 現在の実装箇所 |
|------|------|--------------|
| **HOW** | フォーマット・文体・回答構造（yes/no先行、条件分岐構造） | `prompt.js` 各 `user_goal_answer_expectation` ルール |
| **Contract（完全性）** | 何を含めるか・何を省くか（ALL conditions, ALL alternatives） | ← 将来 `contractBuilder.js` へ移行（現在は `prompt.js` に暫定配置） |

### HOW に含まれるもの（現状維持）
- `answer_expectation` に基づく回答の開始形式
- 条件分岐の可視化方法
- 文体・散文形式・体言止め禁止

### Contract に含まれるもの（将来移行）
- "Include ALL conditions" 要件（現在 `prompt.js` L109 に暫定配置、TODO マーク済み）
- "For each branch include costs/timing" 要件（現在 `prompt.js` L114 に暫定配置、TODO マーク済み）

---

## user_goal フォールバック仕様

LLM による user_goal 分類（queryAnalysisShadow）が取得できない場合、
`inferUserGoalHeuristic(query)` によって決定論的にフォールバックする。

**フォールバック優先度（上から順に評価）：**

1. `recommendation` — おすすめ・ランチ・観光スポット系キーワード
2. `reassurance` — 不安・心配・安全確認系キーワード
3. `rule_confirmation` — 禁止・許可確認・してもいい系
4. `practical_planning` + `condition_branch` — アーリーチェックイン/レイトチェックアウト/キャンセル
5. `practical_planning` + `simple_fact` — 何時・料金・何台等の事実確認
6. `availability_check` — できますか/可能ですか/ありますか
7. `practical_planning` + `principle_then_detail` — デフォルト

**保証**: このフォールバックにより、user_goal が null になることはない。

---

## 検証レイヤー定義（二層）

### Layer 1: 契約充足（既存）
- 実装: `semanticConsistencyLayer.js` → `evaluateCoverageContract()`
- 目的: 必要なトピック（negative_answer, alternative_resolution, condition_branch_coverage 等）が回答に含まれているか
- アクション: 不足時はリトライ

### Layer 2: HOW 適合（新規追加）
- 実装: `semanticConsistencyLayer.js` → `validateHowCompliance()`
- 目的: answer_expectation に対する実際の回答形式の適合性確認
- アクション: **現時点は DEBUG 出力のみ**（リトライゲートとしては使用しない）
- 理由: 誤検出リスクを慎重に評価してからゲート化を検討する

### HOW 適合チェック内容

| answer_expectation | チェック内容 | violation キー |
|-------------------|------------|----------------|
| `yes_no_with_detail` | 回答がはい/できます/いいえ/できません 等で始まっているか | `yes_no_expected_but_not_found` |
| `condition_branch` | 回答に「場合は/によって/際は」等の分岐指示語があるか | `condition_branch_expected_but_not_found` |

---

## 変更履歴

| 日付 | 内容 |
|------|------|
| 2026-03-13 | 初版作成。4点設計決定を確定。 |
