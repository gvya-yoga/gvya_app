# Deployment & Operations Guide — GVYA Platform

| Field | Value |
| --- | --- |
| Status | Foundation Baseline |
| Last Updated | 2026-12-31 |

---

## 1. Environments

| Environment | Purpose | Data & Integrations |
| --- | --- | --- |
| `local` | Developer workstation | Docker Compose (`postgres:16`, `redis:7`, `minio`), Razorpay test mode, FCM dry-run |
| `staging` | Pre-production QA & Playwright E2E | Managed staging DB/Redis/S3, Firebase staging project, Razorpay test mode |
| `production` | Live GVYA academy | Managed HA DB (PITR backups), managed Redis, private cloud S3, Razorpay live mode, strict secrets manager |

## 2. Deployment Architecture

- **`services/api` (HTTP API):** Containerized NestJS app behind TLS-terminating reverse proxy/load balancer. Stateless horizontally scalable replicas.
- **`services/api` (Worker Mode):** Same image, dedicated BullMQ worker entrypoint so background job load cannot degrade booking/webhook API latency.
- **`apps/admin-crm`:** Next.js deployment with environment-specific `NEXT_PUBLIC_API_BASE_URL` and Firebase web config.
- **`apps/customer-app`:**
  - Android: Signed AAB to Google Play Console
  - iOS: Signed IPA via Xcode / App Store Connect
  - Web: Static build served behind CDN with SPA fallback routing
- **PostgreSQL:** Managed PostgreSQL 16+ with daily automated snapshots + WAL/Point-in-Time Recovery (PITR).
- **Redis:** Managed Redis 7+ with persistence enabled (`AOF`).
- **Storage:** Private S3-compatible bucket with server-side encryption, versioning (recommended), and lifecycle rules for temporary uploads.

## 3. Database Migration Policy

- All schema changes are committed as versioned Prisma migrations under `services/api/prisma/migrations`.
- Never run `prisma db push` in staging or production.
- Use **expand-and-contract** for breaking column/table changes so zero-downtime rolling deploys succeed.
- Run `prisma migrate deploy` as a controlled release step (single job) **before** shifting traffic to new API replicas.
- Always back up PostgreSQL before destructive or large data migrations.

## 4. CI/CD Pipeline Blueprint

1. **Pull Request CI:**
   - Install dependencies (`npm ci` / `flutter pub get`)
   - Lint, typecheck, `dart analyze`
   - Unit tests (Jest + `flutter test`)
   - Integration + concurrency tests against ephemeral Postgres 16 + Redis 7 service containers
   - Build Docker images / Next.js / Flutter Web
2. **Staging Deploy (on merge to `main`):**
   - Run `prisma migrate deploy`
   - Deploy API + Worker + Admin CRM to staging
   - Run smoke checks (`/health/live`, `/health/ready`) and Playwright E2E suite
3. **Production Release (tagged / manually approved):**
   - Verify staging passed
   - Confirm DB backup/PITR status
   - Run `prisma migrate deploy`
   - Rolling deploy API + Worker + Admin CRM
   - Monitor error rate, webhook queue lag, and booking latency

## 5. Observability & Alerting Baseline

- Structured JSON logs with `requestId`, `userId` (internal UUID, no PII), `module`, `latencyMs`, `statusCode`.
- Alert on:
  - `/health/ready` failures
  - Unprocessed or failed Razorpay webhook events (`processing_status = 'FAILED'`)
  - BullMQ dead-letter / repeated retry spikes
  - Database connection pool saturation or replication lag
  - Spike in `5xx` or unexpected `409`/`422` surges during peak booking hours

## 6. Backup & Disaster Recovery

- Test PostgreSQL restore procedure periodically on an isolated staging instance.
- Keep `payment_webhook_events` immutable so missed/failed activations can be safely audited and replayed idempotently.
- Document rollback steps: roll back container image tags first; only roll back schema using forward-fix migrations (prefer expand-and-contract over destructive down migrations).
