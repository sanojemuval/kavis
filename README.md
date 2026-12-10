# KAVIS Partners website

React + Vite website and content-management portal for KAVIS Partners. The public site and admin CMS are backed by a **Node.js API** and **MySQL**.

## Stack

- React 18 and Vite
- Node.js API (`server.js`) with cookie sessions and CSRF protection
- MySQL for website content, contact messages, analytics, and admin credentials
- Local `uploads/` directory for public media
- Optional Docker Compose for local MySQL
- **pnpm** for package management

> The `supabase/` folder is legacy and is not used by the current runtime.

## Local development

1. Use Node.js 22 LTS and pnpm 10+.
2. Start MySQL (Docker recommended):

```bash
docker compose up -d
pnpm run db:init
```

3. Create an administrator:

```bash
pnpm run setup-admin
```

4. Install and run:

```bash
pnpm install
pnpm run dev
```

5. Open:
   - Public website: http://localhost:5175
   - Admin portal: http://localhost:5175/admin

Copy `.env.example` to `.env` if you need to override MySQL host/credentials. `setup-admin` also writes/updates `.env`.

## Environment variables

```
MYSQL_HOST=127.0.0.1
MYSQL_PORT=13306
MYSQL_USER=kavis
MYSQL_PASSWORD=kavis
MYSQL_DATABASE=kavis
API_PORT=4174
ADMIN_USERNAME=...
ADMIN_PASSWORD_HASH=...
```

Docker Compose publishes MySQL on host port **13306** (`127.0.0.1:13306`) so it does not conflict with system MySQL/MariaDB on 3306/3307. Set `USE_DOCKER_MYSQL=1` in `.env` to start it during deploy; otherwise point `MYSQL_*` at your existing database.

Never commit `.env`.

## Useful commands

- `pnpm run dev` — API + Vite frontend
- `pnpm run build` — production frontend build
- `pnpm start` — serve built frontend + API
- `pnpm run db:init` — apply MySQL schema (and import `data/cms.json` if present)
- `pnpm run setup-admin` — create/update admin credentials in MySQL and `.env`
- `pnpm run check` — syntax checks for server helpers
- `pnpm test` — security regression tests (legacy Node API behaviors)

## Production notes

Production runs:
- **MySQL** via `docker compose up -d`
- **Node API + static site** via **PM2** (`ecosystem.config.cjs`, app name `kavis`)
- **Apache** reverse-proxying your domain to `127.0.0.1:4174`

On the server (first setup):

```bash
# Install Node 22, pnpm, PM2, Docker
sudo npm i -g pm2
# or: curl -fsSL https://get.pnpm.io/install.sh | sh -

cd /var/www/kavis
cp .env.example .env   # edit MYSQL_* / ADMIN_* for production
# Ensure API_PORT=4174 (or match your Apache ProxyPass port)

pnpm install --frozen-lockfile
pnpm run build
pnpm run db:init
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup   # follow the printed systemd command once
```

Point the existing domain at this app with [`deploy/apache-kavis.conf.example`](deploy/apache-kavis.conf.example) (HTTP→HTTPS + proxy to `:4174`):

```bash
sudo a2enmod proxy proxy_http headers rewrite ssl
sudo cp /var/www/kavis/deploy/apache-kavis.conf.example /etc/apache2/sites-available/kavis.conf
# Disable the previous site that owned the domain (example names below)
sudo a2dissite kavispartners.conf kavispartners-le-ssl.conf
sudo a2ensite kavis.conf
sudo apache2ctl configtest && sudo systemctl reload apache2
# Only if TLS certs are missing:
# sudo certbot --apache -d kavispartners.com -d www.kavispartners.com
```

Configure the `MYSQL_*` and `ADMIN_*` environment variables on the host. Uploaded media are stored under `uploads/` and served at `/uploads/...`. GitHub Actions deploy reloads PM2 after each push to `main`.
