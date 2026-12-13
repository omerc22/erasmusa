# erasmusa

**erasmusa** connects incoming Erasmus exchange students with verified local student buddies. Both roles verify active university enrollment via Studid before matching, chatting, or meeting on campus.

## Monorepo Architecture

| Workspace | Stack | Purpose |
| --- | --- | --- |
| `apps/api` | NestJS · TypeScript · PostgreSQL (`pg`) | REST + WebSocket API, Studid proxy, matching, safety, ratings, and admin moderation endpoints |
| `apps/mobile` | React Native · Expo Router · Zustand | iOS, Android, and Web student app (Light-first Airbnb/Midas design system, i18next English strings) |
| `apps/admin` | Next.js · React · TypeScript | Staff-only Web Admin Console for reports, bans, audited SOS response, audit logs, and anonymized analytics |
| `packages/shared` | TypeScript · Zod | Shared runtime validation schemas, university catalog, and locked design tokens |
| `packages/config` | TypeScript · Zod | Strict backend environment parser enforcing AWS RDS SSL and key constraints |
| `database/schema.sql` | PostgreSQL 16 | Authoritative master schema across `core`, `moderation`, and `analytics` namespaces |

## Prerequisites

- **Node.js** `22.x` (`>=22.14 <23`)
- **pnpm** `10.24.0`
- **AWS RDS PostgreSQL 16** instance reachable over TLS (`sslmode=require`)

## 1. Environment Setup

Copy the environment templates and fill in your AWS RDS credentials, random secrets, and SMTP settings:

```sh
cp apps/api/.env.example .env
cp apps/admin/.env.example apps/admin/.env.local
```

Generate a 32-byte base64 key for `PHONE_ENCRYPTION_KEY_BASE64`:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Never place database URLs, JWT secrets, SMTP credentials, or admin keys in `apps/mobile/.env` or `EXPO_PUBLIC_*` variables.

## 2. Applying the AWS RDS Schema

[`database/schema.sql`](database/schema.sql) is the single source of truth (`core`, `moderation`, `analytics` schemas). Review and apply it explicitly to your authorized AWS RDS database:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/001_studid_verification.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/002_safety_match_blocked_status.sql
```

You can also verify RDS connectivity with:

```sh
pnpm db:check
```

## 3. Running Locally

Install dependencies from the repository root:

```sh
pnpm install
```

Run each app in a separate terminal:

```sh
# Backend API (http://localhost:3000/api/v1)
pnpm dev:api

# Mobile App (Expo Go / native)
pnpm dev:mobile

# Mobile Web (http://localhost:8081)
pnpm dev:web

# Web Admin Console (http://localhost:3001)
pnpm dev:admin
```

## 4. Verification & Production Build

Run the full quality gate across all workspaces:

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```
