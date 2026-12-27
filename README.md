# erasmusa

erasmusa is a student buddy and city-arrival platform that connects incoming Erasmus exchange students with verified local students in their host city. Both incoming students and local buddies verify active university enrollment through Studid before matching, chatting, or meeting on campus. The monorepo includes a mobile and web client, a backend API, a web admin console, and shared validation packages.

## Features

- Student authentication with JWT access tokens, rotating refresh tokens, and password reset codes via email
- University enrollment verification through the Studid v2 SAML proxy
- Mandatory Learning Agreement PDF upload for incoming students with in-memory parsing and immediate buffer deletion
- World university search backed by a local JSON dataset with ASCII folding
- Weekly buddy matching based on host city, university, and shared interests with rounded distance display
- Real-time one-on-one chat over WebSockets with optional temporary location sharing
- Safety controls including user reporting, unmatch and block with client cache removal, and SOS email alerts
- Post-match peer ratings and match history for local buddies
- Privacy controls for display name visibility, consent logging, and full account deletion
- Web admin console for moderating reports, managing flags and bans, handling SOS alerts, and viewing anonymized analytics

## Tech Stack

- Mobile and Web Client: React Native, Expo, Expo Router, TypeScript, Zustand, i18next
- Backend API: NestJS, TypeScript, Express, WebSockets (`ws`), PostgreSQL (`pg`), Sharp, Nodemailer
- Web Admin Console: Next.js, React, TypeScript
- Shared Packages: Zod, TypeScript
- Database: PostgreSQL 16 (configured for AWS RDS over TLS)

## Prerequisites

- Node.js 22.x (`>=22.14 <23`)
- pnpm 10.24.0
- PostgreSQL 16 database reachable over TLS (`sslmode=require`)

## Installation and Setup

1. Install all workspace dependencies from the repository root:

```sh
pnpm install
```

2. Create local environment files from the provided templates:

```sh
cp apps/api/.env.example apps/api/.env
cp apps/admin/.env.example apps/admin/.env.local
cp apps/mobile/.env.example apps/mobile/.env
```

3. Generate a 32-byte base64 encryption key for `PHONE_ENCRYPTION_KEY_BASE64` and a random secret of at least 32 characters for `JWT_ACCESS_SECRET` in `apps/api/.env`:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

4. Fill in `DATABASE_URL` (with `?sslmode=require`), `SMTP_*` settings, and `STUDID_*` settings in `apps/api/.env`. If connecting to AWS RDS with certificate verification, place the RDS CA bundle at `apps/api/certs/global-bundle.pem` and keep `DATABASE_CA_CERT_PATH=./certs/global-bundle.pem`.

5. Apply `database/schema.sql` to PostgreSQL and verify connectivity:

```sh
pnpm db:apply-schema
pnpm db:check
```

If upgrading an older database that predates Studid migration tables, also run:

```sh
pnpm db:migrate:studid
```

## Running the Project

### Development

Run each application in its own terminal from the repository root.

Start the backend API (`http://localhost:3000/api/v1`):

```sh
pnpm dev:api
```

Start the mobile app for Expo Go or a simulator:

```sh
pnpm dev:mobile
```

Start the mobile app in a web browser (`http://localhost:8081`):

```sh
pnpm dev:web
```

Start the web admin console (`http://localhost:3001`):

```sh
pnpm dev:admin
```

### Production

Build all workspaces before starting production processes:

```sh
pnpm build
```

Start the compiled API and web admin console:

```sh
pnpm start:api
pnpm start:admin
```

Verify API and database health:

```sh
curl -fsS http://127.0.0.1:3000/health
```

## Project Structure

```text
erasmus-buddy/
├── apps/
│   ├── api/            NestJS REST and WebSocket API, university dataset, city photo cache
│   ├── mobile/         Expo React Native app for iOS, Android, and Web
│   └── admin/          Next.js web console for moderation, SOS alerts, and analytics
├── packages/
│   ├── shared/         Zod schemas, university seed catalog, design tokens
│   ├── config/         Backend environment validation schema
│   └── contracts/      Shared API health and contract schemas
├── database/
│   ├── schema.sql      Master PostgreSQL 16 schema (core, moderation, analytics)
│   └── migrations/     Incremental SQL migrations
├── scripts/            Database helpers, tunnel script, and test Learning Agreement generator
└── tests/              Node test suite covering API, mobile stores, and schemas
```

## Usage

1. Register an account in the mobile or web app, choose a role (`incoming` or `local_buddy`), and accept the Privacy Policy and Terms of Service. Optional consents remain unchecked by default.
2. Complete student verification through Studid using your university portal login.
3. If joining as an incoming student, upload your Learning Agreement PDF to confirm your host university and city.
4. Complete your profile with your name display preference, emergency phone number, interests, and optional photo.
5. Start a 7-day buddy search from the Match tab. Once both students accept a match, one-on-one chat opens.
6. Local buddies can view past helped students and ratings from the Profile tab.
7. Staff accounts (`is_admin = TRUE` in `core.users`) can sign in at `http://localhost:3001` to review reports, manage bans, inspect SOS alerts, and view aggregate metrics.

## Verification

Run type checking, linting, builds, and the test suite from the repository root:

```sh
pnpm typecheck
pnpm lint
pnpm build
pnpm test
```

## Additional Notes

- Never place `DATABASE_URL`, `JWT_ACCESS_SECRET`, `PHONE_ENCRYPTION_KEY_BASE64`, `SMTP_PASS`, or `PEXELS_API_KEY` inside `apps/mobile/.env` or any `EXPO_PUBLIC_*` variable.
- City landscape photos are cached once per city on disk under `apps/api/storage/city-photos/`. If `PEXELS_API_KEY` is omitted, the API falls back to Wikimedia summary images and the mobile app uses a local placeholder when offline.
- For QA testing with arbitrary host cities and universities, you can generate a test Learning Agreement PDF with `pnpm generate:master-test-la` and enable `MASTER_TEST_LA_ENABLED=true` in `apps/api/.env`. Keep `MASTER_TEST_LA_ENABLED=false` in production.
