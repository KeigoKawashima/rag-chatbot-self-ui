
# Hotel Concierge Chat (Mock)

## 概要
宿泊施設向けチャットコンシェルジュのUIモックおよび3層ロジック（固定FAQ→辞書→AI）の実装です。
ボタン操作と自由入力の両方に対応し、段階的な応答ロジックを実証します。

## 仕様

### ロジック構造
以下の順序でユーザーの入力を処理します (`logic/engine.js`)：

1.  **Layer 1: 固定FAQ (Fixed FAQ)**
    *   ボタンのラベルまたはIDと完全一致する場合、即座に定型文を返します。
    *   実装: `logic/fixedFaq.js`

2.  **Layer 2: 辞書 (Dictionary)**
    *   キーワードや類義語（例：「入室」→「チェックイン」）によるマッチングを行います。
    *   実装: `logic/dictionary.js`

3.  **Layer 3: AI (AI Stub)**
    *   上記で解決しない場合、AI（現在はスタブ）にフォールバックします。
    *   ※現在は固定のお問い合わせ誘導メッセージを返します。
    *   実装: `ai/aiClient.js`

## フォルダ構成
```
hotel-chat/
├── frontend/          # UI層
│   ├── index.html     # エントリポイント
│   ├── styles.css     # デザイン
│   └── main.js        # UIロジック
├── logic/             # ロジック層
│   ├── engine.js      # ロジックのオーケストレーター
│   ├── fixedFaq.js    # Layer 1 実装
│   ├── dictionary.js  # Layer 2 実装
│   └── responses.js   # 固定回答データ
└── ai/                # AI層
    └── aiClient.js    # Layer 3 実装（スタブ）
```

## 起動手順

本プロジェクトは静的なHTML/JSで動作するため、ブラウザで直接開くか、簡易サーバーで起動できます。

### 方法1: 簡易サーバーを使用する (推奨)
プロジェクトルートで以下のコマンドを実行してください（Node.js環境）。

```bash
npx http-server hotel-chat
```
表示されたURL（例: `http://127.0.0.1:8080/frontend/`）にアクセスしてください。

### 方法2: VS Code Live Server
VS Codeの拡張機能「Live Server」を使用している場合は、`hotel-chat/frontend/index.html` を右クリックして "Open with Live Server" を選択してください。

## 動作確認用シナリオ

1.  **ボタン動作確認**
    *   「チェックイン/アウト時間」等のボタンを押す → 正しい定型文が返るか確認。

2.  **辞書動作確認**
    *   入力欄に「入室」や「車」と入力 → チェックインや駐車場の回答が返るか確認。

3.  **AIフォールバック確認**
    *   入力欄に「焚き火できますか？」等の未定義な質問を入力 → お問い合わせ誘導メッセージが返るか確認。