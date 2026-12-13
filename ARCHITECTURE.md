# Erasmus Buddy — Architecture Blueprint

This document is the canonical Phase 0 architecture blueprint for **Erasmus Buddy**, aligning the mobile app, backend API, web admin panel, shared validation/design packages, and privacy/security boundaries. Additional detailed operational references live in [`docs/`](docs/ARCHITECTURE.md) and [`database/schema.sql`](database/schema.sql).

---

## 1. Monorepo Structure

```text
erasmus-buddy/
├── apps/
│   ├── mobile/                 # React Native + Expo SDK 54 + Expo Router + TypeScript
│   │   ├── app/                # File-based Expo Router routes (auth-gated in Phase 2+)
│   │   └── src/
│   │       ├── i18n/           # i18next initialization, en.json, typed t() helper
│   │       └── theme/          # tokens.ts re-exporting locked design tokens
│   ├── api/                    # NestJS 11 modular monolith REST v1 + Socket.IO backend
│   │   └── src/                # Feature modules, guards, server-side Studid & privacy logic
│   └── admin/                  # Next.js 16 lightweight Web Admin Panel (Final Phase)
│       └── app/                # Moderation queue, reports, restrictions/banning
├── packages/
│   ├── shared/                 # @erasmus/shared — Zod base schemas, Auth union, design tokens
│   │   └── src/
│   │       ├── schemas/        # primitives, auth, consent, location, match, api/deep links
│   │       └── theme/          # tokens.ts (locked Light/Dark palette, spacing, radius, type)
│   ├── contracts/              # @erasmus/contracts — Versioned API DTO contracts
│   └── config/                 # @erasmus/config — Runtime environment Zod validation
├── database/
│   └── schema.sql              # Authoritative PostgreSQL schema (5 namespaces)
├── docs/                       # Detailed product, data model, security, and phase specs
├── infrastructure/             # Cloud Run and Cloud SQL operational blueprints
├── tests/                      # Repository integrity and schema tests
├── AGENTS.md                   # Mandatory engineering, design, and security rules
├── ARCHITECTURE.md             # This blueprint
├── eslint.config.mjs           # Strict ESLint flat config (no any, no AsyncStorage, etc.)
├── tsconfig.base.json          # Strict base TypeScript configuration
└── pnpm-workspace.yaml         # Workspace manifest
```

---

## 2. System Topology & Trust Boundaries

```mermaid
flowchart LR
  Mobile["Expo Mobile (apps/mobile)"] -->|HTTPS REST v1 + Socket.IO| Api["NestJS API (apps/api)"]
  Admin["Next.js Web Admin (apps/admin)"] -->|HTTPS REST v1 (Staff Auth)| Api
  Api -->|PostgreSQL| Db["Cloud SQL PostgreSQL"]
  Api -->|Private Objects / EXIF Strip| Storage["Private Object Storage"]
  Api -->|Server-Side Verification| Studid["Studid API"]
  Mobile -->|Institution Sign-In Redirect| Studid
  Api -->|Push Notifications| Push["Expo Notifications"]
  Push --> Mobile
```

### Trust Boundary Rules
1. **API Owns Authorization & State:** `apps/api` is the sole owner of database access, matching computation, authorization checks, Studid verification polling, and object storage access. Clients never hold database credentials, admin keys, or secret provider keys.
2. **Runtime Contract Validation:** Every API request, API response, form input, and deep link parameter is parsed with Zod schemas from `@erasmus/shared` and `@erasmus/contracts`. Raw `response.json() as Type` casts are forbidden and blocked by ESLint.
3. **Zero Trust & Cache Purge:** Every protected endpoint enforces fresh `401` (unauthenticated/expired) and `403` (forbidden/restricted) checks. Blocking or unmatching a user triggers server-side access revocation and immediate client-side purge of that user's profile and chat messages from TanStack Query and Zustand caches.

---

## 3. Auth State Machine (Discriminated Union)

Authentication and onboarding state is modeled exclusively as a strict discriminated union (`AuthState` in `packages/shared/src/schemas/auth.ts`):

```ts
type AuthState =
  | { status: 'unauthenticated' }
  | { status: 'pending_edu_verification' }
  | { status: 'onboarding'; user: PartialUser }
  | { status: 'authenticated'; user: VerifiedUser };
```

