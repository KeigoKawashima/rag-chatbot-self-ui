# rag.dreseo.com VPS Deployment Runbook

このディレクトリは、`rag.dreseo.com` を公開レベルで運用するための最小構成です。

## Canonical target

- 通常のデプロイ対象は `rag.dreseo.com` を正とする
- 運用メモ時も、原則として生 IP は本文に書かない
- 生 IP は DNS 未反映時の疎通確認など、例外的な切り分け時だけ使う
- 2026-03-19 時点の到達先は `210.131.209.28`
- `153.127.46.43` は本番取り違え事例として扱い、今後のデプロイ先として使わない

## Goal

- HTTPS: Nginx + Let's Encrypt
- API: `rag/server/app.js` を systemd 常駐
- Secret: `/etc/rag/rag.env` に集約（`chmod 600`）
- iframe: CSP `frame-ancestors` で `dreseo.com` / `*.dreseo.com` を許可
- Routing:
  - `/yado-chat/noel/gensen/api/*` -> Node API (`127.0.0.1:8787`)
  - `/yado-chat/noel/gensen/health` / `/yado-chat/noel/gensen/healthz` / `/yado-chat/noel/gensen/chat`
  - `/yado-chat/noel/gensen/` -> 静的 UI (`/var/www/rag-ui`)
  - `/yado-chat/noel/time/api/*` -> Node API (`127.0.0.1:8787`)
  - `/yado-chat/noel/time/health` / `/yado-chat/noel/time/healthz` / `/yado-chat/noel/time/chat`
  - `/yado-chat/noel/time/` -> 静的 UI (`/var/www/rag-ui/yado-chat/noel/time`)
  - `/health` と `/chat` は互換のため残置
- Firewall: UFW 22/80/443 のみ

## File map

- `systemd/rag-api.service`: `/etc/systemd/system/rag-api.service` に配置
- `nginx/rag.dreseo.com.http-only.conf`: 初回bootstrap時に使用（80のみ）
- `nginx/rag.dreseo.com.conf`: `/etc/nginx/sites-available/rag.dreseo.com.conf` に配置
- `nginx/rag-proxy-common.conf`: `/etc/nginx/snippets/rag-proxy-common.conf` に配置
- `env/rag.env.example`: `/etc/rag/rag.env` のひな形
- `scripts/setup_rag_vps.sh`: 初期セットアップ
- `scripts/collect_proof.sh`: 提出証跡採取

## Deploy steps

1. アプリを `/opt/rag-app` に配置（このリポジトリ）
2. `sudo /opt/rag-app/rag/deploy/vps/scripts/setup_rag_vps.sh`
  - HTTP-only nginxを適用
  - `http://rag.dreseo.com/yado-chat/noel/gensen/` 到達性チェック
   - certbot実行
   - HTTPS + reverse proxy設定へ差し替え
3. `/etc/rag/rag.env` の `OPENAI_API_KEY` を設定
4. `sudo systemctl restart rag-api.service`
5. `sudo /opt/rag-app/rag/deploy/vps/scripts/collect_proof.sh rag.dreseo.com /yado-chat/noel/gensen`
6. DNS反映前に疎通証跡を取りたい場合: `sudo /opt/rag-app/rag/deploy/vps/scripts/collect_proof.sh rag.dreseo.com 210.131.209.28 /yado-chat/noel/gensen`

## Node version pin (Must)

Node は `20.x LTS` を固定する。`setup_rag_vps.sh` は Node 未導入時に停止するため、以下のいずれかで事前固定してから実行する。

```bash
# 例: NodeSource 20.x
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v
```

アップグレード時は staging で同一手順を先に実行し、`collect_proof.sh` の `node -v` が期待値であることを確認してから本番反映する。

## systemd apply / rollback

```bash
# 配備
sudo cp /opt/rag-app/rag/deploy/vps/systemd/rag-api.service /etc/systemd/system/rag-api.service
sudo systemctl daemon-reload
sudo systemctl enable rag-api.service
sudo systemctl restart rag-api.service
sudo systemctl status rag-api.service --no-pager

# ロールバック（直前のunitへ戻す場合）
sudo cp /path/to/previous/rag-api.service /etc/systemd/system/rag-api.service
sudo systemctl daemon-reload
sudo systemctl restart rag-api.service
```

## Runtime writable paths

`rag-api.service` は `ProtectSystem=full` なので、実行時に書き込むパスを deploy 資材側で固定しておく必要がある。

