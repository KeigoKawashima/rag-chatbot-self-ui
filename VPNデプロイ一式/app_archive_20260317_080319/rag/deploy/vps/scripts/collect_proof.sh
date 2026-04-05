#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:-rag.dreseo.com}"
ARG2="${2:-}"
ARG3="${3:-}"
if [[ "${ARG2}" == /* ]]; then
  VPS_IP=""
  BASE_PATH="${ARG2}"
else
  VPS_IP="${ARG2}"
  BASE_PATH="${ARG3:-/yado-chat/noel/gensen}"
fi
OUT_DIR_DEFAULT="/var/log/rag-deploy/proof_$(date +%Y%m%d_%H%M%S)"
OUT_DIR="${RAG_PROOF_DIR:-${OUT_DIR_DEFAULT}}"
APP_DIR="/opt/rag-app"

mkdir -p "${OUT_DIR}" 2>/dev/null || {
  OUT_DIR="/tmp/rag-deploy/proof_$(date +%Y%m%d_%H%M%S)"
  mkdir -p "${OUT_DIR}"
}

run_optional() {
  local cmd="$1"
  shift
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "SKIP: ${cmd} not found"
    return 0
  fi
  "$@" || true
}

{
  echo "## timestamp"
  date -u +"%Y-%m-%dT%H:%M:%SZ"
  echo

  echo "## versions"
  run_optional uname uname -a
  if [ -d "${APP_DIR}/.git" ]; then
    echo "git_head: $(git -C "${APP_DIR}" rev-parse HEAD 2>/dev/null || echo UNKNOWN)"
  else
    echo "git_head: NOT_FOUND(${APP_DIR}/.git)"
  fi
  run_optional nginx nginx -v 2>&1
  run_optional node node -v
  run_optional certbot certbot --version
  echo

  echo "## systemd status"
  run_optional systemctl systemctl --no-pager --full status rag-api
  run_optional systemctl systemctl --no-pager --full status rag-api.service
  echo

  echo "## journal (rag-api, last 200 lines)"
  run_optional journalctl journalctl -u rag-api.service --no-pager -n 200
  echo

  echo "## ufw"
  run_optional ufw ufw status verbose
  echo

  echo "## nginx config test"
  run_optional nginx nginx -t
  echo

  echo "## dns lookup"
  run_optional getent getent ahosts "${DOMAIN}"
  echo

  echo "## health (HEAD)"
  run_optional curl curl -I "https://${DOMAIN}${BASE_PATH}/health"
  echo

  echo "## localhost health (Node direct)"
  run_optional curl curl -i "http://127.0.0.1:8787/health"
  echo

  echo "## health (GET)"
  run_optional curl curl -i "https://${DOMAIN}${BASE_PATH}/health"
  echo

  echo "## chat (HEAD)"
  run_optional curl curl -I "https://${DOMAIN}${BASE_PATH}/chat"
  echo

  echo "## chat (POST)"
  run_optional curl curl -i -X POST "https://${DOMAIN}${BASE_PATH}/chat" \
    -H "Content-Type: application/json" \
    -d '{"query":"チェックインは何時ですか？"}'
  echo

  if [ -n "${VPS_IP}" ]; then
    echo "## health (HEAD, --resolve ${VPS_IP})"
    run_optional curl curl -I --resolve "${DOMAIN}:443:${VPS_IP}" "https://${DOMAIN}${BASE_PATH}/health"
    echo

    echo "## chat (POST, --resolve ${VPS_IP})"
    run_optional curl curl -i --resolve "${DOMAIN}:443:${VPS_IP}" -X POST "https://${DOMAIN}${BASE_PATH}/chat" \
      -H "Content-Type: application/json" \
      -d '{"query":"チェックインは何時ですか？"}'
    echo
  fi
} | tee "${OUT_DIR}/proof.log"

echo "Saved: ${OUT_DIR}/proof.log"
