#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 3 ]; then
  echo "Usage: $0 <batch_json> <output_tsv> <dataset_name> [interval_seconds]" >&2
  exit 1
fi

BATCH_JSON="$1"
OUTPUT_TSV="$2"
DATASET_NAME="$3"
INTERVAL_SECONDS="${4:-30}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BUILD_SCRIPT="$SCRIPT_DIR/build_faq_population_analysis_sheet.mjs"

while true; do
  node "$BUILD_SCRIPT" "$BATCH_JSON" "$OUTPUT_TSV" "$DATASET_NAME" >/dev/null 2>&1 || true

  if python3 - "$BATCH_JSON" <<'PY'
import json, sys
path = sys.argv[1]
with open(path, 'r', encoding='utf-8') as f:
    data = json.load(f)
completed = int(data.get('completed') or 0)
total = int(data.get('total') or 0)
raise SystemExit(0 if total > 0 and completed >= total else 1)
PY
  then
    break
  fi

  sleep "$INTERVAL_SECONDS"
done

node "$BUILD_SCRIPT" "$BATCH_JSON" "$OUTPUT_TSV" "$DATASET_NAME" >/dev/null 2>&1 || true
