# Test Strategy — GVYA Platform

| Field | Value |
| --- | --- |
| Unit & Integration | Jest (backend `services/api`, shared contracts, CRM components) |
| End-to-End | Playwright (Admin CRM + Flutter Web smoke/critical journeys) |
| Flutter Tests | `flutter test` (unit/widget/integration for `apps/customer-app`) |
| Status | Foundation Baseline |
| Last Updated | 2026-12-31 |

---

## 1. Testing Pyramid

1. **Unit Tests (Fast, Isolated — Jest / Dart Test)**
   - Academy timezone & week-boundary calculations (week start edge cases, midnight boundaries, DST-observing timezones, UTC vs local conversions).
   - Booking eligibility rule evaluators (validity window, cutoff rules, credit calculation).
   - Payment signature HMAC verification (valid, invalid, tampered raw body, empty signature).
   - State machine transition guards (`Booking`, `PaymentOrder`, `UserMembership`).
2. **Integration Tests (Real PostgreSQL & Redis — Jest)**
   - Prisma repositories and migrations (verify partial unique index & CHECK constraints actually fire in PostgreSQL).
   - Transactional booking service against real PostgreSQL.
   - Razorpay webhook handler against real PostgreSQL (including replay deduplication).
   - BullMQ job enqueueing and worker retry behavior against real Redis.
3. **Concurrency & Invariant Tests (Critical — Jest + Real PostgreSQL)**
   - **Weekly limit race:** Fire 5–10 parallel `POST /bookings` for the same customer across different sessions in the same academy week → assert **at most 3** succeed (`201`), remaining fail with `409 BOOKING_WEEKLY_LIMIT_REACHED`.
   - **Capacity race:** Fire 10 parallel `POST /bookings` from distinct customers for a session with `capacity = 2` → assert **exactly 2** succeed, remaining fail with `409 SESSION_CAPACITY_FULL`.
   - **Duplicate click race:** Fire 5 parallel identical requests (with and without `Idempotency-Key`) for the same customer & session → assert **exactly 1** active booking exists in DB.
   - **Webhook replay race:** Fire 5 parallel identical `payment.captured` webhooks → assert `payment_webhook_events` stores 1 event, `user_memberships` activates **exactly 1** membership, and `membership_credit_ledger` grants credits **once**.
   - **Week boundary edge:** Session at `Sunday 23:30` vs `Monday 00:30` in `AcademyConfig.timezone` (e.g., `Asia/Kolkata`, UTC+05:30) maps to different academy weeks even when UTC dates appear on the same or adjacent days.
4. **End-to-End Tests (Playwright)**
   - Admin CRM login, role gating (`CUSTOMER` denied, `INSTRUCTOR` scoped to own sessions, `ADMIN` full access).
   - Admin creates plan & schedules session → Customer views session → Customer books (up to 3) → 4th booking blocked → Customer cancels → Admin verifies audit log.
   - Payment test flow (using Razorpay test mode / signed test webhook fixture) verifying membership activation and separation of payment vs booking state.
   - Live class JWT endpoint authorization (denied without booking, denied outside window, moderator flag strictly scoped).

## 2. Test Data & Environment Rules

- Never run automated tests against production databases, live Razorpay keys, or production Firebase projects.
- Integration tests run against an ephemeral/local PostgreSQL + Redis instance matching production major versions (`postgres:16`, `redis:7`).
- Every test cleans up or runs in an isolated schema/database reset between suites.
- External third parties (Razorpay API, FCM, S3) are mocked at the adapter boundary in unit/integration tests; signature verification uses real HMAC-SHA256 with test secrets.

## 3. Quality Gates (CI)

Every pull request must pass (once code is added):
1. Lint & formatting checks
2. TypeScript typecheck (`tsc --noEmit`) and Flutter `dart analyze`
3. Unit tests (Jest + `flutter test`)
4. Integration & concurrency tests against PostgreSQL + Redis services in CI
5. OpenAPI / shared types drift check
6. Playwright E2E smoke suite (on staging or ephemeral CI environment)

## 4. Minimum Coverage Focus

Rather than chasing arbitrary 100% coverage on boilerplate, require **100% branch coverage** on:
- Weekly booking limit enforcement & academy-week boundary helper
- Capacity locking & duplicate booking prevention
- Razorpay webhook HMAC verification & deduplication
- RBAC guards & resource ownership checks
- Membership validity & credit ledger calculations
