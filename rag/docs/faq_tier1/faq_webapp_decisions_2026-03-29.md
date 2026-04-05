# FAQ Web App Decisions

最終更新: 2026-03-29

## FAQ no-hit の一次分類

- `key_extend`
- `document_gap`
- `query_interpretation_issue`

## 画面導線

- `/admin/faq/key/`
  - key 追加提案の承認
- `/admin/faq/document/considering_issue/`
  - Codex CLI と会話しながら論点を検討
- `/operator/kb/`
  - 既存 operator-review UI を KB 側へスライド
- `/operator/faq/`
  - 運営が FAQ 文面提案を作成
- `/admin/faq/document/apply/`
  - 文面受諾 / 差し戻し / key設定 / 反映

## 役割分離

- operator は文面提案のみ行う
- key / derived key の設定は admin/document 側で行う
- `query_interpretation_issue` は FAQ review に流さず、開発監査へ送る

## `considering_issue`

- 同じチャットbot UI を転用する
- ワークスペース全体へアクセスして
  - ログ確認
  - 前後会話確認
  - 回帰テスト
  - 再現確認
  を行える前提にする
- 保存単位はセッション単位
- 作業をやめたら次回は 0 からでよい
- チャットから更新できる項目は `problem_statement` のみ
- 次は固定表示とする
  - `current_query`
  - `current_answer`
  - `topic_family_faqs`
  - `condition_topic`
  - `target_faq_id`

## operator に渡す入力

- 実際のクエリ
- plain text の文面欄
- 同一テーマ FAQ 一覧
- 元処理で引かれた `condition_topic`
- key 追加欄

補足:
- `同一テーマ FAQ 一覧` は同じ通常トピック配下の FAQ 一式
- `problem_statement` は Codex CLI が叩き台を作り、管理者が必要に応じて手直しする

## document apply での key 設定

- `+ keyを追加`
- `+ derived keyを追加`
で入力欄を増やす
- 保存時に配列へ正規化する

保存形:
```json
{
  "query_topic_keys": ["a", "b"],
  "derived_topic_keys": ["x", "y"]
}
```

- `condition_topic` は参照用に表示する
- 管理者はそれを見ながら key / derived key を設定する

## 将来対応

- 回答生成中は新しいクエリ送信を禁止する
- ただし回答の中断は許可する
- スコープは「中断はできるが、新規送信はできない」までとする
