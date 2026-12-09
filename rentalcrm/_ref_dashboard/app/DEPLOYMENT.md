# RYW Sales Command — Deployment Guide

Self-hosting instructions for the development team.

## Requirements

- Node.js 20+
- MySQL 8 (any instance — stores only 2 small settings tables)
- Outbound HTTPS access to `https://romeyourway.work/rentalcrm/` (the CRM API)

## Environment variables

| Variable | Purpose | Example |
|---|---|---|
| `DATABASE_URL` | MySQL connection for target/config tables | `mysql://user:pass@host:3306/ryw_dash` |
| `APP_SECRET` | Signs dashboard session tokens (any long random string) | `openssl rand -hex 32` |
| `APP_ID` | App identifier (any string; reserved) | `ryw-sales-command` |
| `HANDOFF_SECRET` | Shared secret for CRM → dashboard auto-login (Option B). If unset, the handoff endpoint stays disabled | `openssl rand -hex 24` |
| `PORT` | HTTP port (default 3000) | `3000` |

Set via environment or a `.env` file in the project root.

## Setup

```bash
npm ci              # install dependencies
npm run db:push     # create the 2 tables (agent_targets, app_config) in your MySQL
npm run build       # builds frontend (dist/public) + backend (dist/boot.js)
npm start           # NODE_ENV=production node dist/boot.js
```

Open `http://<host>:3000` — users sign in with their existing romeyourway.work CRM credentials.

## Docker

A `Dockerfile` is included:

```bash
docker build -t ryw-sales-command .
docker run -p 3000:3000 \
  -e DATABASE_URL="mysql://user:pass@host:3306/ryw_dash" \
  -e APP_SECRET="$(openssl rand -hex 32)" \
  -e APP_ID="ryw-sales-command" \
  -e HANDOFF_SECRET="$(openssl rand -hex 24)" \
  ryw-sales-command
```

## Architecture notes

- **Frontend:** React 19 + Vite + Tailwind (built to `dist/public`)
- **Backend:** Hono + tRPC (`api/`), bundled to `dist/boot.js`; serves the SPA with fallback routing
- **CRM integration:** server-side only, read-only, in `api/crm/client.ts` (endpoint map) and `api/crm/metrics.ts` (metric logic). All CRM calls use the logged-in user's own CRM JWT.
- **No platform dependencies:** no Kimi auth, no external services besides your CRM and your MySQL.
