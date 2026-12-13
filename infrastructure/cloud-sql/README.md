# Cloud SQL development

Use an approved Google Cloud SQL PostgreSQL 16 instance and database dedicated to development. Use separate production identities and credentials, preferably in a separate project. Enable Cloud SQL Admin API (`sqladmin.googleapis.com`). The connecting IAM principal needs Cloud SQL Client (`roles/cloudsql.client`) on the development resource. IAM DB authentication additionally requires Cloud SQL Instance User and an associated IAM database account. Proxy authentication and SQL privileges are separate.

Obtain application default credentials using `gcloud auth application-default login` for the approved development identity. Obtain the instance connection name in `PROJECT:REGION:INSTANCE` format. Run an approved Cloud SQL Auth Proxy v2 binary using that name.

```sh
cloud-sql-proxy --address 127.0.0.1 --port 15432 PROJECT:REGION:INSTANCE
```

Port 15432 is a local proxy endpoint for the remote SQL server. Use a private-IP path only where the workstation has the required network reachability and supply the proxy private-IP option. For built-in PostgreSQL authentication, supply the approved database name and URL-encoded SQL user credentials to the API process via an untracked local env file or an approved secret workflow. Use the proxy's encrypted upstream connection. For IAM authentication use an approved connector or the proxy's automatic IAM authentication mode with appropriate short-lived credentials.

Phase 01 should validate env placeholders and explicitly distinguish database liveness from API liveness. Start with one pool per credential per API instance, max 5 pooled connections, connect timeout 5 seconds and idle timeout 30 seconds. Reserve capacity for migrations, workers and monitoring. Keep instances times per-instance pools within the selected tier's connection budget. Bound statement and lock timeouts. Retry transient connections with capped exponential backoff and jitter, and retry transactions only when known safe or idempotent.

Use a migration owner and separately grant schema usage and per-table privileges to runtime roles. No runtime DDL, no audit update/delete grants for ordinary writers. Minimize analytics worker read projections and isolate contact access. Choose backup and PITR windows, monitor backup health and rehearse restoring into an isolated project/database. Reconcile erasures before a restored instance can serve traffic. Budget for instance uptime, storage, backups, replicas, egress and logging. Verify regional availability and pricing before provisioning.

[Cloud SQL Auth Proxy](https://docs.cloud.google.com/sql/docs/postgres/connect-auth-proxy) · [PostgreSQL version policy](https://docs.cloud.google.com/sql/docs/postgres/db-versions)