- **Token Storage:** Access/refresh tokens and session credentials live exclusively in `expo-secure-store` (or short-lived in-memory access tokens backed by rotating SecureStore refresh tokens). `AsyncStorage` is banned for auth tokens and PII.
- **Studid Verification:** Both `incoming` and `local_buddy` roles verify student status via the backend-mediated **Studid** API flow, displaying Studid provider attribution in the UI. Home university details are auto-filled from Studid where available.

---

## 4. Privacy, Safety & KVKK / GDPR Architecture

1. **Location Fuzzing:**
   - Raw `(lat, lng)` of other users is **never** serialized in API responses or stored in client state.
   - `ApproximateLocationSchema` uses `z.strictObject` containing only `{ city, districtOrCampus, roundedDistanceKm }`, rejecting any stray coordinate fields at runtime.
   - Voluntary location sharing inside an active chat requires explicit per-action consent and carries an automatic expiration timestamp.
2. **EXIF / GPS Stripping:**
   - Uploaded profile photos are re-encoded client-side to strip EXIF/GPS metadata and re-stripped server-side prior to private storage persistence.
3. **Consent Separation & Logging:**
   - Separate checkboxes distinguish reading the **Information Notice** from unchecked explicit opt-ins (`location_matching`, `marketing`, `cross_border_transfer`).
   - Declining `marketing` never blocks registration.
   - All consent grants and withdrawals are recorded in append-only `consent_logs (user_id, consent_type, policy_version, is_granted, timestamp)`.
4. **Verification Document Destruction:**
   - Uploaded verification documents/IDs (and temporary Learning Agreement PDFs after extraction/confirmation) are immediately and permanently destroyed from storage once processed.
   - Only `is_student_verified`, `university_id`, and `verified_at` remain persisted.
5. **Hard Delete / Anonymization:**
   - Account deletion revokes active sessions, deletes storage photos and push tokens, purges/anonymizes PII fields server-side, and clears device `SecureStore` and query caches.
6. **Log Hygiene & Screen Privacy:**
   - Production builds prohibit PII/tokens in logs (`no-console: error` in ESLint).
   - Sensitive screens (verification, chat) implement background screen-blur privacy when the app enters the background.

---

## 5. Design System & Localization Architecture

- **Design Tokens:** Canonical Light/Dark palette, spacing (`4px` grid), strict radius (`<= 4px`), `1px` border hierarchy (zero shadows), and typography (`Geist` / `Instrument Serif`, `Inter`, `JetBrains Mono` with `tabular-nums`) are defined once in `packages/shared/src/theme/tokens.ts` and re-exported at `apps/mobile/src/theme/tokens.ts`.
- **Localization:** English-only MVP (`apps/mobile/src/i18n/en.json`), powered by `i18next` + `react-i18next` with a compile-time `TranslationKey` type and `t()` / `useAppTranslation()` helpers so additional locales can be added without refactoring components.

---

## 6. 12-Phase Roadmap Alignment

| Phase | Core Scope |
| --- | --- |
| **00 (Current)** | Monorepo structure, locked design tokens, strict TypeScript/ESLint configs, Zod base schemas, `i18next` skeleton, `ARCHITECTURE.md`, and `AGENTS.md`. |
| **01** | Database foundation (Cloud SQL PostgreSQL, schema parity, Prisma introspection). |
| **02** | Design system primitives, typography integration, system Light/Dark theme, navigation shell, and auth-state route guards. |
| **03** | Skippable Instagram-story-style Onboarding & Pre-Guide + student role selection. |
| **04** | Student email OTP auth, SecureStore sessions, and backend-mediated Studid verification. |
| **05** | Optional Learning Agreement PDF upload/extraction, host university selection, defer flow, and document purge. |
| **06** | Profile setup (phones, cities/universities, degree, age, goals, EXIF-stripped photo, privacy display mode) and KVKK/GDPR consent logging. |
| **07** | Matching engine (instant + 7-day continuous background matching, privacy-filtered match cards, approximate location). |
| **08** | Mutual match acceptance workflow and push notifications. |
| **09** | Realtime chat (Socket.IO), voluntary expiring location sharing, and screen-blur privacy. |
| **10** | Safety controls (Report, Unmatch/Block with immediate cache purge, SOS guidance), local buddy history, and ratings. |
| **11** | Events discovery/participation and restricted native maps. |
| **12** | Lightweight Web Admin Panel (`apps/admin`: report queue, user moderation, banning), hard-delete verification, and deployment hardening. |
