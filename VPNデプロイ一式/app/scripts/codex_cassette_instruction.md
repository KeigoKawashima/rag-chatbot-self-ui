# Codex指示書 — フルカセット化（横展開ブロッカー完全除去）

## 変更の意図（1文で要約してから実装すること）
施設固有コンテンツ（トピックキー正規表現・サブジェクトアンカー・マルチ質問分割パターン・プロンプト補足文言）をハードコードからJSONカセットに外出しし、新施設対応時にコードを一切変更せずJSONとKBの差し替えのみで対応できるようにする。

---

## 変更禁止項目
- 下記指定ファイル以外は一切変更しない（`answerer.js`, `contractBuilder.js`, `semanticConsistencyLayer.js` は変更禁止）
- 各関数のシグネチャ・引数名・戻り値の型は変更しない
- ロジックの最適化・アルゴリズム変更は行わない（データをコードからJSONに移すだけ）
- `module.exports` の既存エクスポートは変更しない

## 確認必須項目（実装後に必ず実行）
1. 単体確認（手動実行またはNode REPLで確認）
   - `detectTopicKeys('BBQとサウナについて教えてください')` → `['bbq', 'sauna']` と同等の出力
   - `detectSubjectKeyFromText('ペット2匹つれて行けますか')` → `'pet_accompaniment'`
   - `splitMultiQuestion('チェックインとチェックアウトは何時ですか？')` → `['チェックインは何時ですか？', 'チェックアウトは何時ですか？']`
2. 回帰テスト実行:
   ```bash
   RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node scripts/rag_eval/rag_regression_batch.js
   ```
   合格基準: answer ≥ 30 / deny = 4 / escalation ≥ 3 / clarification = 0
   （Q25はチケット記載通り確率的flaky — answer↔escalationが揺れる。それ以外で差異が出たら調査すること）
3. 毎回の出力でgit diffを必ず出力（`--stat` と `--patch` 両方）

---

## ステップ1: `rag/domain/` ディレクトリを新規作成する

```bash
mkdir -p rag/domain
```

---

## ステップ2: `rag/domain/topic_keys.json` を新規作成する

**確認**: `guest_count_change` のregex中の `→` は全角矢印であること。`\d` は JSON内では `\\d` にすること。

```json
{
  "keys": [
    {"key": "wifi",               "regex": "Wi[\\-‐‑–—]?Fi|wifi",                                                                                 "flags": "i", "family": "wifi"},
    {"key": "online_meeting",     "regex": "Zoom|オンライン会議|Web会議",                                                                            "flags": "i", "family": "online_meeting"},
    {"key": "guest_count_change", "regex": "人数変更|人数が.*増える|追加料金|増員|名→\\d+名|→",                                                      "family": "guest_policy"},
    {"key": "id_card",            "regex": "身分証|本人確認|宿泊者情報",                                                                               "family": "guest_policy"},
    {"key": "pet",                "regex": "ペット|犬|猫",                                                                                            "family": "guest_policy"},
    {"key": "checkin",            "regex": "アーリー|チェックイン",                                                                                   "family": "stay_timing"},
    {"key": "checkout",           "regex": "レイト|チェックアウト",                                                                                   "family": "stay_timing"},
    {"key": "bbq",                "regex": "BBQ|バーベキュー|炭火グリル|炭|薪|ガスボンベ|食材|着火剤|網|トング|コンロ",                                "family": "facility_use"},
    {"key": "sauna",              "regex": "サウナ",                                                                                                 "family": "facility_use"},
    {"key": "local_info",         "regex": "スーパー|コンビニ|周辺",                                                                                 "family": "local_access"},
    {"key": "taxi",               "regex": "タクシー|配車",                                                                                           "family": "local_access"},
    {"key": "receipt",            "regex": "領収書",                                                                                                 "family": "booking_admin"},
    {"key": "payment",            "regex": "銀行振込|振込",                                                                                          "family": "booking_admin"},
    {"key": "cancel",             "regex": "キャンセル",                                                                                             "family": "booking_admin"},
    {"key": "winter_access",      "regex": "雪|凍結|スタッドレス|チェーン|タイヤ",                                                                    "family": "local_access"},
    {"key": "projector",          "regex": "プロジェクター",                                                                                         "family": "facility_use"},
    {"key": "laundry",            "regex": "洗剤|洗濯",                                                                                             "family": "facility_use"},
    {"key": "kitchen",            "regex": "キッチン|備品|食器",                                                                                     "family": "facility_use"},
    {"key": "bath",               "regex": "お風呂|浴槽|浴室",                                                                                       "family": "facility_use"}
  ]
}
```

