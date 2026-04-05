# 変更履歴
- 2026-02-XX: 合意ログ、Context Handling、Clarificationポリシー追記。
- 2026-02-XX: 監査証拠性（KB固定）と UI/Backend IF（将来実装枠）を追記。

# RAG要件ログ（実装方針）

## TL;DR
- 本ログは、RAGの将来実装（Escalation条件固定、数値ガード、`kb_version` 追跡、UIレスポンス固定）を再現可能にするための要件記録である。
- 現フェーズは「要件固定と監視可能化」が目的であり、生成ロジックの挙動変更は行わない。
- `facts_intake` 等の前処理ログとは分離し、本ログはRAG専用領域で管理する。

## 1. スコープ
### 観察（fact）
- 本ログの対象は RAG（retrieval / answer / eval / risk monitor）。
- 前処理（facts_intake・正規化）とはログ領域を分離する必要がある。

### 解釈（interpretation）
- 実装前に要件を固定しないと、監査時に「何を満たしたか」が曖昧になる。

### 判断（decision）
- RAG要件は `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/_logs/spec/` 配下で独立管理する。

## 2. kb_version（ナレッジ版管理）
### 観察（fact）
- 評価結果やチャットログには、どの知識版を使ったかの紐付けが必要。
- 現行 index は `/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI/rag/index/HKN001GNSN.index.json`。

### 解釈（interpretation）
- `kb_version` が無いと、同じ質問でも結果差分の原因を追跡できない。

### 判断（decision）
- `kb_version` は「index生成日時または indexハッシュ」を採用する。
- 最低限保存するメタ項目は以下:
  - `facility_id`
  - `index_path`
  - `kb_version`
  - `retrieval_params`（`topK`, 閾値, rerank有無）
  - `model`（生成・埋め込み）
  - `used_chunks` / `candidate_chunks`
  - `trace_id`

## 3. Tier3 Escalation条件（構造条件）
### 観察（fact）
- 現在の運用課題は「確信度」ではなく、危険条件を if 文で機械判定する必要がある点。

### 解釈（interpretation）
- 主観的スコアより、固定条件（enum含む）で判定した方が監査可能性が高い。

### 判断（decision）
- 将来実装では Escalation 判定を if 文で固定化する。
- 最低条件:
  - citations無し
  - 事故カテゴリ該当 + 必須条件欠落
  - escalationワード検出
  - 強いネガ感情
  - 例外/タイムアウト等フェイルセーフ
- `escalate_reason` は enum 化を前提に設計する。

## 4. 数値ガード（料金・キャンセル・規約）
### 観察（fact）
- 料金・割合・日数などの数値は、運用事故（誤案内）に直結しやすい。

### 解釈（interpretation）
- 数値の言い換えや補完を許すと、引用整合が崩れる。

### 判断（decision）
- 数値を返す場合は、引用チャンクに同一数値が存在することを必須化する。
- レンジ表現は、引用側がレンジである場合のみ許可する。
- ガード不成立時は Escalation へ遷移する。

## 5. PIIマスキング方針
### 観察（fact）
- 監査ログには再現性が必要だが、個人情報をそのまま残すべきではない。

### 解釈（interpretation）
- 生ログ保持よりも、sanitize済みログを標準とする方が安全。

### 判断（decision）
- ログ保存前に sanitize を必須化する。
- 最低限マスク対象:
  - 電話番号
  - メールアドレス
  - クレジットカード様式
  - 住所らしき長文
- raw保存は原則しない（必要時は短期・限定運用）。

## 6. フェイルセーフ
### 観察（fact）
- retrieval失敗、LLM失敗、JSON parse失敗は現実に発生しうる。

### 解釈（interpretation）
- 失敗時に通常回答を返すと誤案内リスクが上がる。

### 判断（decision）
- retrieval失敗/LLM失敗/JSON parse fail は必ず Tier3 文面にフォールバックする。

## 7. UIレスポンスJSON固定（将来）
### 観察（fact）
- UI連携では、レスポンス形状が変わると監視・解析が崩れる。

### 解釈（interpretation）
- 早期に契約形を固定することで、後続実装の差分を管理できる。

