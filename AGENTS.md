# AGENTS.md — erasmusa Hard Constraints & Engineering Rules

All contributors and AI agents working on **erasmusa** MUST follow these rules in every phase without exception.

---

## 1. Product Scope & Localization
- **Platforms:** React Native + Expo (`apps/mobile`), NestJS TypeScript API (`apps/api`), lightweight Next.js Web Admin Panel (`apps/admin`, built in the final phase), and shared Zod/token package (`packages/shared`).
- **MVP Roles:** `incoming` and `local_buddy`. Both roles verify student status via the free **Studid** API and must display Studid provider attribution in the UI.
- **Localization:** App UI is English-only for MVP, but **ALL** user-facing strings MUST be externalized in `apps/mobile/src/i18n/en.json` and accessed through the typed `i18next` helper (`t` / `useAppTranslation`). Never hardcode user-facing copy in components.

---

## 2. Design System — "Airbnb Warmth + Midas Simplicity" (STRICT)
- **Aesthetic & Framing:** Combine **Midas's ultra-clean simplicity** with **Airbnb's warm, human hospitality**. **erasmusa** is a trusted student buddy and city-arrival platform, **NOT a dating app** (zero swipe decks, zero flirtatious copy, zero heart-spam). Frame every screen around campus life, arriving in a new city, and peer hospitality.
- **BANNED:**
  - Purple/blue neon gradients, glassmorphism, glow effects, heavy drop shadows (`shadow-xl`).
  - "Boxes inside boxes" (never wrap buttons, sign-out links, or single-line footers inside extra bordered cards; place CTAs directly on the main canvas).
  - Decorative emojis (`🚀✨⚡`), 3-column generic feature grids, and AI marketing copy ("Elevate", "Unleash", "Seamless", "Next-gen").
  - **Em dashes (`—`) and en dashes (`–`)** anywhere in `en.json`, components, or formatted strings (use middle dots `·`, commas, or separate lines instead).
  - **Technical jargon in user-facing copy:** Never mention `AES-256`, `E.164`, `SAML 2.0`, `JWT`, or protocol internals to end users.
- **Geometry & Radii (`packages/shared/src/theme/tokens.ts` & `apps/mobile/src/theme/tokens.ts`):**
  - `radius.card`: `16px`
  - `radius.input`: `12px`
  - `radius.banner`: `12px`
  - `radius.bubble`: `18px`
  - `radius.hero`: `20px`
  - `radius.pill`: `9999px` (primary/secondary buttons, filter/interest chips, status tags, chat composer)
- **Depth, Surface Hierarchy & Layout:**
  - **Light Mode:** Cards on `bg` (`#F4F7FA`) use `surface` (`#FFFFFF`), `1px solid border`, and subtle Airbnb-style elevation (`shadowColor: '#0F1B2D'`, `shadowOpacity: 0.06`, `shadowRadius: 12`, `shadowOffset: { width: 0, height: 3 }`).
  - **Dark Mode (Midas Style):** Flat, deep, and calm (`#0B111A` canvas, `#141E2E` cards, `#1D2B40` inputs/secondary pills). Zero neon glow, zero heavy shadows, crisp `1px` hairlines (`#263750`).
  - **Midas Hairline Rows:** Use clean full-width rows separated by a single `1px` hairline divider (`border`) for key-value details, settings, and match lists.
  - **Spacing & Viewport:** Generous breathing room (`20px–24px` horizontal padding, `24px–32px` between major sections, `12px–16px` inside cards); constrain web/tablet viewports to `maxWidth: 460`, centered cleanly.
- **Iconography:** Use `lucide-react-native` (`strokeWidth={1.75}`, `size={18–22}`) for functional icons (navigation, city pin, graduation cap, shield, message, search, chevron). Zero decorative emojis.
- **Typography:**
  - Headings: `Geist` (or `Instrument Serif` for editorial headings)
  - Body: `Inter`
  - Technical / Numbers: `JetBrains Mono` with `tabular-nums`
  - Build hierarchy via size, weight, and spacing, not colored boxes.
- **Locked Color Tokens (`packages/shared/src/theme/tokens.ts` & `apps/mobile/src/theme/tokens.ts`):**
  - `bg`: Light `#F4F7FA` | Dark `#0B111A`
  - `surface`: Light `#FFFFFF` | Dark `#141E2E`
  - `surfaceAlt`: Light `#E8EFF7` | Dark `#1D2B40`
  - `border`: Light `#D8E2EE` | Dark `#263750`
  - `textPrimary`: Light `#0F1B2D` | Dark `#EDF2F7`
  - `textMuted`: Light `#4E627C` | Dark `#92A5BE`
  - `primary`: Light `#2667C9` | Dark `#63A0F8`
  - `onPrimary`: Light `#FFFFFF` | Dark `#0B111A`
  - `primaryTint`: Light `#DCE9FB` | Dark `#1B355B`
  - `chatSent`: Light `#2667C9` | Dark `#2355A3`
  - `coral`: Light `#E06D53` | Dark `#F28B72` (`coralTint`: `#FCECE8` / `#3B1E1A`) · matches / unread / errors
  - `sage`: Light `#1F8A70` | Dark `#45C4A0` (`sageTint`: `#E2F5F0` / `#12332A`) · Verified Student / active
  - `amber`: Light `#C87A19` | Dark `#F0B45A` (`amberTint`: `#FEF4E2` / `#362814`) · arrival / city / location tags
