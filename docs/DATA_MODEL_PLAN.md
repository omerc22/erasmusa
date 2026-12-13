# Data model plan

| Phases | Relationship path |
| --- | --- |
| 01 | Cloud SQL environments → canonical namespaces → Prisma mappings and drift baseline |
| 02–03 | Local locale/theme/guide progress → role selection, persisted upon registration |
| 04 | User → verified email, OTP challenge, sessions, provider link and eligibility verification |
| 05–06 | User → agreement, profile, media, reference associations, contact and policy records |
| 07–08 | Incoming user → request → guide proposal → state history → inbox and push jobs |
| 09 | Accepted match → conversation → message → optional consented location |
| 10 | Users and artifact subjects → reports/cases → decisions/restrictions/appeals and audit; past match → rating |
| 11 | Event location → event → organizers and registrations |
| 12 | Staff grants → restricted actions and aggregate jobs → versioned product events and metrics |

Resolve authorization in API use cases using explicit projections. Use database transactions for multi-row invariants and lock in a consistent order. See [database reference](DATABASE_SCHEMA.md).