### 判断（decision）
- 将来の固定レスポンス:
  - `mode` (`tier1|tier2|tier3`)
  - `answer_text`
  - `citations[]`
  - `escalate` (boolean)
  - `escalate_reason` (enum)
  - `kb_version`
  - `trace_id`

## 8. 今フェーズでやらないこと
- answerer/retriever の動作変更
- Escalation本実装
- 数値ガード本実装
- UIレスポンス契約の強制

## 9. 合意事項（2026-02-XX 追記）
### 観察（fact）
- 優先順位は `事故ゼロ > 業務削減 > CVR` で合意。
- 「業務工数60%削減」「CVR15%向上」は仮置きで、現時点では評価指標の確定対象外。
- CVR向上は「事実回答（ボディ）＋文脈に沿った自然なクロージング」の二段構造で進める方針。
- チャットbot導入メリットとして以下を重視:
  - コンテキストを踏まえた回答
  - 事故ゼロ（RAGソースから適切に根拠取得）
  - 意図理解と確認質問（clarification）

### 解釈（interpretation）
- 当面は安全性KPIを優先し、効率・CVRは後追いで計測設計するのが妥当。

### 判断（decision）
- 本フェーズの成功条件は「事故ゼロ運用を崩さないこと」とする。
- CVR/業務削減の定量化は別フェーズで要件化する。

## 10. Context Handling（会話文脈）
### 10.1 定義
### 観察（fact）
- 会話コンテキストは「直近Nターンのユーザー意図」。
- 施設固有の事実は KB の引用（citations）で担保する。

### 解釈（interpretation）
- ユーザー事情と施設事実を混ぜると、誤案内時の責任境界が曖昧になる。

### 判断（decision）
- 会話コンテキストと施設固有事実は分離して扱う。
- 施設固有の数値/規約/条件は必ず citation に紐づける。

### 10.2 事故ゼロガード
### 観察（fact）
- 数値・規約の誤答は事故リスクが高い。

### 解釈（interpretation）
- 引用なしで断定すると、再現性と監査性が失われる。

### 判断（decision）
- 施設固有の数値/規約/条件を答える場合:
  - 同一数値が引用に存在することを必須とする。
  - 成立しない場合は Tier3（人間Escalation）に送る。
- 会話文脈（希望/状況）を反映する場合:
  - 文中で「ユーザー希望/状況」と「施設事実（引用）」を分離して書く方針。
  - 推測断定は禁止し、要確認または確認質問へ遷移する。

### 10.3 コンテキスト保持方針（要確認）
### 観察（fact）
- 直近保持ターン数はカテゴリにより必要量が異なる可能性がある。

### 解釈（interpretation）
- 一律ターン数は実装しやすいが、精度と安全性の最適点が未確定。

### 判断（decision）
- 将来はカテゴリ別制御の余地を残す。
- 初期実装は単純化（例: 直近6〜10ターン）で開始してよい（要確認事項）。

## 11. Clarification（確認質問）ポリシー
### 11.1 目的
### 観察（fact）
- 意図曖昧な質問では、引用があっても誤案内リスクが残る。

### 解釈（interpretation）
- 断定回答より確認質問を先に返す方が事故率を下げられる。

### 判断（decision）
- 確認質問は「事故回避のための構造機能」として導入する。

### 11.2 発火条件（将来コード化）
### 観察（fact）
- 以下のいずれかで誤案内リスクが上がる:
  - 質問が複数解釈できる（例: 追加料金の対象不明）
  - citations が複数チャンクに跨り根拠選択が曖昧
  - 同一テーマ内に条件分岐が多く、前提不足で誤答しやすい
  - 前ターン条件が不足（何匹/何泊/いつ/誰が など）

### 解釈（interpretation）
- この状態で断定すると「正しい事実の誤適用」が起きる。

### 判断（decision）
- 上記条件を満たす場合は断定回答を避け、確認質問または Tier3 に遷移する。

### 11.3 確認質問テンプレ（例）
- 「追加料金について、ペット（1匹2,000円/泊）・アーリーチェックイン・清掃など、どの項目のことを指していますか？」
- 「『いつ』の話かだけ確認させてください。チェックイン当日の前倒しの可否ですか？」