---

## ステップ3: `rag/domain/subject_anchors.json` を新規作成する

**確認**: `subject_keys` は `detectSubjectKeyFromText` の順序を保持していること（最初にマッチした要素が返るため順序が意味を持つ）。

```json
{
  "subject_keys": [
    {"key": "pet_accompaniment",    "regex": "ペット|犬|猫|同伴|匹"},
    {"key": "rice_cooker_capacity", "regex": "炊飯器|合炊き"},
    {"key": "projector",            "regex": "プロジェクター|投影"},
    {"key": "parking_vehicle",      "regex": "駐車場|駐車|車を停め|停められる|車置け|車を置け"},
    {"key": "guest_count",          "regex": "人数|定員|宿泊人数|名まで|人まで"},
    {"key": "checkin",              "regex": "チェックイン|アーリー"},
    {"key": "checkout",             "regex": "チェックアウト|レイト"},
    {"key": "bbq",                  "regex": "BBQ|バーベキュー|炭火グリル|炭|薪|ガスボンベ|食材|着火剤|網|トング|コンロ"},
    {"key": "sauna",                "regex": "サウナ"}
  ],
  "inline_labels": [
    {"label": "プロジェクター", "regex": "プロジェクター|投影"},
    {"label": "Wi-Fi",         "regex": "Wi[\\-‐‑–—]?Fi|wifi", "flags": "i"},
    {"label": "BBQ",           "regex": "BBQ|バーベキュー",     "flags": "i"},
    {"label": "サウナ",        "regex": "サウナ"},
    {"label": "駐車場",        "regex": "駐車場|車|大型車"},
    {"label": "ペット同伴",    "regex": "ペット|犬|猫"}
  ]
}
```

---

## ステップ4: `rag/domain/multi_question.json` を新規作成する

```json
{
  "special_cases": [
    {
      "all_match": ["チェックイン", "チェックアウト", "と"],
      "result": ["チェックインは何時ですか？", "チェックアウトは何時ですか？"]
    }
  ]
}
```

---

## ステップ5: `rag/domain/prompt_config.json` を新規作成する

**確認**: 文字列中の日本語括弧・全角文字はそのまま保持すること。

```json
{
  "facility_type_line": "This facility is operated as a whole-property rental, not a shared hotel floor. Avoid mentioning 「他のゲスト」 unless the evidence explicitly requires that framing.",
  "permission_sensitive_append_lines": [
    "21e) In this facility context, user wording such as 「バルコニーでサウナ」 may refer to post-sauna cooling down, air-bath use, or 「整う」 use on the balcony rather than operating a separate sauna room on the balcony.",
    "21f) If the evidence explicitly supports balcony air-bath use, cooling-down use, or 「整う」 use, you may answer that meaning naturally instead of reading the phrase as a separate dangerous sauna installation on the balcony.",
    "29c) For this facility, avoid mentioning 「他のゲスト」 as a default audience. This is a whole-property rental."
  ],
  "permission_user_prompt_append": "For this facility, wording like 「バルコニーでサウナ」 can mean balcony air-bath / cooling-down / 「整う」 use after sauna. If the evidence explicitly supports that meaning, answer with that meaning naturally."
}
```

---

## ステップ6: `rag/src/answerer/multiQuestionFlow.js` を変更する

### 6-1. ファイル先頭（1行目 `function detectInlineSubjectAnchorLabel` の前）に3行を追加

```js
const _topicKeysData = require('../../domain/topic_keys.json');
const _subjectAnchorsData = require('../../domain/subject_anchors.json');
const _multiQuestionData = require('../../domain/multi_question.json');
```

### 6-2. `detectInlineSubjectAnchorLabel` 関数（L1〜L11）を以下に完全置換

**変更前（L1-11）:**
```js
function detectInlineSubjectAnchorLabel(text) {
  const t = String(text || '');
  if (!t) return '';
  if (/(プロジェクター|投影)/.test(t)) return 'プロジェクター';
  if (/(Wi[\-‐‑–—]?Fi|wifi)/i.test(t)) return 'Wi-Fi';
  if (/(BBQ|バーベキュー)/i.test(t)) return 'BBQ';
  if (/サウナ/.test(t)) return 'サウナ';
  if (/(駐車場|車|大型車)/.test(t)) return '駐車場';
  if (/(ペット|犬|猫)/.test(t)) return 'ペット同伴';
  return '';
}
```