- **UX Realism:**
  - Every screen MUST implement **Loading (skeleton)**, **Empty**, **Error**, and **Hover/Focus/Disabled** states.
  - Use realistic university and student data in fixtures/mocks (never "John Doe").
  - Handle long text truncation and missing avatars gracefully.
  - Maintain WCAG AA contrast and accessible labels (`accessibilityLabel`, `accessibilityRole`).
- **Pre-Code Rule:** Before writing UI code in any phase, ALWAYS output a **5-bullet design summary** covering:
  1. Palette usage
  2. Typography
  3. Layout structure
  4. States covered
  5. Anti-slop checks

---

## 3. Security, TypeScript & Privacy Constraints (NON-NEGOTIABLE)
- **Client Storage:** NEVER store JWTs, refresh tokens, or PII in `AsyncStorage`. Use `expo-secure-store` exclusively.
- **Zero Secrets in Bundle:** Never place secret API keys, webhook secrets, or admin credentials in client code or `.env` variables exposed to the mobile/web bundle.
- **Strict TypeScript:** `strict: true` across all packages. ZERO `any`, `@ts-ignore`, `@ts-expect-error`, or unnecessary non-null assertions (`!`).
- **Runtime Validation:** Validate ALL API responses, form inputs, and deep link params with `zod` (`@erasmus/shared`). Raw `response.json() as Type` is strictly forbidden.
- **Auth State Machine:** Always model auth state using the discriminated union in `@erasmus/shared`:
  `{ status: 'unauthenticated' } | { status: 'pending_edu_verification' } | { status: 'onboarding'; user: PartialUser } | { status: 'authenticated'; user: VerifiedUser }`
- **Location Fuzzing:** Never expose raw `(lat, lng)` of other users in API responses or client state. Distance calculation happens server-side; clients receive rounded distance (`roundedDistanceKm`) or district/campus name only.
- **EXIF Stripping:** Strip all EXIF/GPS metadata from uploaded photos (client-side re-encode + server-side strip).
- **Zero Trust & Cache Purge:** Handle `401`/`403` on every protected action. Blocking a user must immediately purge their profile and messages from client cache (TanStack Query / Zustand) and confirm server-side.
- **Log Hygiene & Screen Privacy:** Zero PII/tokens in `console.log` in production (`no-console` enforced via ESLint). Support background screen-blur privacy on sensitive screens (verification, chat).
- **KVKK / GDPR Compliance:**
  1. Separate checkboxes: Information Notice (read) vs. unchecked opt-in Explicit Consents (`location_matching`, `marketing`, `cross_border_transfer`). Declining `marketing` MUST NOT block signup. Log all consents in `core.consent_logs (user_id, consent_type, policy_version, is_granted, timestamp)`.
  2. Immediately and permanently destroy uploaded verification docs/IDs from storage once verified; persist ONLY `is_student_verified`, `university_id`, and `verified_at`.
  3. Account deletion must be a real **Hard Delete / Anonymization** (purge storage photos, push tokens, PII fields, and device `SecureStore`).

---

## 4. Database & Infrastructure Rules (AWS RDS PostgreSQL — STRICT)
- **Database Host:** PostgreSQL 16 runs on **AWS RDS** (NOT local). Configure backend database clients for SSL (`sslmode=require`) and connection pooling via the backend-only `DATABASE_URL` environment variable. NEVER create or use local Docker/PostgreSQL setup scripts.
- **Single Source of Truth (`/database/schema.sql`):** [`database/schema.sql`](database/schema.sql) is the authoritative PostgreSQL 16 master schema. All subsequent phases (backend queries, ORM/Prisma introspection, Zod schemas) MUST strictly adhere to the exact schemas, tables, columns, enums, and constraints defined in `/database/schema.sql`.
- **Logical Schema Separation (3 Schemas):**
  1. **`core` schema:** `users`, `user_profiles`, `consent_logs`, `refresh_tokens`, `matches`, `match_requests`, `messages`, `buddy_ratings`, `push_tokens`.
  2. **`moderation` schema (Isolated for Admin/Safety):** `user_reports`, `user_flags`, `user_bans`, `sos_alerts`, `moderation_audit_logs`.
  3. **`analytics` schema (Isolated for Reporting/Metrics):** Anonymized append-only event/metrics tables (`match_events`, `verification_metrics`) and read-only reporting views (`v_daily_match_funnel`, `v_daily_verification_summary`, `v_moderation_queue_summary`) with **zero raw PII**.
- **Web Admin Panel Scope:** In the final phase, the Web Admin Panel (`apps/admin`) reads/writes `moderation` and reads `analytics` schemas directly (with staff authorization and immutable entries in `moderation.moderation_audit_logs`).

---

## 5. Verification & Phase Discipline
- Implement ONLY the scope of the requested phase; do not build ahead into later phases.
- Before concluding any phase, run and report actual outputs of:
  - `pnpm typecheck`
  - `pnpm lint`
  - `pnpm test`
  - `pnpm build`
- Never apply SQL schema changes to a remote database without explicit user approval.
