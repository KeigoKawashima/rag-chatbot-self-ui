# Codex指示書 — user_goal HOW契約アーキテクチャ追加

## 変更の意図（1文で要約してから実装すること）
クエリ分析LLMに「ユーザーの裏の目的（user_goal）」を推論させ、回答生成LLMへのHOW契約として渡すことで、回答の抽象度・トーンを質問の文脈に合わせて制御できる構造にする。

---

## 変更禁止項目
- 既存の契約JSON（condition_contract / coverage_contract / prohibition_contract 等）の動作は変更しない
- `testMode` パスを変更しない（`buildMockLlmJson` には一切手を加えない）
- `RAG_QUERY_ANALYSIS_ADOPT_INTENT` が false の場合の動作は変更しない
- 既存フィールド（intent_flags / topic_keys / subject_anchor 等）の正規化ロジックを変更しない
- 上記以外の answerer.js ロジック（retrieval / scoring / escalation 判定等）は一切変更しない
- 最適化・リファクタリングは禁止。指定箇所のみ最小変更すること

## 確認必須項目
- 変更前に `git diff --stat` でベースラインを確認
- 各ステップ後に構文エラーがないこと（`node --check rag/src/answerer/answerer.js`）
- 回帰テストを最後に実行: `RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node scripts/run_regression_batch_20260304.mjs`
- 合格基準: answer=31 / deny=4 / escalation=3 / clarification=0
- 毎回の出力で `git diff --stat` と `git diff` を必ず出力

---

## 変更対象ファイル

```
rag/src/answerer/prompt.js       （3箇所変更）
rag/src/answerer/answerer.js     （4箇所変更）
```

---

## PART 1: prompt.js の変更

### 変更1-A: COMMON_SYSTEM_PROMPT_LINES にHOW指示を追加

**場所**: `COMMON_SYSTEM_PROMPT_LINES` 配列の末尾（`];` の直前）

現在の末尾付近:
```javascript
  '30b) In the normal answer path, support_strength_type must be exactly one of: "strict", "soft". Use "strict" for direct factual answers such as time, count, price, fee status, floor/location facts, or explicit yes/no availability. Use "soft" only when the user asks about practical use-case fit and the evidence supports likely use but not a hard performance guarantee.',
];
```

この行の**直前**に以下を挿入:
```javascript
  'If user_goal fields are provided, use them to calibrate the answer focus, abstraction level, and tone.',
  'When user_goal_primary_need is "reassurance": the user has a concern or anxiety. Acknowledge it naturally, then include any available mitigating information (countermeasures, available facilities, reassuring context). Do not amplify anxiety. Do not open with a negative statement alone.',
  'When user_goal_primary_need is "rule_confirmation": lead with the governing principle or category-level rule. If multiple specific prohibited items share a common principle (e.g., 火気禁止), state the principle rather than listing all specific items the user did not ask about. Do not enumerate specific prohibited items the user did not mention unless listing them is necessary to avoid a materially misleading answer.',
  'When user_goal_primary_need is "availability_check": answer availability first with a clear yes or no, then add the single most important condition or limitation from the evidence.',
  'When user_goal_primary_need is "practical_planning": provide actionable, concrete information the user can use to prepare (times, locations, procedures, costs).',
  'When user_goal_primary_need is "recommendation": answer only if the evidence explicitly supports a recommendation. Otherwise escalate.',
  'Use user_goal_summary_ja to understand the underlying concern behind the query. Shape the answer to address that underlying concern, not just the literal surface question.',
  'When user_goal_answer_expectation is "yes_no_with_detail": begin with a clear yes-or-no statement, then add the most relevant supporting detail or condition in one or two sentences.',
  'When user_goal_answer_expectation is "principle_then_detail": state the governing rule or principle first, then add specific details only if they add meaningful value.',
  'When user_goal_answer_expectation is "condition_branch": structure the answer to show how a deciding condition determines the outcome. Do not collapse branches.',
  'When user_goal_answer_expectation is "simple_fact": answer concisely with the requested fact. Do not pad with unnecessary context.',
  'Do not volunteer specific prohibited items or restrictions the user did not ask about. If such items share a common category principle that is relevant, state the principle instead of the enumeration.',
  'The answer field must be written as complete, natural Japanese prose sentences. Do not copy bullet-point items or telegraphic fragments from chunk text verbatim. Even when chunk evidence is formatted as bullet lists, rewrite each relevant point as a complete, polite sentence.',
  'Do not use 体言止め（nominal endings）in the answer field. End sentences with verb or adjective forms (〜です, 〜ます, 〜ません, 〜できます, 〜ております).',
  'Do not output a list starting with「・」「-」or similar bullet markers in the answer field. Use paragraphs of full sentences. Exception: when the query explicitly asks for a list of items (e.g., 「何が用意されていますか」), a structured list is acceptable.',
```

