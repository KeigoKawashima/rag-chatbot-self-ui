#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../../../.." && pwd)"
BUNDLE_DIR="$ROOT_DIR/VPNデプロイ一式/app"

echo "[sync_deploy_bundle] root: $ROOT_DIR"
echo "[sync_deploy_bundle] bundle: $BUNDLE_DIR"

mkdir -p "$BUNDLE_DIR"

rsync -a --delete \
  --exclude '.git' \
  --exclude '.env' \
  --exclude 'node_modules' \
  --exclude 'scripts/_logs' \
  --exclude 'scripts/_runtime' \
  --exclude 'scripts/_tmp' \
  --exclude 'rag/_logs' \
  "$ROOT_DIR/rag/" "$BUNDLE_DIR/rag/"

rsync -a --delete \
  --exclude '.git' \
  --exclude '_logs' \
  --exclude '_runtime' \
  --exclude '_tmp' \
  --exclude '_codex' \
  "$ROOT_DIR/scripts/" "$BUNDLE_DIR/scripts/"

rsync -a --delete \
  --exclude '.git' \
  "$ROOT_DIR/hotel-chatbot/frontend/" "$BUNDLE_DIR/hotel-chatbot/frontend/"

rsync -a \
  "$ROOT_DIR/package.json" \
  "$ROOT_DIR/package-lock.json" \
  "$BUNDLE_DIR/"

rm -f "$BUNDLE_DIR/rag/.env"

echo "[sync_deploy_bundle] done"