**変更後:**
```js
function detectInlineSubjectAnchorLabel(text) {
  const t = String(text || '');
  if (!t) return '';
  for (const entry of (_subjectAnchorsData.inline_labels || [])) {
    const re = new RegExp(entry.regex, entry.flags || '');
    if (re.test(t)) return entry.label;
  }
  return '';
}
```

### 6-3. `splitMultiQuestion` 関数内の特殊ケース処理（L43-45）を以下に置換

**変更前（splitMultiQuestion内のL43-45の3行）:**
```js
  if (/チェックイン/.test(q) && /チェックアウト/.test(q) && /と/.test(q)) {
    return ['チェックインは何時ですか？', 'チェックアウトは何時ですか？'];
  }
```

**変更後:**
```js
  for (const sc of (_multiQuestionData.special_cases || [])) {
    if (Array.isArray(sc.all_match) && sc.all_match.every(p => new RegExp(p).test(q))) {
      return sc.result;
    }
  }
```

（注意: splitMultiQuestion関数内のその他のロジック（L47-70）は一切変更しないこと）

### 6-4. `detectTopicKeys` 関数（L72-95）を以下に完全置換

**変更前（L72-95）:**
```js
function detectTopicKeys(query) {
  const q = String(query || '');
  const topics = new Set();
  if (/Wi[\-‐‑–—]?Fi|wifi/i.test(q)) topics.add('wifi');
  if (/(Zoom|オンライン会議|Web会議)/i.test(q)) topics.add('online_meeting');
  if (/人数変更|人数が.*増える|追加料金|増員|名→\d+名|→/.test(q)) topics.add('guest_count_change');
  if (/身分証|本人確認|宿泊者情報/.test(q)) topics.add('id_card');
  if (/ペット|犬|猫/.test(q)) topics.add('pet');
  if (/アーリー|チェックイン/.test(q)) topics.add('checkin');
  if (/レイト|チェックアウト/.test(q)) topics.add('checkout');
  if (/BBQ|バーベキュー|炭火グリル|炭|薪|ガスボンベ|食材|着火剤|網|トング|コンロ/.test(q)) topics.add('bbq');
  if (/サウナ/.test(q)) topics.add('sauna');
  if (/スーパー|コンビニ|周辺/.test(q)) topics.add('local_info');
  if (/タクシー|配車/.test(q)) topics.add('taxi');
  if (/領収書/.test(q)) topics.add('receipt');
  if (/銀行振込|振込/.test(q)) topics.add('payment');
  if (/キャンセル/.test(q)) topics.add('cancel');
  if (/雪|凍結|スタッドレス|チェーン|タイヤ/.test(q)) topics.add('winter_access');
  if (/プロジェクター/.test(q)) topics.add('projector');
  if (/洗剤|洗濯/.test(q)) topics.add('laundry');
  if (/キッチン|備品|食器/.test(q)) topics.add('kitchen');
  if (/お風呂|浴槽|浴室/.test(q)) topics.add('bath');
  return [...topics];
}
```

**変更後:**
```js
function detectTopicKeys(query) {
  const q = String(query || '');
  const topics = new Set();
  for (const entry of (_topicKeysData.keys || [])) {
    const re = new RegExp(entry.regex, entry.flags || '');
    if (re.test(q)) topics.add(entry.key);
  }
  return [...topics];
}
```

### 6-5. `topicFamilyOf` 関数（L97-104）を以下に完全置換

**変更前（L97-104）:**
```js
function topicFamilyOf(topic) {
  if (['checkin', 'checkout'].includes(topic)) return 'stay_timing';
  if (['guest_count_change', 'id_card', 'pet'].includes(topic)) return 'guest_policy';
  if (['bbq', 'sauna', 'projector', 'laundry', 'kitchen', 'bath'].includes(topic)) return 'facility_use';
  if (['local_info', 'taxi', 'winter_access'].includes(topic)) return 'local_access';
  if (['receipt', 'payment', 'cancel'].includes(topic)) return 'booking_admin';
  return topic;
}
```

**変更後:**
```js
function topicFamilyOf(topic) {
  const entry = (_topicKeysData.keys || []).find(e => e.key === topic);
  return (entry && entry.family) ? entry.family : String(topic);
}
```

---

## ステップ7: `rag/src/answerer/rewritePolicy.js` を変更する