---

### 変更1-B: buildQueryAnalysisSystemPrompt() にuser_goalスキーマ追加

**場所**: `buildQueryAnalysisSystemPrompt()` 関数内

現在の「Required top-level keys:」セクション:
```javascript
    'Required top-level keys:',
    '- query_completeness',
    '- rewrite_scope',
    '- rewrite_candidates',
    '- topic_keys',
    '- subject_anchor',
    '- intent_flags',
    '- conduct_risk_category',
    '- is_multi_question',
    '- unit_detected',
```

この直後（`'Schema requirements:'` の直前）に以下を追加:
```javascript
    '- user_goal',
```

現在の「Schema requirements:」セクションの末尾:
```javascript
    '9) unit_detected: string (empty if none)',
```

この直後に以下を追加:
```javascript
    '10) user_goal: {"primary_need": string, "summary_ja": string, "answer_expectation": string}',
    'user_goal.primary_need must be exactly one of: "availability_check", "rule_confirmation", "practical_planning", "reassurance", "recommendation"',
    '  - availability_check: user wants to know if something is available or possible (BBQ, サウナ, Wi-Fi, etc.)',
    '  - rule_confirmation: user wants to confirm a rule, restriction, or prohibition (花火, 喫煙, ペット可否, etc.)',
    '  - practical_planning: user is planning logistics and needs concrete facts (チェックイン時刻, アクセス, 駐車, 料金, etc.)',
    '  - reassurance: user has a concern or anxiety and wants to be reassured (虫, 坂道, 騒音, 寒さ, etc.)',
    '  - recommendation: user wants a recommendation (おすすめスポット, ランチ, etc.)',
    'user_goal.summary_ja: one short Japanese sentence describing the underlying goal or concern behind the query (not just the literal question).',
    'user_goal.answer_expectation must be exactly one of: "yes_no_with_detail", "principle_then_detail", "condition_branch", "simple_fact"',
    '  - yes_no_with_detail: answer should start with clear yes/no, then add one key detail',
    '  - principle_then_detail: answer should state the governing principle first, then specifics',
    '  - condition_branch: answer depends on a deciding condition (place, time, weather, etc.)',
    '  - simple_fact: answer is a direct factual statement (time, price, count, etc.)',
```

次に、既存のfew-shot examples（`'Examples (outside_facility=true):'` の**前**）に以下のuser_goalのfew-shot examplesを追加:
```javascript
    'Examples (user_goal):',
    'input: BBQはできますか？',
    'output (user_goal portion): {"primary_need":"availability_check","summary_ja":"BBQが利用できるかを確認して滞在プランを立てたい","answer_expectation":"yes_no_with_detail"}',
    'input: 花火は庭でできますか？',
    'output (user_goal portion): {"primary_need":"rule_confirmation","summary_ja":"花火ができるかどうかルールを確認したい","answer_expectation":"yes_no_with_detail"}',
    'input: 虫は出ますか？',
    'output (user_goal portion): {"primary_need":"reassurance","summary_ja":"自然環境での虫の出没について不安があり快適に過ごせるかを確認したい","answer_expectation":"yes_no_with_detail"}',
    'input: チェックインは何時からですか？',
    'output (user_goal portion): {"primary_need":"practical_planning","summary_ja":"チェックイン時刻を把握して当日のスケジュールを計画したい","answer_expectation":"simple_fact"}',
    'input: 坂道が急だと聞きましたが運転に自信がなくても大丈夫ですか？',
    'output (user_goal portion): {"primary_need":"reassurance","summary_ja":"坂道の難易度について不安があり安全に到着できるかを確認したい","answer_expectation":"yes_no_with_detail"}',
    'input: アーリーチェックイン、レイトチェックアウトは可能ですか？',
    'output (user_goal portion): {"primary_need":"practical_planning","summary_ja":"入退室の時間的な柔軟性を確認してスケジュールを調整したい","answer_expectation":"condition_branch"}',
```

