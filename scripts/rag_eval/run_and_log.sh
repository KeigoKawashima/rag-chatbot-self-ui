#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${PROJECT_ROOT}"

RUN_ID="$(date +%Y%m%d_%H%M%S)"
RUN_DIR="rag/_logs/runs/${RUN_ID}"
mkdir -p "${RUN_DIR}"

COMMAND="node scripts/rag_eval/run_tests.js"
CWD="$(pwd)"
TIMESTAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
SCRIPT_PATH="${SCRIPT_DIR}/run_and_log.sh"

sha256_file() {
  local f="$1"
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$f" | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$f" | awk '{print $1}'
  else
    openssl dgst -sha256 "$f" | awk '{print $NF}'
  fi
}

json_escape() {
  python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$1"
}

GIT_HEAD=""
if git rev-parse --verify HEAD >/dev/null 2>&1; then
  GIT_HEAD="$(git rev-parse HEAD)"
fi

GIT_STATE="dirty"
if [ -z "$(git status --porcelain 2>/dev/null || true)" ]; then
  GIT_STATE="clean"
fi

if command -v git >/dev/null 2>&1 && [ "${GIT_STATE}" = "dirty" ]; then
  git status --porcelain > "${RUN_DIR}/git_status.txt" || true
  git diff > "${RUN_DIR}/git_diff.patch" || true
  git diff --cached > "${RUN_DIR}/git_diff_staged.patch" || true
fi

NODE_VERSION=""
if command -v node >/dev/null 2>&1; then
  NODE_VERSION="$(node -v 2>/dev/null || true)"
fi

TEST_QUERIES_FILE=""
if [ -f "test_queries.json" ]; then
  TEST_QUERIES_FILE="test_queries.json"
elif [ -f "rag/eval/queries.jsonl" ]; then
  TEST_QUERIES_FILE="rag/eval/queries.jsonl"
fi

TEST_QUERIES_SHA256=""
if [ -n "${TEST_QUERIES_FILE}" ] && [ -f "${TEST_QUERIES_FILE}" ]; then
  TEST_QUERIES_SHA256="$(sha256_file "${TEST_QUERIES_FILE}")"
fi

LOCKFILE_PATH=""
for lf in package-lock.json pnpm-lock.yaml yarn.lock npm-shrinkwrap.json; do
  if [ -f "$lf" ]; then
    LOCKFILE_PATH="$lf"
    break
  fi
done

LOCKFILE_SHA256=""
if [ -n "${LOCKFILE_PATH}" ]; then
  LOCKFILE_SHA256="$(sha256_file "${LOCKFILE_PATH}")"
fi

RUN_TESTS_SHA256=""
if [ -f "scripts/rag_eval/run_tests.js" ]; then
  RUN_TESTS_SHA256="$(sha256_file "scripts/rag_eval/run_tests.js")"
fi

cat > "${RUN_DIR}/meta.json" <<META
{
  "run_id": $(json_escape "${RUN_ID}"),
  "timestamp": $(json_escape "${TIMESTAMP}"),
  "git_head": $(json_escape "${GIT_HEAD}"),
  "git_state": $(json_escape "${GIT_STATE}"),
  "node_version": $(json_escape "${NODE_VERSION}"),
  "command": $(json_escape "${COMMAND}"),
  "cwd": $(json_escape "${CWD}"),
  "project_root": $(json_escape "${PROJECT_ROOT}"),
  "script_path": $(json_escape "${SCRIPT_PATH}")
}
META

cat > "${RUN_DIR}/inputs.json" <<INPUTS
{
  "test_queries_file": $(json_escape "${TEST_QUERIES_FILE}"),
  "test_queries_sha256": $(json_escape "${TEST_QUERIES_SHA256}"),
  "lockfile_sha256": $(json_escape "${LOCKFILE_SHA256}"),
  "run_tests_sha256": $(json_escape "${RUN_TESTS_SHA256}")
}
INPUTS

EXIT_CODE=0
: > "${RUN_DIR}/stdout.log"
: > "${RUN_DIR}/stderr.log"
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' "preflight failed: node command not found" >> "${RUN_DIR}/stderr.log"
  EXIT_CODE=127
fi
if [ ! -f "scripts/rag_eval/run_tests.js" ]; then
  printf '%s\n' "preflight failed: scripts/rag_eval/run_tests.js not found at ${PROJECT_ROOT}/scripts/rag_eval/run_tests.js" >> "${RUN_DIR}/stderr.log"
  EXIT_CODE=66
fi

if [ "${EXIT_CODE}" -ne 0 ]; then
  printf '%s\n' "${EXIT_CODE}" > "${RUN_DIR}/exit_code.txt"
  exit "${EXIT_CODE}"
fi

set +e
node scripts/rag_eval/run_tests.js > "${RUN_DIR}/stdout.log" 2> "${RUN_DIR}/stderr.log"
EXIT_CODE=$?
set -e

printf '%s\n' "${EXIT_CODE}" > "${RUN_DIR}/exit_code.txt"

if [ -f "scripts/rag_eval/rag_eval_results.json" ]; then
  cp "scripts/rag_eval/rag_eval_results.json" "${RUN_DIR}/rag_eval_results.json"
fi
if [ -f "scripts/rag_eval/rag_eval_report.md" ]; then
  cp "scripts/rag_eval/rag_eval_report.md" "${RUN_DIR}/rag_eval_report.md"
fi
if [ -f "scripts/rag_eval/rag_eval_report_answer_only.md" ]; then
  cp "scripts/rag_eval/rag_eval_report_answer_only.md" "${RUN_DIR}/rag_eval_report_answer_only.md"
fi
if [ -f "rag/_logs/pending/KB_GAPS_PENDING.md" ]; then
  cp "rag/_logs/pending/KB_GAPS_PENDING.md" "${RUN_DIR}/KB_GAPS_PENDING.md"
fi

exit "${EXIT_CODE}"
