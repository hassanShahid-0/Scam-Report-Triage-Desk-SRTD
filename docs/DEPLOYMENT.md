# Deployment guide

Free tiers change often - check each provider's current terms before relying on them. The plan below uses
**Neon** (PostgreSQL), **Render** (NestJS API) and **Vercel** (React static site). Docker Compose is the fallback.

## 1. Database - Neon (or Render PostgreSQL / Supabase)
1. Create a project and database. Copy the connection string, e.g.
   `postgres://user:password@ep-xxx.region.aws.neon.tech/srtd?sslmode=require`.
2. Nothing else to do: migrations create the schema (`pg_trgm` and `pgcrypto` are trusted extensions on PostgreSQL 13+).

## 2. Backend - Render Web Service
| Setting | Value |
|---|---|
| Root directory | `backend` |
| Runtime | Node 22 |
| Build command | `npm ci --include=dev && npm run build` |
| Pre-deploy command (release) | `npm run migration:run:prod && npm run seed:prod` |
| Super Admin (once) | `npm run seed:admin:prod` in the service shell, see below |
| Start command | `npm run start:prod` |
| Health check path | `/api/health` |

Environment variables (Render → Environment):

```
NODE_ENV=production
DATABASE_URL=<Neon connection string>
DB_SSL=true
JWT_SECRET=<at least 32 random characters - generate new ones, never reuse the local secret>
JWT_EXPIRES_IN=60m
BCRYPT_ROUNDS=10
CORS_ORIGIN=https://<your-frontend>.vercel.app
DEFAULT_COUNTRY_CODE=92
UPLOAD_DIR=uploads
MAX_UPLOAD_MB=5
MATCH_USE_TRGM=true
SEED_DEMO_PASSWORD=<password for the demo accounts, only if the site is a demo>
```

With `NODE_ENV=production` the API refuses to start if `JWT_SECRET` has fewer than 32 characters or is still the
placeholder. Without `SEED_DEMO_PASSWORD` no demo accounts are created. The demo Super Admin is not created in production; never set
`SEED_DEMO_ADMIN` on a server, because its password is printed in the README. The API documentation at `/api/docs` is off; set
`SWAGGER_ENABLED=true` if it should be public.

A random secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

`--include=dev` is needed because `NODE_ENV=production` would otherwise skip the Nest CLI and TypeScript, which the
build step uses.

> **Evidence files:** free web services usually have a temporary disk, so uploaded files disappear on redeploy. For the
> demo this is acceptable (the database row, name and size remain). For permanent storage, mount a persistent disk on
> Render or move files to object storage (Cloudinary / an S3-compatible bucket).

The seed command is safe on every deploy: it does not touch existing accounts and records, and it refuses a reset in
production.

### Super Admin
A hosted version has no default admin, and no API creates one. Create the account once, in one of these ways:

- **Service shell:** `npm run seed:admin:prod`. It asks for the name, the email and the password.
- **No shell (free plans):** from `backend/` on your own computer, connected to the hosted database:
  ```powershell
  $env:DATABASE_URL = Read-Host 'Connection string'; $env:DB_SSL = 'true'
  npm run seed:admin
  Remove-Item Env:DATABASE_URL, Env:DB_SSL
  ```
- **Docker or CI:** set `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the first start, then remove `ADMIN_PASSWORD` again.

A forgotten password: the same command with `-- --reset-password`. All earlier sessions of that account are closed.

## 3. Frontend - Vercel (or Netlify / Render static site)
| Setting | Value |
|---|---|
| Root directory | `frontend` |
| Framework preset | Vite |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment variable | `VITE_API_URL=https://<your-backend>.onrender.com/api` |

The included `frontend/vercel.json` sends every path to `/index.html` and adds security headers. For Netlify, the included
`frontend/public/_redirects` does the first part. The login page lists the demo accounts only if `VITE_SHOW_DEMO_ACCOUNTS=true` is set for the build.

## 4. After deploying
1. Open `https://<backend>/api/health` - expect `{"status":"ok","database":"up"}`.
2. Open the frontend and log in as the Super Admin, and with `officer1@srtd.test` if the demo accounts are loaded.
3. Only on a demo site, because it creates reports and accounts: run Newman against it:
   `npx newman@6 run postman/SRTD.postman_collection.json -e postman/ci.postman_environment.json --env-var "baseUrl=https://<backend>/api" --env-var "demoPassword=<SEED_DEMO_PASSWORD>" --env-var "adminPassword="`.
   The empty `adminPassword` skips the tests of the Super Admin.
4. Put the URLs in `LINKS.txt` and the README badge.
5. Free services sleep when idle: open the API a few minutes before the viva to warm it up.

## 5. Fallback: Docker Compose (needs instructor approval)
```bash
docker compose up --build
```
- Web app: <http://localhost:8080> (nginx serves the build and proxies `/api` to the backend container)
- API: <http://localhost:3000/api>, docs at `/api/docs`
- PostgreSQL: `localhost:5433` (user `srtd`)
- All ports are open to this computer only. If one is in use, set `WEB_PORT`, `API_PORT` or `DB_HOST_PORT` in a `.env` file next to
  `docker-compose.yml`, see `.env.example`.
- The backend container runs migrations and the seed automatically.
- The demo Super Admin is `admin@srtd.test`. For your own one instead, put `ADMIN_EMAIL` and `ADMIN_PASSWORD` into the same `.env` file
  before the first start.
- Reset everything: `docker compose down -v`.