---

### 変更1-C: buildUserPrompt() にuser_goal引数を追加

**場所**: `buildUserPrompt(query, chunks, options = {})` 関数内の `promptLines` 配列

現在の先頭部分:
```javascript
  const promptLines = [
    `query: ${query}`,
    `permission_sensitive: ${permissionSensitive ? 'true' : 'false'}`,
    `permission_sensitive_reason: ${String(options.permissionSensitiveReason || '').trim() || '(none)'}`,
    `debug_reasoning: ${options.debugReasoning === true ? 'true' : 'false'}`,
```

`debug_reasoning` 行の**直後**に以下を挿入:
```javascript
    `user_goal_primary_need: ${String(options.userGoalPrimaryNeed || '').trim()}`,
    `user_goal_summary_ja: ${String(options.userGoalSummaryJa || '').trim()}`,
    `user_goal_answer_expectation: ${String(options.userGoalAnswerExpectation || '').trim()}`,
```

---

## PART 2: answerer.js の変更

### 変更2-A: normalizeUnifiedQueryAnalysis() にuser_goal追加

**場所**: `normalizeUnifiedQueryAnalysis(json)` 関数 (約L2733)

現在のreturn文末尾:
```javascript
    is_multi_question: Boolean(src.is_multi_question),
    unit_detected: String(src.unit_detected || '').trim(),
  };
}
```

`unit_detected` 行の**直後**（`};` の直前）に以下を挿入:
```javascript
    user_goal: (function() {
      const ug = src.user_goal && typeof src.user_goal === 'object' ? src.user_goal : {};
      const primaryNeedRaw = String(ug.primary_need || '').trim();
      const validPrimaryNeeds = ['availability_check', 'rule_confirmation', 'practical_planning', 'reassurance', 'recommendation'];
      const primaryNeed = validPrimaryNeeds.includes(primaryNeedRaw) ? primaryNeedRaw : '';
      const answerExpRaw = String(ug.answer_expectation || '').trim();
      const validAnswerExp = ['yes_no_with_detail', 'principle_then_detail', 'condition_branch', 'simple_fact'];
      const answerExpectation = validAnswerExp.includes(answerExpRaw) ? answerExpRaw : '';
      return {
        primary_need: primaryNeed,
        summary_ja: String(ug.summary_ja || '').trim().slice(0, 200),
        answer_expectation: answerExpectation,
      };
    })(),
```

---

### 変更2-B: userGoalDataの変数定義を追加

**場所**: `intentPromptHints` の定義行の直後

現在のコード（約L4135）:
```javascript
        const intentPromptHints =
          permissionRisk && permissionRisk.permission_sensitive === true ? [] : buildIntentPromptHints(intentLayerDebug);
```

この行の**直後**に以下を追加:
```javascript
        const userGoalData =
          RAG_QUERY_ANALYSIS_ADOPT_INTENT &&
          queryAnalysisShadow &&
          queryAnalysisShadow.ok === true &&
          queryAnalysisShadow.unified_result &&
          queryAnalysisShadow.unified_result.user_goal &&
          queryAnalysisShadow.unified_result.user_goal.primary_need
            ? queryAnalysisShadow.unified_result.user_goal
            : null;
```

---

### 変更2-C: 6箇所の callLlmForAnswer 呼び出しに __user_goal を追加

grepコマンドで該当行を確認してから変更:
```bash
grep -n "__intent_prompt_hints: intentPromptHints," rag/src/answerer/answerer.js
```

確認された**全6箇所**それぞれで、`__intent_prompt_hints: intentPromptHints,` の**直後**に以下を追加:
```javascript
                __user_goal: userGoalData,
```

具体的には以下のPythonスクリプトで一括変換する:

