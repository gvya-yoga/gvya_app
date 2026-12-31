# GEMINI.md — Permanent Project Rules for GVYA Platform

This file contains permanent architectural, coding, security, and testing rules for **GVYA (Guinness Vijay Yoga Academy)**. All contributors and AI coding agents MUST follow these rules on every change.

---

## 1. Repository & Architecture Rules

- **Monorepo Layout:**
  - `apps/customer-app` — Flutter (Android, iOS, Web)
  - `apps/admin-crm` — Next.js + TypeScript (`ADMIN` and `INSTRUCTOR`)
  - `services/api` — NestJS + TypeScript **modular monolith** backend
  - `packages/shared-types` — Pure TypeScript shared API types and enums (no framework or DB imports)
  - `docs/` — Authoritative architecture and policy documentation
  - `infrastructure/` — Local Docker Compose and deployment infrastructure
- **Modular Monolith Discipline:** Do not split `services/api` into microservices unless explicitly approved via an architecture change. Keep domain modules cleanly separated with no circular dependencies.
- **Controller Discipline:** Controllers only validate DTOs, check authorization, and call domain services. Never place Prisma queries or business logic in controllers.
- **Single Source of Truth:** PostgreSQL is the authoritative transactional database. Redis is strictly for BullMQ queues, ephemeral locks, and rate limiting — never the primary store for bookings, credits, or payments.
- **No Premature Speculation:** Do not invent business policies for items marked **TBD** in `docs/BUSINESS_RULES.md`. Ask for academy confirmation and keep policy values configurable via `AcademyConfig`.
- **No Fake Implementations or Unused Dependencies:** Do not add placeholder mocks in production paths, stubbed security checks, or speculative packages.

## 2. Core Domain Invariants (Non-Negotiable)

1. **Weekly Booking Limit:** Maximum **3 sessions per academy week** per customer. Must be evaluated in `AcademyConfig.timezone` (IANA) and enforced transactionally in PostgreSQL using a per-`(userId, academyWeekStartUtc)` advisory lock.
2. **Capacity & Duplicate Prevention:** Enforce session capacity with `SELECT ... FOR UPDATE` on `class_sessions`, and prevent duplicate active bookings with a PostgreSQL partial unique index + `Idempotency-Key` support.
3. **Separate Payment & Booking States:** Payments (`payment_orders`, `payment_transactions`, `payment_webhook_events`, `refunds`) and Bookings (`bookings`) must ALWAYS remain separate entities and state machines.
4. **Authoritative Razorpay Webhooks:** Payment settlement and membership activation must verify `X-Razorpay-Signature` (HMAC-SHA256 over the **raw body** with `crypto.timingSafeEqual`) and deduplicate via `UNIQUE (provider_event_id)`.
5. **UTC Everywhere:** Store and transmit all instants in UTC (`TIMESTAMPTZ` / ISO-8601 `Z`). Apply `AcademyConfig.timezone` exclusively when calculating schedules and academy-week boundaries.
6. **Immutable Ledgers & Audits:** `membership_credit_ledger`, `payment_webhook_events`, and `audit_events` are append-only. Never hard-delete bookings or financial records.
7. **Integer Money:** Store all monetary values in integer minor units (e.g., paise) with explicit ISO-4217 currency code. Never use floating point for money.

## 3. Coding Standards

- **TypeScript (`services/api`, `apps/admin-crm`, `packages/shared-types`):**
  - Strict mode enabled; avoid `any`.
  - Validate all external inputs with explicit DTOs/schemas (`whitelist: true`, `forbidNonWhitelisted: true`).
  - Keep functions focused, pure where possible (especially timezone/quota helpers), and properly typed.
- **Flutter (`apps/customer-app`):**
  - Follow layered architecture (UI, state/logic, data/API repository).
  - Never compute authoritative prices, quotas, or membership validity on the client.
  - Run `dart analyze` and `flutter test` before finishing changes.
- **Database (`services/api/prisma`):**
  - Use versioned Prisma migrations (`prisma migrate deploy` in staging/prod; never `db push`).
  - Preserve raw SQL migrations for partial unique indexes and CHECK constraints.
  - Use parameterized Prisma queries or tagged `$queryRaw` — never string-concatenated SQL.
- **API Contracts:**
  - Keep `/api/v1` REST conventions, error envelope, and error codes aligned with `docs/API_SPECIFICATION.md`.
  - Update `packages/shared-types` and OpenAPI specs whenever endpoint contracts change.

## 4. Security Rules

- **Never commit secrets** (`.env`, API keys, Razorpay secrets, Firebase service accounts, Jitsi secrets, S3 keys). Keep only `.env.example`.
- **Server-side Auth & RBAC:** Verify Firebase/OIDC tokens on every protected endpoint. Enforce `CUSTOMER`, `INSTRUCTOR`, `ADMIN` permissions and resource ownership strictly on the server.
- **Private Storage Only:** All S3-compatible buckets are private; serve access only through short-lived pre-signed URLs after entitlement checks.
- **Short-Lived Jitsi JWTs:** Issue room tokens only to authorized booked customers or assigned instructors inside the configured join window.
- **Log Hygiene:** Never log passwords, Authorization headers, raw secrets, or unnecessary PII.

## 5. Testing Rules

- Write **real PostgreSQL + Redis integration and concurrency tests** (Jest) for:
  - Parallel bookings hitting the 3-session weekly limit
  - Parallel bookings competing for the last seat (capacity)
  - Duplicate booking & `Idempotency-Key` retries
  - Duplicate/replayed Razorpay webhooks and invalid HMAC signatures
  - Academy-week boundary transitions in `AcademyConfig.timezone`
- Use **Playwright** for end-to-end tests of Admin CRM workflows and critical web journeys.
- Never run tests against production services or live payment keys.
- All changes affecting behavior must keep docs in `docs/` up to date.
