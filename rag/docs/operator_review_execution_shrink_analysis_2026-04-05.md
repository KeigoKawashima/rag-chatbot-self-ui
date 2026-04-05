# operator_review execution 縮退分析

## 事実

- [F1] `operator/kb/review` の live queue は `execution.status === awaiting_operator_review` の row だけを source TSV から再構成して表示する。  
  根拠: `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/operatorReviewStore.js` `loadAwaitingOperatorRows()`  
  関連責務: operator queue materialization

- [F2] 現存する `execution.json` では `awaiting_operator_review` は 1 row しか無い。  
  根拠: `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/scripts/_logs/operator_review/HKN001GNSN.execution.json`  
  関連責務: live execution state

- [F3] `approval` state は実行後に削除される設計であり、live queue 件数の消失をそれだけでは説明できない。  
  根拠: `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/app.js` `/operator-review/batch/execute-approval` 後の `clearOperatorReviewApprovalState()`  
  関連責務: approval lifecycle

- [F4] `enqueueAdminAction()` と `updateKbExecutionStatus()` は既存 `execution.chunks` を読んで merge して保存する。  
  根拠:
  - `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/adminActionQueue.js`
  - `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/kbReviewStore.js`  
  関連責務: execution persistence

- [F5] `/operator-review/batch/execute-approval` は approval subset を処理した後に `saveOperatorReviewExecutionState()` を呼ぶ。  
  根拠: `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/app.js`  
  関連責務: operator approval execution

- [F6] `saveOperatorReviewExecutionState()` はもともと payload をそのまま `writeJsonAtomic()` しており、防御なしの上書きだった。  
  根拠: 変更前の `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/operatorReviewStore.js`  
  関連責務: state durability

- [F7] 現在は `saveOperatorReviewExecutionState()` で既存 `chunks` を保持する merge 保存を入れている。partial payload でも既存 row は落ちない。  
  根拠: `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/server/operatorReviewStore.js`  
  関連責務: state durability hardening

## 仮説

- [H1] 16 row 時代の `execution.json` は、`/operator-review/batch/execute-approval` か同等の partial payload 保存で縮退した可能性が高い。  
  検証方法:
  - 旧 clone / backup / release archive からより大きい `HKN001GNSN.execution.json` を探す
  - `execute-approval` 実行前後の shell / deploy / app run 記録と `execution.json` 更新時刻を照合する  
  反証条件:
  - 当時ログで `awaiting_operator_review` が 1 row しか無かったことが確認できる  
  関連責務: operator state persistence

- [H2] 現在の `operator/review = 1件` は UI や集計単位の誤解ではなく、row 状態そのものが欠けていることによる。  
  検証方法:
  - `gensen_kb_incomplete_candidates.tsv` の 16 row と `execution.json` の row ID を照合する
  - `loadAwaitingOperatorRows()` に入る row 数を直接計測する  
  反証条件:
  - source TSV の行 ID 生成が変わっており、旧 row が別 ID として隠れていることが確認できる  
  関連責務: queue reconstruction

## 施策候補

- [state durability] `saveOperatorReviewExecutionState()` で既存 `chunks` を保持する merge 保存を標準化する。  
  期待改善指標: partial execution payload で queue が縮退しない  
  副作用監視: `execution.results` の保持方針が粗いまま残る

- [artifact recovery] 旧 clone / backup / release archive から `HKN001GNSN.execution.json` の larger snapshot を回収する。  
  期待改善指標: 16 row 時代の operator/apply 進行度を実データで復元できる  
  副作用監視: なし
