# RAG 公開構成（単一サーバ最小構成）

## 0. 目的

最小コスト・最小複雑性で  
dreseo.com 配下に RAG を公開可能にする。

前提:
- サーバ1台（VPS等）
- Node + Nginx
- UIとAPIは同一マシン上

---

# 1. 全体構成図

                    ┌────────────────────────┐
                    │        Browser          │
                    │ (dreseo.com訪問者)     │
                    └──────────┬─────────────┘
                               │ HTTPS
                               ▼
                  ┌────────────────────────────┐
                  │         Nginx              │
                  │  TLS終端 / Reverse Proxy   │
                  └──────────┬─────────────┬───┘
                             │             │
                             ▼             ▼
               ┌────────────────┐   ┌────────────────┐
               │  /var/www/     │   │  Node RAG API  │
               │  rag-ui (静的) │   │ 127.0.0.1:8787 │
               └────────────────┘   └────────────────┘

---

# 2. ドメイン設計

- rag-ui.dreseo.com → 静的UI
- rag-api.dreseo.com → RAG API

※ 同一IPで問題なし

---

# 3. ディレクトリ構成（サーバ内）

/srv/dreseo-rag/        ← Git配置
/srv/dreseo-rag/rag/
/var/www/rag-ui/        ← 静的UI

---

# 4. API構成

## Node設定

- HOST=127.0.0.1
- PORT=8787
- OPENAI_API_KEY=.env

## pm2管理

pm2 start rag/server/app.js --name dreseo-rag-api
pm2 save
pm2 startup

---

# 5. Nginx構成（API）

server {
    listen 80;
    server_name rag-api.dreseo.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name rag-api.dreseo.com;

    ssl_certificate     /etc/letsencrypt/live/rag-api.dreseo.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/rag-api.dreseo.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

---

# 6. Nginx構成（UI）

server {
    listen 80;
    server_name rag-ui.dreseo.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name rag-ui.dreseo.com;

    ssl_certificate     /etc/letsencrypt/live/rag-ui.dreseo.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/rag-ui.dreseo.com/privkey.pem;

    root /var/www/rag-ui;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }
}

---

# 7. dreseo.com への組み込み

WordPress等に iframe 挿入:

<iframe
  src="https://rag-ui.dreseo.com/embed.html"
  style="width:100%; height:720px; border:0;"
  loading="lazy">
</iframe>

---

# 8. セキュリティ最低ライン

- Nodeは外部公開しない（127.0.0.1固定）
- CORSは後段でOrigin制限
- レート制限はNginxで可能
- APIキーは.envのみ

---

# 9. 成功判定

- 外部ネットワークから質問 → 回答が返る
- ブラウザNetworkにAPIキーが無い
- iframe経由でも動作

---

# 10. 将来拡張

- Cloudflare前段
- WAF
- レート制限強化
- 管理画面
- ログ保存

---

この構成は

最小コスト  
最小構成  
最大制御性  

を前提とする単一サーバモデルである。