### 11.4 Clarification と Tier3 の切り分け
### 観察（fact）
- 一部ケースは質問で絞り込めるが、一部は根拠欠落のため絞り込み不能。

### 解釈（interpretation）
- 同じ未確定状態でも、対処は2段階で分ける必要がある。

### 判断（decision）
- 確認質問で安全に絞り込める場合: clarification
- 絞り込んでも根拠が出ない/数値がない/規約が不明な場合: Tier3

## 12. 監査証拠性（KB固定）
### 観察（fact）
- 監査時に「どのKB/どの評価結果を見たか」が再現できないと、検証結果の正当性が担保できない。

### 解釈（interpretation）
- `/tmp` 配下の結果は消失しうるため、証跡用ログにはハッシュ付きで固定情報を残す必要がある。

### 判断（decision）
- 監査ログに最低限残すメタは以下:
  - `index_path` / `index_sha256`
  - `eval_path` / `eval_sha256`
  - `facility`
  - `kb_version`
  - `top_k`

## 13. UI/Backend IF（将来実装枠）
### 観察（fact）
- 現時点では IF を実装固定していないが、将来の clarification / escalation 実装に向けた枠が必要。

### 解釈（interpretation）
- 先に JSON 枠を合意しておくと、UI連携と監査の互換性を維持しやすい。

### 判断（decision）
- 以下を「将来の固定JSON枠」としてログ仕様上定義する（現時点は未実装）:
  - `decision_type`: `answer | clarification | escalation`
  - `escalation_reason`: 候補リスト（enum化前提）
  - `citations`: `chunk_id` 配列
  - `safety_flags`: PII 等の安全フラグ

## Event A: 証跡を満たす公開（dreseo.comサブドメイン + iframe）を「そのまま本番土台」にする

### 目的（Why）
- 自分のデスクトップで動くだけでなく「公開できる」ことの証跡を残す
- 証跡の構成を捨てず、そのまま本番実装へ育てる（作り直し回避）

### スコープ（What）
- dreseo.com 配下のサブドメインで
  - UI（静的ページ）を公開
  - API（rag/server/app.js）を公開
  - UIをdreseo.com内で iframe 埋め込みできる状態にする
- ただし「本番として最低限安全」な要件を先に入れる（Mustのみ）

### 前提（Facts）
- dreseo.com は Xserver（共有サーバ）で運用中
- 現状のローカルAPIは Node で稼働（/health, /chat）
- HOST は 127.0.0.1 をデフォルトに変更済み（Nginxリバプロ前提として妥当）
- 回答エンジンは citation marker を必須化し、multi-question合成・要確認処理を搭載済み

### Must（証跡＝本番土台にする最低条件）
1. API保護を必ず入れる（いずれか1つ）
   - Basic認証（最短で実装）
   - shared secret トークン（UI→APIのヘッダに付与）
   - IP制限（固定IPがある場合は最強）
2. レート制限（Nginxで limit_req）
   - “外に晒した瞬間の課金事故”を防ぐ
3. 常駐と復旧（systemd か pm2）
   - 落ちたら自動復帰、ログが残る

### Should（本番として育てるために早めに）
- UIとAPIをサブドメイン分離（例：rag-ui / rag-api）
- CORS を * から絞る（UIドメインのみ許可）
- iframe 制御（CSP frame-ancestors）を設定して埋め込み先を限定
- 観測性：アクセスログ / アプリログ / エラー監視の導線

### 非目標（Not now）
- 認証基盤（ログイン/ユーザー管理）や管理画面の実装
- オートデプロイ（CI/CD）
- 多施設対応やテナント化

### 受入条件（Acceptance）
- HTTPSで以下が動く
  - https://rag-api.dreseo.com/health -> {ok:true}
  - https://rag-ui.dreseo.com/ でUI表示
  - UIからAPIに問い合わせが通り回答が返る
- 外部からAPIを叩いても「保護（Basicまたはトークン等）」が効く
- レート制限が効いている（短時間連打で 429 等）
- サーバ再起動後も自動で復帰（systemd/pm2）
- 証跡として、設定・コマンド・疎通結果ログを残す（どこに何を入れたか追跡可能）
