# Architecture

```mermaid
flowchart LR
  M[Expo mobile] -->|HTTPS REST v1 and Socket.IO| A[NestJS on Cloud Run]
  W[Next.js staff web] -->|HTTPS REST v1| A
  A -->|PostgreSQL| D[Google Cloud SQL]
  A -->|Private object access| S[Google Cloud Storage]
  A -->|Server-side verification| V[Studid]
  M -->|Institution sign-in| V
  A -->|Push delivery| P[Expo Notifications]
  P --> M
  M -->|Native map SDK| G[Google Maps]
```

The backend owns database access, use-case orchestration and authorization. Feature modules call explicit service interfaces inside one deployable API. Use versioned external contracts from packages/contracts, with explicit projections and Zod parsing at request and response boundaries. Never import ORM types into clients. Packages/config holds runtime configuration validation. The initial API exposes process liveness only.

| Module | Ownership |
| --- | --- |
| Identity | Email ownership, OTP, rotating sessions, account state, Studid and manual verification |
| Profiles | Onboarding, institutional references, profile projection, preferences, photo sanitation |
| Documents | Private object lifecycle and Learning Agreement extraction and confirmation |
| Matching | Eligibility, requests, proposals, decisions and history |
| Chat | Participant authorization, persistence, acknowledgments, Socket.IO and scoped location |
| Notifications | Preferences, registrations, job lease, retry and push receipts |
| Safety | Blocks, cases, reports, restrictions, appeals, ratings eligibility and SOS guidance |
| Events | Organizer rights, venues, capacity and participation |
| Privacy | Policy records, export, erasure, holds and storage reconciliation |
| Staff and reporting | Staff grants, audited actions, redacted aggregate jobs and report access |

Development uses a loopback Cloud SQL Auth Proxy for the remote development database. Production uses Cloud Run connectivity and separate cloud identities, secrets and SQL roles. Cloud Storage access stays server-authorized with short-lived scoped URLs where appropriate. Mobile uses SecureStore, TanStack Query for server state and Zustand only for shared UI state that needs it. Expo Router owns navigation and validated deep links. Google Maps keys are application and API restricted.

Socket.IO begins with authenticated connections and durable history. Cloud Run may reconnect clients when requests time out. Start with a documented single realtime instance if needed, and budget for a shared adapter only once horizontal realtime delivery is required. Keep server authorization independent of room membership.

See [Cloud SQL development](../infrastructure/cloud-sql/README.md), [Cloud Run design](../infrastructure/cloud-run/README.md), and the [schema change policy](SCHEMA_CHANGE_POLICY.md).
