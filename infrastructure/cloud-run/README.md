# Cloud Run deployment design

Phase 12 will configure the API on Cloud Run using a dedicated service identity and Cloud SQL attachment or approved connector. Use same-region resources where possible and tune concurrency, instance maximum, timeouts, request budgets and graceful shutdown together with SQL pool limits.

Enable Cloud Run, Cloud SQL Admin, Artifact Registry, Secret Manager and Cloud Storage APIs as applicable. Enable Cloud Build only if used for builds, and Maps SDKs for the corresponding mobile platforms. Grant the runtime Cloud SQL Client for its environment, Secret Manager Secret Accessor on individually required secrets, and object permissions only on buckets/prefixes required by each workload. Keep build and deploy identities separate from the runtime identity. Secret Manager supplies DB credentials and later signing, email and verification secrets. Never bake secrets into images or public Expo variables.

Use HTTPS on client boundaries, structured redacted logging, health/readiness separation, limited ingress and same-region private connectivity as approved. Set bucket access controls, lifecycle rules and retention policies after data residency review. Build a promotion and rollback procedure, including expand/contract database releases and rehearsed restores. Budget for Cloud Run capacity, Cloud SQL uptime, storage, egress, logging and Maps usage. The admin web obtains staff authorization through the API.

[Cloud Run Cloud SQL connectivity](https://docs.cloud.google.com/sql/docs/postgres/connect-run)
