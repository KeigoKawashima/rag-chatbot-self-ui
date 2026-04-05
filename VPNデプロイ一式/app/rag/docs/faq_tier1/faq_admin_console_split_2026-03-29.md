# FAQ / KB 管理画面分離メモ

日付: 2026-03-29

## 目的

- KB 管理と FAQ 管理の責務を UI 上でも分離する
- FAQ no-hit からの key 追加提案を、FAQ 管理画面で完結して扱えるようにする

## 情報設計

- `/admin/`
  - 入口
  - `KB管理`
  - `FAQ管理`
- `/admin/kb/`
  - 既存の KB triage / review / apply の流れ
  - chunk / KB 未完成候補 / `/operator/kb/review/` に関する管理
- `/admin/faq/`
  - FAQ管理トップ
  - `key`
  - `document`
- `/admin/faq/key/`
  - `query_topic_keys[]` / derived key 管理
  - FAQ no-hit / Tier2 fallback 監査
  - key 追加提案の承認 / 保留 / 却下
- `/admin/faq/document/`
  - fixed answer 文面管理
  - FAQ no-hit のうち、key 追加ではなく文面追加・新規 FAQ 作成で解決すべきものを扱う
- `/admin/faq/document/considering_issue/`
  - Codex CLI と会話しながら、責務の妥当性・既存 FAQ との差分・operator へ渡す問題文を検討する
- `/operator/kb/`
  - 既存 operator-review UI を KB 側へスライドした面
- `/operator/faq/`
  - 運営が FAQ 文面案を作成する
- `/admin/faq/document/apply/`
  - 文面受諾 / 差し戻し / key 設定 / KB追加要否判断

## 役割分離

### KB 管理

- 根拠チャンクの不足
- chunkspec / dataset / index の改善
- `/operator/kb/review/` に回すべき根拠不足の管理

### FAQ key 管理

- `query_topic_keys[]` / derived key の管理
- `FAQ no-hit -> Tier2` のうち、既存 FAQ へ key 追加で吸収できるものを扱う
- `condition_topic` / `derived_topic_key` の接続改善

### FAQ document 管理

- fixed answer の文面管理
- FAQ no-hit のうち、key 追加では閉じず文面追加や新規 FAQ 作成が必要なものを扱う
- `considering_issue` では Codex CLI と対話しながら論点を詰める
- operator には文面作成のみ依頼する
- apply では管理者が受諾可否と key / derived key を決める

## FAQ key 管理画面で扱うべき提案

FAQ no-hit 監査から、次の提案を生成する。

1. 既存 FAQ への key 追加提案
- 例:
  - `target_faq_id = driving_winter`
  - `suggested_key = driving_frozen`

2. 既存 FAQ への derived key 追加提案
- 例:
  - `target_faq_id = bbq_rain`
  - `suggested_key = rainy_bbq`

3. 新規 FAQ 候補提案
- 既存 FAQ に吸収できない時だけ

補足:
- ここでいう「既存 FAQ に吸収可能か」の一次判定は heuristic だけでは足りない
- `key を追加すれば閉じる`
- `fixed answer 自体が不足している`
- `query 解釈が壊れている`
の切り分けには AI 判定が必要
- したがって、`/admin/faq/key/` に出す proposal は
  - heuristic で粗く収集
  - AI が `key 追加で閉じるか` を判定
した後の候補を前提とする

## FAQ document 管理画面で扱うべき提案

1. 既存 FAQ の文面差し替え提案
2. 新規 FAQ 文面作成提案
3. `KBへ送る` 判定ではなく、FAQ 文面追加で閉じる候補

## 提案レコードの最小形

```json
{
  "proposal_type": "append_query_topic_key",
  "target_faq_id": "driving_winter",
  "suggested_key": "driving_frozen",
  "status": "pending",
  "evidence": {
    "queries": [
      "路面凍結していても車で行けますか？"
    ],
    "current_main_topic": "driving",
    "current_condition_topic": "winter",
    "fallback_path": "isolated_mainline"
  }
}
```

## 運用

1. production ログから `FAQ no-hit -> Tier2` を収集
2. 既存 FAQ に吸収可能な候補を提案生成
3. heuristic で粗く候補収集
4. AI が
   - key 追加で閉じる
   - document 側へ送る
   - query interpretation issue として開発監査へ送る
   を切り分ける
5. `/admin/faq/key/` で
   - 承認
   - 保留
   - 却下
6. 承認時だけ FAQ catalog に反映

文面追加系は `/admin/faq/document/` で別管理する。

## 注意

- KB 不足と FAQ key 不足を同じ一覧で扱わない
- `driving_frozen` のような key 追加提案は `/admin/faq/key/`
- 文面追加・新規 FAQ 作成で閉じるものは `/admin/faq/document/`
- query 解釈が壊れているものは FAQ review ではなく開発監査へ送る
- `key 側は heuristic だけで決めない`
- `key を足せば閉じるか / 文面不足か / query interpretation issue か` の切り分けには AI 判定を使う
