# Domain Dead/Live Audit (2026-04-04)

## 目的

`rag/domain/*` を一律に active 正本と見なさず、現本線から参照されているものと未監査のものを分ける。

---

## 監査方法

`rag/server`, `rag/src`, `rag/scripts`, `rag/config` に対して、`rag/domain/*` への require / 参照を grep した。

監査コマンド:

```bash
rg -n "policy_rule_chunk_tokens|topic_trigger_map|topic_coverage_templates|rag/domain|domain/" rag/server rag/src rag/scripts rag/config
```

---

## 監査結果

### Active 参照あり

- `rag/domain/topic_keys.json`
  - `rag/src/answerer/prompt.js`
  - `rag/src/answerer/multiQuestionFlow.js`
- `rag/domain/prompt_config.json`
  - `rag/src/answerer/prompt.js`
- `rag/domain/subject_anchors.json`
  - `rag/src/answerer/rewritePolicy.js`
  - `rag/src/answerer/multiQuestionFlow.js`
- `rag/domain/multi_question.json`
  - `rag/src/answerer/multiQuestionFlow.js`

### 参照未確認

- `rag/domain/policy_rule_chunk_tokens.json`
- `rag/domain/topic_coverage_templates.json`
- `rag/domain/topic_trigger_map.json`
- `rag/domain/how_contract_spec.md`

---

## 解釈

- 上記 4 件は「不要」と断定したわけではない
- ただし、少なくとも `rag/server`, `rag/src`, `rag/scripts`, `rag/config` からの直接参照は確認できていない
- したがって、現時点では **active 正本ではなく、未監査 / legacy 候補** として扱うのが妥当

---

## 次アクション

1. `policy_rule_chunk_tokens.json`
2. `topic_coverage_templates.json`
3. `topic_trigger_map.json`

については、

- 現本線で不要なら凍結対象に寄せる
- 将来再利用するなら、どの責務で使うかを仕様書に戻す

`how_contract_spec.md` はデータファイルではなく説明資料として扱い、runtime 正本とは分離する。
