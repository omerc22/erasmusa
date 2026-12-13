# erasmusa Deployment & Environment Guide

This guide lists every configuration file, environment variable, and build/run command required to deploy **erasmusa** across development, staging, and production environments.

---

## 1. Centralized Environment Map

Use the table below whenever switching between local development, staging, and production hosts.

| Surface | File Path | Key Variables | Notes |
| --- | --- | --- | --- |
| **Backend API (`dev` / `prod`)** | `apps/api/.env` (template: `apps/api/.env.example`) | `NODE_ENV`, `PORT`, `DATABASE_URL`, `DATABASE_CA_CERT_PATH`, `CORS_ORIGINS`, `JWT_ACCESS_SECRET` (alias `JWT_SECRET`), `PHONE_ENCRYPTION_KEY_BASE64` (alias `PHONE_ENCRYPTION_KEY`), `ADMIN_COOKIE_SECURE`, `SMTP_*`, `STUDID_*`, `SAFETY_ALERT_EMAIL`, `PEXELS_API_KEY`, `MASTER_TEST_LA_ENABLED`, `MASTER_TEST_LA_SHA256` | Backend-only secrets. Never copy into mobile or admin env files. |
| **Web Admin Panel (`dev`)** | `apps/admin/.env.development` | `NEXT_PUBLIC_API_BASE_URL`, `VITE_API_BASE_URL` | Points to `http://localhost:3000` by default. |
| **Web Admin Panel (`prod`)** | `apps/admin/.env.production` (template: `apps/admin/.env.production.example`) | `NEXT_PUBLIC_API_BASE_URL`, `VITE_API_BASE_URL` | Set to your public HTTPS API origin (e.g., `https://api.erasmusa.app`). |
| **Mobile & Expo Web Client** | `apps/mobile/app.config.ts` and `apps/mobile/.env` (template: `apps/mobile/.env.example`) | `EXPO_PUBLIC_APP_ENV` (`dev` \| `staging` \| `prod`), `EXPO_PUBLIC_API_URL` | Switching `EXPO_PUBLIC_APP_ENV` automatically selects the default API URL in `apps/mobile/app.config.ts`, or override explicitly via `EXPO_PUBLIC_API_URL`. |
| **CORS Allowlist** | `apps/api/.env` + evaluator in `apps/api/src/security/http-hardening.ts` | `CORS_ORIGINS` | Comma-separated list of exact web origins (Mobile Web + Web Admin). In `NODE_ENV=production`, wildcard `*` and local dev origins are automatically rejected. |
| **AWS RDS PostgreSQL 16** | `apps/api/.env`, `database/schema.sql`, `scripts/db-apply-schema.cjs` | `DATABASE_URL`, `DATABASE_CA_CERT_PATH` (or `DATABASE_CA_CERT_PEM`), `DATABASE_POOL_MAX` | Always enforce `sslmode=require` (or `verify-full`) with AWS RDS `global-bundle.pem`. |

---

## 2. Switching Environments Checklist

### Switching API from Development to Production (`apps/api/.env`)
1. Set `NODE_ENV=production` and `ADMIN_COOKIE_SECURE=true`.
2. Point `DATABASE_URL` to your production AWS RDS PostgreSQL 16 endpoint with `?sslmode=require` and provide `DATABASE_CA_CERT_PATH=./certs/global-bundle.pem` (or `DATABASE_CA_CERT_PEM`).
3. Replace `JWT_ACCESS_SECRET` (minimum 32 random chars) and `PHONE_ENCRYPTION_KEY_BASE64` (32-byte base64 key) with production secrets from your secret manager.
4. Set `CORS_ORIGINS` to your exact HTTPS web origins (no trailing slashes), for example:
   ```env
   CORS_ORIGINS=https://app.erasmusa.app,https://admin.erasmusa.app
   ```
5. Set `STUDID_CALLBACK_URL=https://api.erasmusa.app/api/v1/verification/studid/callback` and `STUDID_WEB_RETURN_URL=https://app.erasmusa.app/pending`.
6. Configure production `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `SAFETY_ALERT_EMAIL`.
7. Set `PEXELS_API_KEY` (optional; if omitted, mobile falls back to its bundled local placeholder image).
8. Ensure `MASTER_TEST_LA_ENABLED=false` in production.

### Switching Web Admin URL (`apps/admin/.env.production`)
1. Copy `apps/admin/.env.production.example` to `apps/admin/.env.production`.
2. Set `NEXT_PUBLIC_API_BASE_URL` (and `VITE_API_BASE_URL` if used by your CI/CD tooling) to your public API origin:
   ```env
   NEXT_PUBLIC_API_BASE_URL=https://api.erasmusa.app
   VITE_API_BASE_URL=https://api.erasmusa.app
   ```
3. Ensure the Web Admin origin (e.g., `https://admin.erasmusa.app`) is included in `apps/api/.env` `CORS_ORIGINS`, and that both API and Admin run over HTTPS so `SameSite=Strict; Secure; HttpOnly` admin cookies are sent cleanly.

