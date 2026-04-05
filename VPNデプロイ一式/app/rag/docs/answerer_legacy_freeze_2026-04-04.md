# Answerer Legacy Freeze Policy (2026-04-04)

## 目的

`rag/src/answerer/answerer.js` を再び肥大化させず、現 mainline と legacy を運用上分離する。

---

## 結論

- `rag/src/answerer/answerer.js` は **orchestrator entrypoint** としてのみ扱う
- 現 production mainline は以下
  - `isolatedMainlineFlow.js`
  - `guardLane.js`
  - `isolatedResultFinalizer.js`
- 新規ロジックは `answerer.js` に追加しない

---

## 凍結方針

1. `answerer.js` 自体に新しい分岐を足さない
2. 旧経路を再導入しない
3. 新規責務は個別サブモジュールへ置く
4. `answerer.js` には active mainline に関する注記を残す

---

## 補足

現在の `answerer.js` 先頭には以下の注記を入れている。

- active production path は `isolatedMainlineFlow.js` 系
- このファイルは orchestrator
- 新規ロジックを再びここへ集約しない

これは実装と運用方針を一致させるための最低限のガードである。

---

## 今後の扱い

- Phase 3 で `answerer.js` 内の legacy 痕跡にさらに明示的な凍結コメントを入れるか判断する
- ただし、現時点で重要なのは **新規修正をこのファイルへ寄せないこと**