### 7-1. ファイル先頭（1行目 `function createRewritePolicyHelpers` の前）に1行を追加

```js
const _subjectAnchorsData = require('../../domain/subject_anchors.json');
```

### 7-2. `detectSubjectKeyFromText` 関数（createRewritePolicyHelpers内 L28-41）を以下に置換

**変更前（L28-41）:**
```js
  function detectSubjectKeyFromText(text) {
    const t = String(text || '');
    if (!t) return '';
    if (/(ペット|犬|猫|同伴|匹)/.test(t)) return 'pet_accompaniment';
    if (/(炊飯器|合炊き)/.test(t)) return 'rice_cooker_capacity';
    if (/(プロジェクター|投影)/.test(t)) return 'projector';
    if (/(駐車場|駐車|車を停め|停められる|車置け|車を置け)/.test(t)) return 'parking_vehicle';
    if (/(人数|定員|宿泊人数|名まで|人まで)/.test(t)) return 'guest_count';
    if (/(チェックイン|アーリー)/.test(t)) return 'checkin';
    if (/(チェックアウト|レイト)/.test(t)) return 'checkout';
    if (/(BBQ|バーベキュー|炭火グリル|炭|薪|ガスボンベ|食材|着火剤|網|トング|コンロ)/.test(t)) return 'bbq';
    if (/サウナ/.test(t)) return 'sauna';
    return '';
  }
```

**変更後:**
```js
  function detectSubjectKeyFromText(text) {
    const t = String(text || '');
    if (!t) return '';
    for (const entry of (_subjectAnchorsData.subject_keys || [])) {
      const re = new RegExp(entry.regex, entry.flags || '');
      if (re.test(t)) return entry.key;
    }
    return '';
  }
```

### 7-3. `detectSubjectKeysFromText` 関数（createRewritePolicyHelpers内 L43-57）を以下に置換

**変更前（L43-57）:**
```js
  function detectSubjectKeysFromText(text) {
    const t = String(text || '');
    if (!t) return [];
    const out = [];
    if (/(ペット|犬|猫|同伴|匹)/.test(t)) out.push('pet_accompaniment');
    if (/(炊飯器|合炊き)/.test(t)) out.push('rice_cooker_capacity');
    if (/(プロジェクター|投影)/.test(t)) out.push('projector');
    if (/(駐車場|駐車|車を停め|停められる|車置け|車を置け)/.test(t)) out.push('parking_vehicle');
    if (/(人数|定員|宿泊人数|名まで|人まで)/.test(t)) out.push('guest_count');
    if (/(チェックイン|アーリー)/.test(t)) out.push('checkin');
    if (/(チェックアウト|レイト)/.test(t)) out.push('checkout');
    if (/(BBQ|バーベキュー|炭火グリル|炭|薪|ガスボンベ|食材|着火剤|網|トング|コンロ)/.test(t)) out.push('bbq');
    if (/サウナ/.test(t)) out.push('sauna');
    return [...new Set(out)];
  }
```

**変更後:**
```js
  function detectSubjectKeysFromText(text) {
    const t = String(text || '');
    if (!t) return [];
    const out = [];
    for (const entry of (_subjectAnchorsData.subject_keys || [])) {
      const re = new RegExp(entry.regex, entry.flags || '');
      if (re.test(t)) out.push(entry.key);
    }
    return [...new Set(out)];
  }
```

---

## ステップ8: `rag/src/answerer/prompt.js` を変更する

### 8-1. ファイル先頭（1行目 `const COMMON_SYSTEM_PROMPT_LINES` の前）に2行を追加

```js
const _topicKeysData = require('../../domain/topic_keys.json');
const _promptConfig = require('../../domain/prompt_config.json');
```

### 8-2. `COMMON_SYSTEM_PROMPT_LINES` 配列のL5（4番目の要素）を変更

**変更前（L5）:**
```js
  'This facility is operated as a whole-property rental, not a shared hotel floor. Avoid mentioning 「他のゲスト」 unless the evidence explicitly requires that framing.',
```

**変更後:**
```js
  String(_promptConfig.facility_type_line || ''),
```

### 8-3. `PERMISSION_SENSITIVE_SYSTEM_PROMPT_LINES` から施設固有3行を削除し、末尾にspreadを追加