- `/opt/rag-app/scripts/_logs`
- `/opt/rag-app/scripts/_codex`
- `/opt/rag-app/rag/data/processed`
- `/opt/rag-app/rag/index`
- `/opt/rag-app/rag/docs`
- `/opt/rag-app/.git`
- `/opt/rag-app/.gitignore`
- `/opt/rag-app/.backoffice-worktrees`
- `/var/tmp`

初期セットアップ後、少なくとも以下が `www-data:www-data` で writable であることを確認する。

```bash
sudo chown -R www-data:www-data \
  /opt/rag-app/.git \
  /opt/rag-app/.backoffice-worktrees \
  /opt/rag-app/scripts/_logs \
  /opt/rag-app/scripts/_codex \
  /opt/rag-app/rag/data/processed \
  /opt/rag-app/rag/index \
  /opt/rag-app/rag/docs \
  /var/www/rag-ui

sudo chown www-data:www-data /opt/rag-app/.gitignore
sudo chmod -R ug+rwX /opt/rag-app/.git /opt/rag-app/.backoffice-worktrees
sudo chmod 664 /opt/rag-app/.gitignore

sudo find /opt/rag-app/rag/data/processed -type d -exec chmod 775 {} \;
sudo find /opt/rag-app/rag/data/processed -type f -exec chmod 664 {} \;
sudo find /opt/rag-app/rag/index -type d -exec chmod 775 {} \;
sudo find /opt/rag-app/rag/index -type f -exec chmod 664 {} \;
```

`KB確定でapplyへ送る` / `ブランチへ積む` 経路では `rag/data/processed/*.chunkspec.md`, `rag/index/*.index.json`, `.git`, `.gitignore`, `.backoffice-worktrees` を `www-data` が更新するため、ここが root 所有のままだと `EACCES` で失敗する。

## nginx apply / rollback

```bash
# 配備
sudo cp /opt/rag-app/rag/deploy/vps/nginx/rag-proxy-common.conf /etc/nginx/snippets/rag-proxy-common.conf
sudo cp /opt/rag-app/rag/deploy/vps/nginx/rag.dreseo.com.conf /etc/nginx/sites-available/rag.dreseo.com.conf
sudo ln -sfn /etc/nginx/sites-available/rag.dreseo.com.conf /etc/nginx/sites-enabled/rag.dreseo.com.conf
sudo nginx -t
sudo systemctl reload nginx

# ロールバック（直前のconfへ戻す場合）
sudo cp /path/to/previous/rag.dreseo.com.conf /etc/nginx/sites-available/rag.dreseo.com.conf
sudo nginx -t
sudo systemctl reload nginx
```

## UI placement

暫定で nginx default page を使う場合は `location /` を既定のままでも可。
本番運用では `/var/www/rag-ui` にビルド済み UI を配置する。

例:

```bash
sudo mkdir -p /var/www/rag-ui
sudo rsync -av --delete /opt/rag-app/hotel-chatbot/frontend/ /var/www/rag-ui/
sudo chown -R www-data:www-data /var/www/rag-ui
sudo find /var/www/rag-ui -type d -exec chmod 755 {} \;
sudo find /var/www/rag-ui -type f -exec chmod 644 {} \;
sudo systemctl reload nginx
```

## Verification commands

```bash
curl -I https://rag.dreseo.com/health
curl -i https://rag.dreseo.com/health
curl -I https://rag.dreseo.com/yado-chat/noel/gensen/health
curl -i https://rag.dreseo.com/yado-chat/noel/gensen/healthz
curl -I https://rag.dreseo.com/yado-chat/noel/gensen/chat
curl -i -X POST https://rag.dreseo.com/yado-chat/noel/gensen/chat \
  -H "Content-Type: application/json" \
  -d '{"query":"チェックインは何時ですか？"}'

# DNS未反映でも確認可能（VPS IPを直接指定）
curl -I --resolve rag.dreseo.com:443:210.131.209.28 https://rag.dreseo.com/yado-chat/noel/gensen/health
```

## Embed code (Studio / HTML)

```html
<iframe
  src="https://rag.dreseo.com/yado-chat/noel/gensen/"
  data-rag-embed
  data-rag-offset="0"
  title="やどチャット"
  loading="lazy"
  allow="clipboard-write"
  style="display:block;width:100%;border:0;"
></iframe>
<script src="https://rag.dreseo.com/yado-chat/noel/gensen/embed.js" defer></script>
```

## Proof collection (one command)

```bash
sudo bash /opt/rag-app/rag/deploy/vps/scripts/collect_proof.sh rag.dreseo.com
```

このコマンドは少なくとも以下を採取する:

- `git rev-parse HEAD`（/opt/rag-app）
- `node -v`
- `systemctl status rag-api.service`
- `nginx -t`
- `curl http://127.0.0.1:8787/health`
