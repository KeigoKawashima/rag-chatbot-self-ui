# Facility Rollout Guide

最終更新: 2026-03-04

このメモは、別施設の RAG を横展開する際に、何を差し替えればよいかを簡潔に残すためのものです。

## 前提

- 現行アーキテクチャでは、コード本体よりも KB 設計の差分が支配的です。
- 施設追加時は、コードを大きく変えるより、SoT / dataset / index / 回帰質問セットを差し替える前提で進めます。
- `chunkspec` の粒度と情報採否は、必ず [chunkspec_authoring_policy.md](/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/docs/chunkspec_authoring_policy.md) に従います。

## 主な差し替え対象

### 1. SoT / chunkspec

- 施設固有の事実を SoT に入れる
- 宿泊ガイド原稿をそのまま写経しない
- 予約前RAGに不要な運用詳細・資格情報・強いペナルティ表現は落とす
- 特に差が出やすい論点:
  - 設備
  - 滞在ルール
  - support 導線
  - 周辺施設
  - 営業/利用条件
- 最重要なのはここ

### 2. dataset / index

- SoT から dataset を再生成
- index を施設ごとに構築
- 現行フローをそのまま流用可能

### 3. 回帰質問セット

- 施設共通質問
  - Wi-Fi
  - 駐車場
  - チェックイン/アウト
  - キャンセル
  - 問い合わせ
- 施設固有質問
  - 設備固有
  - ローカル事情
  - 特殊運用
- この 2 層で持つのが自然

### 4. permission-sensitive の施設固有語義

- 基本ロジックは共通でよい
- ただし施設固有の語義だけは確認が必要
- 例:
  - バルコニー
  - 外気浴
  - 中庭
  - デッキ
- 運営用語とユーザー表現のズレがある場合は、KB か限定 rewrite で吸収する

### 5. support / deny / Tier3 文面

- コード構造は共通
- 連絡先や導線だけ施設ごとに差し替える
- support chunk と固定文の整合を確認する

## そのまま使い回せるもの

- permission-risk
- permission-sensitive
- multi-question
- evidence constraints
- scope guards
- answer formatting
- rewrite policy
- clarification policy

要するに、施設差分の大半は KB 側に寄る。

## 実務手順

1. SoT を作る
2. dataset を再生成する
3. index を構築する
4. 共通回帰 + 施設固有回帰を回す
5. 誤答を KB 責務かコード責務かに切り分ける

## 結論

- 横展開の難所はコード移植ではなく KB 設計
- 今の構造は別施設展開に向いている
- 成功率を左右するのは SoT の質と回帰質問セット