**削除対象の3行（L121, L122, L136）:**
```js
  '21e) In this facility context, user wording such as 「バルコニーでサウナ」 may refer to post-sauna cooling down, air-bath use, or 「整う」 use on the balcony rather than operating a separate sauna room on the balcony.',
  '21f) If the evidence explicitly supports balcony air-bath use, cooling-down use, or 「整う」 use, you may answer that meaning naturally instead of reading the phrase as a separate dangerous sauna installation on the balcony.',
```
（L121-122: 2行連続を削除）

```js
  '29c) For this facility, avoid mentioning 「他のゲスト」 as a default audience. This is a whole-property rental.',
```
（L136: 1行を削除）

**配列末尾の `];` の直前に以下を追加（最後の既存要素の後ろにカンマがある前提）:**
```js
  ...(_promptConfig.permission_sensitive_append_lines || []),
```

完成後の `PERMISSION_SENSITIVE_SYSTEM_PROMPT_LINES` の末尾付近は以下のようになること:
```js
  '29b) Do not turn a direct facility rule into a broader manners lecture. Keep the answer anchored to the explicit rule first.',
  '29d) When referring to general consideration, prefer neutral wording like 「周囲へのご配慮をお願いします」 and avoid inventing a more specific audience unless the evidence directly requires it.',
  '29e) If the evidence is only about a different activity, broader nuisance wording, or a loosely related restriction, treat it as insufficient rather than "directly addressing" the query.',
  ...(_promptConfig.permission_sensitive_append_lines || []),
];
```

### 8-4. `buildUserPrompt` 関数内の施設固有1行（L246付近）を変更

**変更前（permission_sensitiveブロック内）:**
```js
      'For this facility, wording like 「バルコニーでサウナ」 can mean balcony air-bath / cooling-down / 「整う」 use after sauna. If the evidence explicitly supports that meaning, answer with that meaning naturally.',
```

**変更後:**
```js
      String(_promptConfig.permission_user_prompt_append || ''),
```

### 8-5. `buildQueryAnalysisSystemPrompt` 関数内のtopic_keysハードコードenum行（L334付近）を動的生成に変更

**変更前（L333-336付近、topic_keys format ruleブロック）:**
```js
    'topic_keys format rule:',
    '- topic_keys must use only these abstract keys:',
    '  wifi, pet, checkin, checkout, bbq, sauna, local_info, taxi, cancel, winter_access, projector, laundry, kitchen, bath, receipt, payment, online_meeting, id_card, guest_count_change',
    '- Do not output free-form Japanese labels for topic_keys.',
```

**変更後:**
```js
    'topic_keys format rule:',
    '- topic_keys must use only these abstract keys:',
    `  ${(_topicKeysData.keys || []).map(e => e.key).join(', ')}`,
    '- Do not output free-form Japanese labels for topic_keys.',
```

---

## ステップ9: git diffを出力する

```bash
git diff --stat
git diff
```

---

## ステップ10: 回帰テストを実行する

```bash
RAG_TEST_MODE=1 RAG_QUERY_ANALYSIS_ADOPT_INTENT=1 node scripts/rag_eval/rag_regression_batch.js
```

合格基準: answer ≥ 30 / deny = 4 / escalation ≥ 3 / clarification = 0

---

## エッジケース・セキュリティ・パフォーマンス（最適化禁止）

1. **JSON読み込み失敗時**: `require()` はJSON parse失敗時にプロセス起動クラッシュを起こす。これは意図的なfail-fast設計。catch不要。
2. **`entry.flags` が未定義の場合**: `entry.flags || ''` でデフォルト空文字列。`new RegExp(pattern, '')` はflagsなしと同等。
3. **`detectTopicKeys` の出力順序**: JSONの `keys` 配列順序 = マッチ順序。Set挿入順が変わらない限り `[...topics]` の順序は保持される。JSONのkeys配列の順序は元コードのif文順序と同一に保つこと（ステップ2で指定済み）。
4. **`String(_promptConfig.facility_type_line || '')` が空の場合**: COMMON_SYSTEM_PROMPT_LINESに空文字列要素が1件入る。`join('\n')` すると空行になるが実害なし。
5. **`detectSubjectKeyFromText` の短絡評価**: 元コードは最初にマッチしたreturnで終了。変更後の `for` ループも最初にマッチした時点でreturnするため同一動作。`detectSubjectKeysFromText` は全件ループする（元コードと同一）。
6. **パフォーマンス**: 各クエリ処理時に `for` ループが走るが、エントリ数は19件以下。パフォーマンス影響は無視できる範囲。RegExpオブジェクトのキャッシュ最適化は行わないこと（最適化禁止）。
