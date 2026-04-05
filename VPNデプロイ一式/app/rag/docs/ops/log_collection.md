# Log Collection

最終更新: 2026-03-05

## 目的

本番運用で発生した回答品質・速度問題を、再現可能な形で改善ループに乗せるための収集ルール。

## 収集対象

最低限、以下を1イベントとして保存する。

- `timestamp`
- `session_id`（会話継続時）
- `query`
- `normalized_query`
- `answer`
- `decision_type`
- `decision_reasons`
- `escalation_mode`
- `citations`
- `used_chunks[].chunk_id`
- `phase_timing_ms.total`
- `phase_timing_ms`（内訳）
- `permission_risk`（存在時）
- `debug_multi_question`（存在時）

## 保存先

- 推奨ディレクトリ: `scripts/_logs/production/`
- ファイル形式: `jsonl`
- ローテーション: 日次 (`prod_YYYY-MM-DD.jsonl`)

## 本番有効化（環境変数）

- `RAG_PROD_LOG_ENABLED=1`
- `RAG_PROD_LOG_DIR=/path/to/log/dir`（任意）
- `RAG_PROD_LOG_RETENTION_DAYS=30`（任意）
- `RAG_PROD_LOG_TEXT_MAX=1200`（任意）

出力ファイル名は `rag_chat_YYYY-MM-DD.jsonl`。

## 保持期間

- 生ログ: 30日
- 要約ログ: 180日

## マスキング方針

保存前に以下をマスクする。

- メールアドレス
- 電話番号
- クレジットカード様文字列
- 氏名に該当しうる自由入力（必要に応じて）

## 監視指標

- `decision_type` 分布（answer/deny/escalation/clarification）
- `phase_timing_ms.total` の p50/p95
- `llm_escalation` の割合
- `permission_sensitive` の割合
- `multi_question` 経路の割合

## 日次運用

1. 当日ログを集約
2. `incident_taxonomy.md` の分類軸で失敗をラベル付け
3. 重大ケースを回帰ケース候補に登録
