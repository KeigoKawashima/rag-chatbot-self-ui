# admin-triage ページ仕様

最終更新: 2026-03-26
目的: 粗く抽出した KB 未完成候補を、そのまま運営確認へ流さず、まず管理者が一次仕分けするための前段 UI を定義する。

## 1. 背景
現状の問題は、`KB未完成候補` を広めに拾ったあと、そのまま `operator-review` に流していたことにある。

その結果、以下が混在した。

- 本当に運営へ確認すべき KB 未完成
- FAQ 設計で処理すべき論点
- 意図的エスカレーションで閉じる論点
- 低価値・過剰粒度の論点
- KB 不在で、別管理した方がよい論点

必要なのは、候補抽出をいきなり厳密化することではなく、**管理者が一次仕分けする前段 UI** である。

## 2. 役割

### admin-triage
- 粗い候補を一次仕分けする
- 運営確認へ回すかどうかを決める
- チャンク自体の内容を検討すべきか、方針検討に残すか、低価値として除外するかを切り分ける

### operator-review
- admin-triage で `運営確認へ回す` と判断されたものだけを扱う
- 運営から事実を聞く

この2つは混ぜない。

## 3. 入力データ
初期入力は粗い候補一覧。

対象ファイル:
- [gensen_kb_incomplete_candidates.tsv](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/gensen_kb_incomplete_candidates.tsv)

最低限表示する項目:
- `topic`
- `chunks`
- `currentKb`
- `risk`
- `missing`
- `verificationNeeded`

## 4. 画面の目的
1問1答形式で、候補を次のどこへ送るかだけを決める。

この画面で運営回答は集めない。

## 5. 判定アクション
各候補に対して、以下のどれかを選ぶ。

### 1. 運営確認へ回す
- `KB未完成`
- `KB不在`

### 2. チャンク自体の内容を検討すべき
- KB記載の持ち方や chunk の切り方自体を見直すべき
- 事実確認より、SoT の表現・構造の再設計が主論点

### 3. 低価値・不要
- 予約前の旅行体験や宿泊価値にほぼ寄与しない
- 細かくしすぎると情報洪水になる

### 4. 方針検討
- 今は出口を決めない
- admin-triage 内で検討継続し、最終的に
  - `事実を運営へ確認する`
  - `チャンク自体の内容を検討すべき`
  - `低価値・不要`
  のいずれかへ落とす

## 6. 1問あたりの表示内容
表示順は以下を基本とする。

1. `chunks`
2. `現在のKB記載`
3. `仮説上のリスク`
事実ではなく、現在の KB 断片から見た誤補完・論点逸脱の仮説を書く
4. `不足している情報`
5. `運営に確認したいこと`
6. `判定アクション`
7. `補足メモ`

`topic` だけを大きく見せて判断させない。
必ず「今の KB には何があり、何が足りないと見なされたか」が読めること。

## 7. UI

### 形式
- 1問1答
- 現在の候補を1件ずつ表示

### 入力欄
- 判定アクション: ボタン
- 補足メモ: 1〜2段のテキストボックス

### 操作
- `保存して次へ`
- `終了`

### UX要件
- 途中保存
- 再開可能
- `終了` 時はその時点までの判定を保存
- 次回は未判定または `方針検討` から再開

## 8. 出力
出力は `admin triage result` として保持する。

最低限必要な列:
- `topic`
- `chunks`
- `currentKb`
- `risk`
- `missing`
- `verificationNeeded`
- `adminDecision`
- `adminNote`
- `triagedAt`

出力形式:
- TSV または JSON

推奨:
- JSON を正とし、レビュー用に TSV も吐く

## 9. 後続フロー

### `運営確認へ回す`
- operator-review 質問リストへ追加

### `チャンク自体の内容を検討すべき`
- chunkspec / SoT の構造見直し対象にする

### `低価値・不要`
- 今回のフローから除外

### `方針検討`
- admin-triage に残す

## 10. 判断基準
判断基準は [operator_review_candidate_criteria.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/operator_review_candidate_criteria.md) を参照する。

この画面の役割は「基準を再解釈すること」ではなく、**粗い候補をどこへ送るかを決めること**である。

## 11. 実装メモ
- URL 例:
  - `/yado-chat/noel/gensen/admin-triage/`
- operator-review とは別ページにする
- 認証は operator-review と同系統でよい
- データソースは `gensen_kb_incomplete_candidates.tsv`
- admin-triage 結果をもとに、operator-review 側の質問母集団を生成する

## 12. 期待効果
- 粗い候補抽出を許容できる
- 運営確認 UI に不要論点が流れなくなる
- FAQ設計論点と KB未完成を分離できる
- 運営に確認すべき件数を大きく圧縮できる