### Switching Mobile API URL (`apps/mobile/app.config.ts`)
1. In `apps/mobile/app.config.ts`, update `DEFAULT_API_URLS` for `staging` and `prod` if your domains differ.
2. Build or run with:
   - Development: `EXPO_PUBLIC_APP_ENV=dev` (or explicit `EXPO_PUBLIC_API_URL=http://<LAN_OR_IPV6>:3000`)
   - Staging: `EXPO_PUBLIC_APP_ENV=staging EXPO_PUBLIC_API_URL=https://staging-api.erasmusa.app`
   - Production: `EXPO_PUBLIC_APP_ENV=prod EXPO_PUBLIC_API_URL=https://api.erasmusa.app`

---

## 3. City Photo Persistent Disk Cache

- Backend caches fetched landscape images permanently under `apps/api/storage/city-photos/{slug}.jpg` with sidecar metadata `{slug}.meta.json`.
- Mount a persistent volume at `apps/api/storage/city-photos` in container/VM deployments so cached images survive redeploys and Pexels is never called more than once per city.
- Static files are served at `GET /static/city-photos/{slug}.jpg` with `Cache-Control: public, max-age=31536000, immutable`.
- Mobile (`iOS` and `Android`) caches downloaded images locally in `FileSystem.documentDirectory + 'city-photos/'` via `apps/mobile/src/lib/cityPhotoCache.ts`.

---

## 4. Master Test Learning Agreement PDF (QA / Admin Testing Only)

Incoming students must upload a valid Learning Agreement PDF to advance past onboarding. For controlled QA or staff testing across arbitrary host cities and universities:

1. Generate the deterministic test PDF and print its SHA-256 digest:
   ```bash
   pnpm generate:master-test-la
   ```
2. Copy the printed `MASTER_TEST_LA_SHA256=...` into `apps/api/.env`.
3. Keep `MASTER_TEST_LA_ENABLED=false` by default in production. Enable temporarily via `MASTER_TEST_LA_ENABLED=true` or toggle live from the Web Admin Panel (**Settings -> Master Test Learning Agreement PDF bypass**).
4. When disabled, the API immediately rejects the Master Test PDF with HTTP `400`.

---

## 5. Step-by-Step Deployment Commands

### Prerequisites
- Node.js `22.x` (`>=22.14 <23`)
- `pnpm@10.24.0`
- Reachable AWS RDS PostgreSQL 16 instance with SSL enabled and AWS RDS `global-bundle.pem`

### Step A: Apply AWS RDS Schema (Run with Explicit Approval)
```bash
pnpm install --frozen-lockfile
pnpm db:check
pnpm db:apply-schema
```
Optional Studid migration (if upgrading an existing pre-Studid database):
```bash
pnpm db:migrate:studid
```

### Step B: Build All Workspaces
```bash
pnpm build
```
Verify compilation, lint, and tests before releasing:
```bash
pnpm typecheck
pnpm lint
pnpm test
```

### Step C: Start Backend API (Production)
```bash
NODE_ENV=production pnpm start:api
```
Or from the API workspace directly:
```bash
NODE_ENV=production pnpm --filter @erasmus/api build
NODE_ENV=production pnpm --filter @erasmus/api start
```

### Step D: Verify API Healthcheck & AWS RDS Connectivity
```bash
curl -fsS http://127.0.0.1:3000/health
```
Expected `200 OK` response when AWS RDS is reachable:
```json
{
  "status": "ok",
  "database": "connected",
  "timestamp": "2026-12-13T12:00:00.000Z"
}
```
If AWS RDS cannot be reached, `GET /health` returns HTTP `503 Service Unavailable`.

### Step E: Build & Start Web Admin Panel (Production)
```bash
pnpm --filter @erasmus/admin build
pnpm start:admin
```
The Web Admin Console binds dual-stack (`::`, IPv6 + IPv4) on port `3001`. Place it behind your reverse proxy (Nginx, Caddy, ALB, or Cloudflare) with TLS termination.

### Step F: Mobile Release (Expo / EAS)
```bash
cd apps/mobile
EXPO_PUBLIC_APP_ENV=prod EXPO_PUBLIC_API_URL=https://api.erasmusa.app npx expo export --platform web
```
For iOS and Android native store builds, run `eas build` with `EXPO_PUBLIC_APP_ENV=prod` and `EXPO_PUBLIC_API_URL=https://api.erasmusa.app` configured in your EAS environment profile.
