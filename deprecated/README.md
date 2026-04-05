# Deprecated Assets

このディレクトリは、active root から退避した非アクティブ資産の隔離置き場です。  
ここにあるものを正本や現行実装として扱ってはならない。

## 配置ルール

- `deprecated/archive/`
  - 旧 UI / 旧実装スナップショット
- `deprecated/old_bundles/`
  - 旧 deploy bundle / backup
- `deprecated/frontend_legacy/`
  - 退避した旧 UI entrypoint
- `deprecated/review_artifacts/`
  - review / regression の旧スナップショット
- `deprecated/screenshots/`
  - やり取り用スクリーンショット
- `deprecated/legacy_analysis/`
  - 旧 QA / 旧分析メモ
  - root から退避した旧 issue メモ / 補助 JSON / 単発スクリプトもここに含める
  - 旧評価 entrypoint (`run_tests.js`) と旧レポート (`analysis_report.md`) もここに退避する
- `deprecated/index_snapshots/`
  - root 直下に残っていた旧 index snapshot
- `deprecated/codex_instructions/`
  - 実行済みの Codex 指示書

## 注意

- 削除前の一時保管であり、現行開発の編集対象ではない
- 現行の code / docs / deploy 導線は root 直下の active directory を参照する
- 現行 index は `rag/index/*` を使い、`deprecated/index_snapshots/*` は参照しない
