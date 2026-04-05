#!/usr/bin/env bash
set -euo pipefail

DOMAIN="rag.dreseo.com"
BASE_PATH="/yado-chat/noel/gensen"
APP_DIR="/opt/rag-app"
UI_DIR="/var/www/rag-ui"
ENV_DIR="/etc/rag"
LOG_DIR="/var/log/rag-deploy"
DEPLOY_DIR_PRIMARY="${APP_DIR}/rag/deploy/vps"
DEPLOY_DIR_FALLBACK="${APP_DIR}/deploy/vps"
if [ -d "${DEPLOY_DIR_PRIMARY}" ]; then
  DEPLOY_DIR="${DEPLOY_DIR_PRIMARY}"
elif [ -d "${DEPLOY_DIR_FALLBACK}" ]; then
  DEPLOY_DIR="${DEPLOY_DIR_FALLBACK}"
else
  echo "Deploy templates not found. expected one of:"
  echo "  - ${DEPLOY_DIR_PRIMARY}"
  echo "  - ${DEPLOY_DIR_FALLBACK}"
  exit 1
fi
NGINX_HTTP_BOOTSTRAP_SRC="${DEPLOY_DIR}/nginx/${DOMAIN}.http-only.conf"
NGINX_HTTPS_SRC="${DEPLOY_DIR}/nginx/${DOMAIN}.conf"

mkdir -p "${LOG_DIR}"
exec > >(tee -a "${LOG_DIR}/setup_$(date +%Y%m%d_%H%M%S).log") 2>&1

echo "[1/9] Install packages"
apt-get update
apt-get install -y nginx certbot python3-certbot-nginx ufw curl

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install Node 20 LTS before continuing."
  exit 1
fi

echo "[2/9] Create runtime directories"
mkdir -p \
  "${ENV_DIR}" \
  "${UI_DIR}" \
  "${APP_DIR}/scripts/_logs" \
  "${APP_DIR}/scripts/_codex" \
  "${APP_DIR}/.backoffice-worktrees" \
  "${APP_DIR}/rag/data/processed" \
  "${APP_DIR}/rag/index" \
  "${APP_DIR}/rag/docs"

if [ ! -d "${APP_DIR}/.git" ]; then
  git init -b main "${APP_DIR}"
  git -C "${APP_DIR}" config user.name "Backoffice Apply"
  git -C "${APP_DIR}" config user.email "backoffice@local"
  touch "${APP_DIR}/.gitignore"
fi

touch "${APP_DIR}/.gitignore"
chown -R www-data:www-data \
  "${APP_DIR}/.git" \
  "${APP_DIR}/.backoffice-worktrees" \
  "${APP_DIR}/scripts/_logs" \
  "${APP_DIR}/scripts/_codex" \
  "${APP_DIR}/rag/data/processed" \
  "${APP_DIR}/rag/index" \
  "${APP_DIR}/rag/docs" \
  "${UI_DIR}"
chown www-data:www-data "${APP_DIR}/.gitignore"
chmod -R ug+rwX "${APP_DIR}/.git" "${APP_DIR}/.backoffice-worktrees"
chmod 664 "${APP_DIR}/.gitignore"
find "${APP_DIR}/rag/data/processed" -type d -exec chmod 775 {} \;
find "${APP_DIR}/rag/data/processed" -type f -exec chmod 664 {} \;
find "${APP_DIR}/rag/index" -type d -exec chmod 775 {} \;
find "${APP_DIR}/rag/index" -type f -exec chmod 664 {} \;

echo "[3/9] Create /etc/rag/rag.env"
if [ ! -f "${ENV_DIR}/rag.env" ]; then
  cp "${DEPLOY_DIR}/env/rag.env.example" "${ENV_DIR}/rag.env"
  chmod 600 "${ENV_DIR}/rag.env"
  echo "Created ${ENV_DIR}/rag.env. Set OPENAI_API_KEY before starting service."
else
  chmod 600 "${ENV_DIR}/rag.env"
fi

echo "[4/9] Install nginx bootstrap config (HTTP only)"
mkdir -p /etc/nginx/snippets
cp "${DEPLOY_DIR}/nginx/rag-proxy-common.conf" /etc/nginx/snippets/rag-proxy-common.conf
cp "${NGINX_HTTP_BOOTSTRAP_SRC}" "/etc/nginx/sites-available/${DOMAIN}.conf"
ln -sfn "/etc/nginx/sites-available/${DOMAIN}.conf" "/etc/nginx/sites-enabled/${DOMAIN}.conf"
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo "[5-pre/9] Verify HTTP reachability before certbot"
curl -I "http://${DOMAIN}${BASE_PATH}/" || true
ss -lntp | grep -E '(:80|:443)\b' || true
if ! curl -fsSI "http://${DOMAIN}${BASE_PATH}/" >/dev/null; then
  echo "HTTP reachability check failed for ${DOMAIN}. Fix DNS/ingress/firewall before certbot."
  exit 1
fi

echo "[5/9] Issue Let's Encrypt certificate"
certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos -m "ops@dreseo.com" --redirect

echo "[5-post/9] Install final nginx config (HTTPS + proxy)"
cp "${NGINX_HTTPS_SRC}" "/etc/nginx/sites-available/${DOMAIN}.conf"
nginx -t
systemctl reload nginx

echo "[6/9] Install systemd service"
cp "${DEPLOY_DIR}/systemd/rag-api.service" /etc/systemd/system/rag-api.service
systemctl daemon-reload
systemctl enable rag-api.service
systemctl restart rag-api.service
systemctl --no-pager --full status rag-api.service

echo "[7/9] Configure UFW"
ufw status verbose || true
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
ufw status verbose

echo "[8/9] API smoke tests"
curl -i "https://${DOMAIN}${BASE_PATH}/healthz"
curl -i -X POST "https://${DOMAIN}${BASE_PATH}/chat" \
  -H "Content-Type: application/json" \
  -d '{"query":"チェックインは何時ですか？"}'


echo "[9/9] Completed"
