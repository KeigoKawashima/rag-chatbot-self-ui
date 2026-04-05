# cancel_policy 派生トリアージ 2026-04-02

## 事実

- [C1] 通常のキャンセル規定は既に FAQ で閉じている。  
  根拠:
  - `faq_id = cancel_policy`
  - 元ソース:
    - `rag/docs/faq_source/チャットボット回答集 - GNSN.csv`
    - `rag/docs/faq_source/チャットボット回答集 - GNSN_New.csv`
    - `rag/docs/faq_source/チャットボット回答集 - GNSN_integrated_drafts.csv`

- [C2] 宿泊日の変更は、キャンセルとは別扱いで、運営との個別相談が必要という SoT がある。  
  根拠:
  - `rag/data/processed/HKN001GNSN.dataset.jsonl`
  - `HKN001GNSN-003`

- [C3] 500問ログでは、悪天候・交通機関欠航・体調不良・日程変更比較・返金反映時期が LLM 側に残っている。  
  根拠:
  - `rag/_logs/faq_batch/faq_population_500_merged_2026-04-01.tsv`
  - 対象例:
    - `台風などの天災でのキャンセル規定はどうなっていますか？`
    - `台風や大雪など悪天候の場合のキャンセル対応はどうなりますか？`
    - `交通機関の欠航や運休時はキャンセル料免除になりますか？`
    - `体調不良で行けなくなった場合の扱いはどうなりますか？`
    - `日程変更とキャンセルではどちらが得ですか？`
    - `返金はどのくらいで反映されますか？`

- [C4] 悪天候・欠航/運休・返金反映時期について、通常 FAQ と別に固定回答で言い切れる SoT は確認できていない。  
  根拠:
  - `rag/docs/faq_source/チャットボット回答集 - GNSN.csv`
  - `rag/docs/faq_source/チャットボット回答集 - GNSN_New.csv`
  - `rag/data/processed/HKN001GNSN.dataset.jsonl`

## 仮説

- [H1] `日程変更` は通常 FAQ として Tier1 に上げる価値がある。  
  検証方法:
  - `宿泊日を変更できますか？`
  - `日程変更はできますか？`
  の precheck / live hit を確認する。  
  反証条件:
  - `cancel_policy` や `guest_count_change` に誤吸着し、自然に分離できない。  
  関連責務:
  - `faq selector`

- [H2] 悪天候・欠航/運休は、今の SoT では FAQ 化しない方が安全である。  
  検証方法:
  - 運営確認または明示ソースが追加されるまで Tier2 実測を維持する。  
  反証条件:
  - `特例なし` もしくは `特例あり` の確定ソースが見つかる。  
  関連責務:
  - `faq scope control`

## 施策候補

- [faq selector] `date_change_policy` を通常 FAQ として追加し、`日程変更` 系 query を Tier1 に寄せる。  
  期待改善指標:
  - `日程変更` 系 query の FAQ hit  
  副作用監視:
  - `cancel_policy` との誤吸着

- [faq scope control] `bad_weather_cancel` / `transport_disruption_cancel` / `refund_timing` は現時点では FAQ 化しない。  
  期待改善指標:
  - SoT 不足の固定文誤答を防ぐ  
  副作用監視:
  - Tier2/Tier3 残存件数
