# Implementation plan

| Phase | Scope and exit criteria |
| --- | --- |
| 01 | Cloud SQL foundation, repository infrastructure and schema consistency. Approve the development environment, validate auth/proxy/role setup, apply SQL with authorization, introspect Prisma and verify parity. |
| 02 | Design system, system theme, English localization and navigation. Verify night/day, scaling, focus and reduced motion. |
| 03 | Preparation guide and student role selection. Verify skip/resume and onboarding route transitions. |
| 04 | Email OTP, sessions and Studid. Verify rate limits, rotation/revocation, replay controls, test rejection and inconclusive review. |
| 05 | Learning Agreement extraction and academic location selection. Verify defer, manual correction, confirmation and purge. |
| 06 | Profile completion and privacy preferences. Verify field projections, adult eligibility, EXIF stripping and consent withdrawal. |
| 07 | Seven-day buddy matching. Verify deadlines, uniqueness, exclusions and race-safe candidate selection. |
| 08 | Mutual acceptance and notifications. Verify concurrent decisions, inbox dedupe, device rotation and push retries. |
| 09 | Realtime chat and scoped location sharing. Verify membership on every access, reconnect, expired shares and receipts. |
| 10 | SOS, reporting, blocking, unmatching, history and ratings. Verify access revocation, report restrictions, authorized disclosure and rating eligibility. |
| 11 | Events and Google Maps. Verify organizer authorization, concurrent capacity and restricted map keys. |
| 12 | Web admin, analytics, Cloud Run deployment and final hardening. Verify staff permissions, audit, restore, metric definitions and release readiness. |

At the start of each phase read the master requirements, architecture and canonical SQL. Inspect existing code, identify the affected relationships and intended files, and state the phase's scope. Implement only that scope, reuse the database design and raise any required DDL as a specific proposal before proceeding with dependent work. Run focused tests and available lint and typechecks. Report actual results and stop after the requested phase.