```python
TARGET = 'rag/src/answerer/answerer.js'

with open(TARGET, 'r', encoding='utf-8') as f:
    content = f.read()

old = '                __intent_prompt_hints: intentPromptHints,'
new = '                __intent_prompt_hints: intentPromptHints,\n                __user_goal: userGoalData,'

count = content.count(old)
print(f'置換対象: {count}箇所')
if count == 0:
    raise RuntimeError('置換対象が見つかりません。インデントを確認してください')

content = content.replace(old, new)

with open(TARGET, 'w', encoding='utf-8') as f:
    f.write(content)

print(f'完了: {count}箇所を置換しました')
```

**注意**: インデントが正確に一致しない場合は `count == 0` でエラー停止する。その場合はgrepで実際のインデントを確認して `old` 文字列を修正すること。

---

### 変更2-D: callLlmForAnswer の buildUserPrompt 呼び出しに user_goal を渡す

**場所**: `callLlmForAnswer` 関数内の `buildUserPrompt` 呼び出し（約L2378）

現在のコード:
```javascript
  const userPrompt = buildUserPrompt(query, evidenceChunks, {
    permissionSensitive: Boolean(options && options.__permission_sensitive === true),
    permissionSensitiveReason: String(options && options.__permission_sensitive_reason ? options.__permission_sensitive_reason : ''),
    debugReasoning: Boolean(options && options.debug === true),
```

`debugReasoning` 行の**直後**に以下を追加:
```javascript
    userGoalPrimaryNeed: String(options && options.__user_goal && options.__user_goal.primary_need ? options.__user_goal.primary_need : ''),
    userGoalSummaryJa: String(options && options.__user_goal && options.__user_goal.summary_ja ? options.__user_goal.summary_ja : ''),
    userGoalAnswerExpectation: String(options && options.__user_goal && options.__user_goal.answer_expectation ? options.__user_goal.answer_expectation : ''),
```

---

### 変更2-E: query analysis の maxTokens を増やす

**場所**: `runUnifiedQueryAnalysisShadow` 関数内の `callOpenAIForJson` 呼び出し（約L2800）

現在:
```javascript
    const raw = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 800,
      temperature: 0,
    });
```

変更後:
```javascript
    const raw = await callOpenAIForJson({
      systemPrompt,
      userPrompt,
      maxTokens: 1000,
      temperature: 0,
    });
```

---

## 実装順序

1. prompt.js の変更1-A, 1-B, 1-C を実施
2. answerer.js の変更2-A を実施
3. answerer.js の変更2-B を実施
4. answerer.js の変更2-C を Pythonスクリプトで実施
5. answerer.js の変更2-D を実施
6. answerer.js の変更2-E を実施
7. 構文チェック: `node --check rag/src/answerer/answerer.js && node --check rag/src/answerer/prompt.js`
8. git diff --stat && git diff
9. 回帰テスト実行

---

## 回帰テスト

```bash
RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node scripts/run_regression_batch_20260304.mjs
```

合格基準: answer=31 / deny=4 / escalation=3 / clarification=0

**注意**: `RAG_TEST_MODE=1` では query analysis が実行されないため、user_goal は null になる。回帰テストはdecision_typeの正確性を確認するためのものであり、user_goalのHOW動作確認は別途 answer_review スクリプトで行う。

---

## エッジケース・確認事項

1. **user_goal=null の場合**: `userGoalData=null` → `buildUserPrompt` の `options.__user_goal` が null → 各 String(...) が `''` → promptLines に空文字列が入るが動作に影響なし
2. **primary_need が enum 外の値**: `normalizeUnifiedQueryAnalysis` で `''` に正規化するため、HOW指示の条件分岐はスキップされる
3. **summary_ja の長さ**: `.slice(0, 200)` でキャップ済み
4. **testMode**: `RAG_TEST_MODE=1` では `runUnifiedQueryAnalysisShadow` が `null` を返し、`userGoalData=null` になる。テストモードの動作に影響なし
5. **permission_sensitive path**: user_goal は permission_sensitive path でも渡される（HOW指示は permission_sensitive 動作の上に重なるだけで干渉しない）
6. **既存contract群との共存**: user_goal は content contract（WHAT）ではなくstyle hint（HOW）であり、既存の condition_contract / coverage_contract 等を上書きしない

---

## Codex実行後の報告事項

1. `git diff --stat`（変更ファイル・行数）
2. `node --check` 結果（エラーなし確認）
3. Pythonスクリプトで何箇所置換したか
4. 回帰テスト結果（answer/deny/escalation/clarification）
