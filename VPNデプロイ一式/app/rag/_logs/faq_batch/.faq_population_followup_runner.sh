#!/usr/bin/env bash
set -euo pipefail
ROOT="/Users/keigokawashima/Desktop/Cursor/作業用/チャットbot/自前UI"
LOGROOT="$ROOT/rag/docs/runtime_logs"
FIRST_JSON="$LOGROOT/2026-04-02/faq_population_batch_2026-04-02T07-01-29-297Z.json"
SECOND_STDOUT="$LOGROOT/faq_population_population300_2026-04-02.stdout"
MANIFEST_OUT="$LOGROOT/faq_population_suite_local_$(date +%Y-%m-%dT%H-%M-%S).json"
MERGED_OUT="$LOGROOT/faq_population_500_merged_$(date +%Y-%m-%dT%H-%M-%S).tsv"
while true; do
  read -r COMPLETED TOTAL ERRORS < <(FIRST_JSON="$FIRST_JSON" python3 - <<'PY2'
import json, os
p=os.environ['FIRST_JSON']
obj=json.load(open(p,encoding='utf-8'))
print(obj['completed'], obj['total'], obj['errors'])
PY2
)
  echo "first_progress ${COMPLETED}/${TOTAL} errors=${ERRORS}"
  if [ "$COMPLETED" -ge "$TOTAL" ]; then
    break
  fi
  sleep 30
done
env FAQ_POPULATION_LOG_ROOT="$LOGROOT" FAQ_POPULATION_TSV_PATH="$ROOT/scripts/_fixtures/rag_population_300_v1.tsv" FAQ_POPULATION_IMPORT_TO_FAQ_REVIEW=0 node "$ROOT/scripts/run_faq_population_batch_from_tsv.mjs" > "$SECOND_STDOUT"
ROOT="$ROOT" LOGROOT="$LOGROOT" FIRST_JSON="$FIRST_JSON" SECOND_STDOUT="$SECOND_STDOUT" MANIFEST_OUT="$MANIFEST_OUT" MERGED_OUT="$MERGED_OUT" python3 - <<'PY3'
import json, csv, os, pathlib
first_json=pathlib.Path(os.environ['FIRST_JSON'])
first_tsv=first_json.with_suffix('.tsv')
second_stdout=pathlib.Path(os.environ['SECOND_STDOUT'])
second_paths=json.loads(second_stdout.read_text(encoding='utf-8'))
second_tsv=pathlib.Path(second_paths['tsv'])
manifest=pathlib.Path(os.environ['MANIFEST_OUT'])
merged=pathlib.Path(os.environ['MERGED_OUT'])
with merged.open('w',encoding='utf-8',newline='') as w:
    w.write('query	answer	answered_by	dataset
')
    for tsv,name in ((first_tsv,'manual260318'),(second_tsv,'population300')):
        with tsv.open(encoding='utf-8',newline='') as f:
            rows=list(csv.reader(f,delimiter='	'))
        for row in rows[1:]:
            if row:
                w.write('	'.join(row+[name])+'
')
manifest.write_text(json.dumps({'first_json':str(first_json),'first_tsv':str(first_tsv),'second_tsv':str(second_tsv),'merged_tsv':str(merged)},ensure_ascii=False,indent=2),encoding='utf-8')
print(manifest)
print(merged)
PY3
