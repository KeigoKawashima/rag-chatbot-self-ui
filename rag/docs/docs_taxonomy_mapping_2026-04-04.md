# Docs Taxonomy Mapping (2026-04-04)

## 目的

`rag/docs/*` の現行文書を、将来の物理再編先である

- `specs`
- `operations`
- `analysis`
- `backlog`

のどこへ寄せるかを先に固定する。  
この文書は **物理移動前のマッピング表** であり、実移動は別タスクで行う。

---

## 方針

1. いまは `rag/docs/*` を物理正本のまま維持する
2. README / sub-README で導線を作る
3. 物理再編が必要になった時は、この表に従って移す

---

## Mapping

### `specs` に寄せる

- `webapp_backoffice_v1_2026-04-03.md`
- `source_of_truth_definition_2026-04-04.md`
- `frontend_formal_legacy_map_2026-04-04.md`
- `answerer_legacy_freeze_2026-04-04.md`
- `operator_review_page_spec.md`
- `admin_triage_page_spec.md`
- `chunkspec_jsonl_generation_spec.md`
- `rag_tier_spec.md`
- `goal_preference_contract_design.md`
- `faq_tier1/*`
- `flows/*`

### `operations` に寄せる

- `ops/deploy_runbook.md`
- `ops/kb_update_runbook.md`
- `runtime_artifact_policy_2026-04-04.md`
- `facility_rollout_guide.md`

### `analysis` に寄せる

- `repo_responsibility_inventory_2026-04-04.md`
- `domain_live_audit_2026-04-04.md`
- `operator_alignment_explanation.md`
- `operator_review_candidate_criteria.md`
- `regression_responsibility_baseline.md`
- `responsibility_downstream_contract.md`
- `source_evidence/*`
- `faq_source/*`
- `operator_review_answer_remap/*`
- `gensen_kb_operator_answer_audit.md`
- `gensen_kb_reinspection_20260327.md`
- `gensen_kb_user_intent_audit.md`
- `faq_gnsn_*`
- `faq_candidate_topics.md`
- `faq_information_inclusion_criteria.md`
- `faq_kb_rag_layer_alignment.md`
- `faq_selection_design_memo.md`

### `backlog` に寄せる

- `repo_reorganization_backlog_2026-04-04.md`
- `repository_reorganization_master_plan_2026-04-04.md`
- `reorganization_open_decisions_2026-04-04.md`
- `webapp_backoffice_remaining_backlog_2026-04-03.md`
- `webapp_consistency_rollout_backlog_2026-04-03.md`
- `kb_review_flow_fix_backlog_2026-04-03.md`
- `pending/*`
- `backoffice_followups/*`
- `gensen_kb_task_inventory.md`
- `gensen_kb_diff_plan.md`
- `gensen_kb_exception_policy.md`

---

## 保留事項

- 日付付き単発文書のうち、分析と仕様の中間にあるものは、README 導線を優先し物理移動は急がない
- `faq_tier1/*` と `flows/*` はそれぞれ sub-README があるため、ディレクトリ単位で `specs` 相当とみなす

---

## 完了条件

- docs 物理再編が必要になった時に、移動先で迷わない
- README 導線と物理再編方針が矛盾しない
