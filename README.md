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
MYSQL_PORT=3307
MYSQL_USER=kavis
MYSQL_PASSWORD=kavis
MYSQL_DATABASE=kavis
API_PORT=4174
ADMIN_USERNAME=...
ADMIN_PASSWORD_HASH=...
```

Docker Compose publishes MySQL on host port **3307** so it does not conflict with a local MariaDB/MySQL already bound to 3306.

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

Production needs a Node process that runs `server.js` (or `pnpm start` after `pnpm run build`) plus a reachable MySQL instance. Configure the `MYSQL_*` and `ADMIN_*` environment variables on the host. Uploaded media are stored under `uploads/` and served at `/uploads/...`.
