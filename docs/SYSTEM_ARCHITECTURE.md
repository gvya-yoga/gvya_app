# System Architecture — GVYA Platform

| Field | Value |
| --- | --- |
| Status | Foundation / Architecture Baseline |
| Backend Style | Modular Monolith (`services/api`) |
| Last Updated | 2026-12-31 |

---

## 1. Architectural Principles

1. **Modular Monolith Backend:** `services/api` is a single deployable NestJS application partitioned into cohesive domain modules with explicit public service interfaces. This minimizes distributed transaction complexity while keeping boundaries clean enough to extract services later if scale ever requires it.
2. **PostgreSQL as Single Source of Truth:** All transactional invariants — capacity, 3-session academy-week limit, duplicate prevention, membership validity, credit ledger entries, payment records, and webhook deduplication — are committed atomically in PostgreSQL.
3. **Strict Separation of Payment and Booking States:** Payments (Razorpay orders, captures, webhooks, refunds) and Bookings (seat reservations, cancellations, attendance) live in separate tables with independent state machines. A booking never mutates payment state directly, and webhook handlers never skip domain service validation.
4. **Async Work Off the Request Path:** Redis + BullMQ handle non-transactional side effects (FCM notifications, reminders, webhook retry/reconciliation, membership expiry sweeps). Critical state transitions always commit to PostgreSQL first.
5. **Zero-Trust Clients:** Flutter (`apps/customer-app`) and Next.js (`apps/admin-crm`) are untrusted clients. Authorization, pricing, quotas, capacity, and token signing happen strictly in `services/api`.

## 2. System Context Diagram

```mermaid
flowchart LR
  Customer["Customer App\n(Flutter: Android, iOS, Web)"]
  AdminCRM["Admin CRM\n(Next.js + TypeScript)"]
  API["GVYA Backend API\n(NestJS Modular Monolith)"]
  PG[("PostgreSQL\n(Authoritative DB)")]
  Redis[("Redis\n(BullMQ Queues)")]
  Worker["BullMQ Workers\n(in API / worker process)"]
  Firebase["Firebase Auth / OIDC"]
  FCM["Firebase Cloud Messaging"]
  Razorpay["Razorpay\n(Orders & Webhooks)"]
  Jitsi["Jitsi Meet\n(Live Classes)"]
  S3["Private S3-Compatible\nObject Storage"]

  Customer -->|"HTTPS REST + Bearer ID Token"| API
  AdminCRM -->|"HTTPS REST + Bearer ID Token"| API
  Customer -.->|"Sign-in"| Firebase
  AdminCRM -.->|"Sign-in"| Firebase
  API -->|"Verify ID Token / JWKS"| Firebase
  API -->|"Prisma (Transactions)"| PG
  API -->|"Enqueue Jobs"| Redis
  Redis --> Worker
  Worker -->|"Read/Write via Domain Services"| PG
  Worker -->|"Send Push"| FCM
  FCM -.->|"Push Notification"| Customer
  API -->|"Create Order / Refund"| Razorpay
  Razorpay -->|"Signed Webhook (HMAC)"| API
  Customer -.->|"Checkout SDK"| Razorpay
  API -->|"Issue Short-Lived JWT"| Customer
  API -->|"Issue Moderator JWT"| AdminCRM
  Customer -.->|"Join Room with JWT"| Jitsi
  AdminCRM -.->|"Host Room with JWT"| Jitsi
  API -->|"Pre-signed URLs"| S3
  Customer -.->|"Download via Pre-signed URL"| S3
  AdminCRM -.->|"Upload/Download via Pre-signed URL"| S3
```

## 3. Repository & Module Boundaries

### 3.1 Monorepo Layout
- `apps/customer-app` — Flutter multi-platform customer client.
- `apps/admin-crm` — Next.js + TypeScript CRM for `ADMIN` and `INSTRUCTOR`.
- `services/api` — NestJS modular monolith backend + Prisma schema/migrations + BullMQ workers.
- `packages/shared-types` — Pure TypeScript contract types and enums shared by `services/api` and `apps/admin-crm`.
- `docs` — Authoritative architecture, domain, API, security, test, and deployment docs.
- `infrastructure` — Local Docker Compose and future IaC/deployment definitions.

### 3.2 Backend Domain Modules (`services/api`)

| Module | Owns | May Depend On |
| --- | --- | --- |
| `health` | Liveness & readiness probes | Prisma, Redis |
| `auth` | Firebase/OIDC token verification, RBAC guards, `@CurrentUser()` | `users` |
| `users` | User identity record, profile, role, FCM device tokens | Prisma |
| `academy-config` | Academy timezone, week boundary, global policy flags | Prisma |
| `memberships` | Plans, user memberships, validity, credit ledger | `academy-config`, `audit` |
| `classes` | Class templates, scheduled sessions, instructor assignment, capacity | `users`, `academy-config`, `audit` |
| `bookings` | Transactional booking, cancellation, weekly quota check, attendance | `classes`, `memberships`, `academy-config`, `notifications` (event/job), `audit` |
| `payments` | Razorpay orders, webhook ingestion & idempotency, payment ledger, refunds | `memberships`, `notifications` (event/job), `audit` |
| `live-classes` | Jitsi room metadata & short-lived JWT generation | `classes`, `bookings`, `auth` |
| `notifications` | Notification templates, FCM dispatch worker, delivery logs | `users`, Redis/BullMQ |
| `storage` | Private S3 object metadata, pre-signed upload/download URLs | `auth`, `audit`, S3 SDK |
| `audit` | Append-only audit log writer & admin query interface | Prisma |
| `admin` | Cross-module admin queries, audited overrides, dashboard summaries | All domain services (read/command via service APIs) |

**Boundary Rules:**
- No circular dependencies between domain modules.
- Controllers validate input DTOs, authorize access, and call a single domain service method. They never run raw Prisma queries.
- Modules never mutate another module's tables directly; they invoke the owning module's exported service (optionally passing a Prisma transaction client `tx` for atomic cross-module operations like booking + credit ledger entry).

## 4. Authentication & Authorization Flow

```mermaid
sequenceDiagram
  autonumber
  participant C as Client (Flutter / Next.js)
  participant F as Firebase Auth / OIDC
  participant A as NestJS API
  participant DB as PostgreSQL

  C->>F: Sign in (email/OTP/Google/OIDC)
  F-->>C: Firebase ID Token (JWT)
  C->>A: HTTPS Request + Authorization: Bearer <ID_TOKEN>
  A->>F: Verify JWT signature, issuer, audience, expiry (Firebase Admin SDK / JWKS)
  F-->>A: Decoded claims (sub/uid, email, email_verified)
  A->>DB: Lookup internal User by externalAuthId (uid)
  alt First login (Customer only)
    A->>DB: Create User with role=CUSTOMER (never ADMIN/INSTRUCTOR from client input)
  end
  A->>A: Enforce RBAC guard + resource ownership check
  A-->>C: Authorized JSON response (or 401/403)
```

**Key Auth Decisions:**
- Internal `User.id` (UUID) is the primary key across all tables; `externalAuthId` (Firebase UID) is a unique indexed mapping column.
- Role (`CUSTOMER`, `INSTRUCTOR`, `ADMIN`) is authoritative in PostgreSQL (and may optionally be mirrored to Firebase custom claims for UX convenience, never trusted alone for privileged API calls).
- Privilege escalation via self-registration is impossible: new sign-ups always receive `CUSTOMER`.

## 5. Booking & Weekly Limit Transaction Flow

```mermaid
sequenceDiagram
  autonumber
  participant C as Customer App
  participant A as BookingsService
  participant DB as PostgreSQL

  C->>A: POST /api/v1/bookings (sessionId, Idempotency-Key)
  A->>DB: BEGIN TRANSACTION
  A->>DB: Check Idempotency-Key (if seen, return stored outcome)
  A->>DB: Acquire advisory lock (userId + academyWeekStartUtc)
  A->>DB: SELECT session FOR UPDATE (verify PUBLISHED, not started, bookable)
  A->>DB: Verify active UserMembership valid at session.startsAtUtc
  A->>DB: Verify no active duplicate booking (unique partial index backup)
  A->>DB: Count counted bookings for user in [weekStartUtc, weekEndUtc) (< 3)
  A->>DB: Count active bookings for session (< session.capacity)
  A->>DB: INSERT Booking (status=CONFIRMED, academyWeekStartUtc)
  A->>DB: INSERT MembershipCreditLedger entry (if plan uses credits)
  A->>DB: Store idempotency record + AuditEvent
  A->>DB: COMMIT
  A->>A: Enqueue BullMQ notification & reminder jobs (post-commit)
  A-->>C: 201 Created (Booking DTO)
```

## 6. Razorpay Payment & Webhook Flow

```mermaid
sequenceDiagram
  autonumber
  participant C as Customer App
  participant A as PaymentsService
  participant R as Razorpay
  participant DB as PostgreSQL

  C->>A: POST /api/v1/payments/orders (planId, Idempotency-Key)
  A->>DB: Verify active MembershipPlan & compute authoritative amount server-side
  A->>R: Create Razorpay Order (amount in minor units, currency, receipt)
  R-->>A: razorpayOrderId
  A->>DB: INSERT PaymentOrder (status=CREATED)
  A-->>C: 201 Created (orderId, razorpayOrderId, amount, keyId)
  C->>R: Complete Checkout SDK
  R-->>C: Client callback (payment_id, signature)
  C->>A: POST /api/v1/payments/verify (optional fast UX check)
  A->>A: Verify checkout HMAC signature (does not finalize without webhook truth or idempotent capture check)
  R->>A: POST /api/v1/webhooks/razorpay (X-Razorpay-Signature, raw body)
  A->>A: Verify HMAC-SHA256 over RAW request body (constant-time compare)
  A->>DB: BEGIN TRANSACTION
  A->>DB: INSERT PaymentWebhookEvent (unique eventId) — if duplicate, return 200 OK
  A->>DB: Transition PaymentOrder / PaymentTransaction state
  alt payment.captured (first time for order)
    A->>DB: Activate UserMembership + append initial MembershipCreditLedger grant
  end
  A->>DB: COMMIT
  A->>A: Enqueue receipt/welcome notification job (post-commit)
  A-->>R: 200 OK
```

## 7. Integration Boundaries

| Integration | Direction | Protocol / Mechanism | Source of Truth | Failure Strategy |
| --- | --- | --- | --- | --- |
| Firebase Auth / OIDC | Inbound verify | Bearer JWT via Firebase Admin SDK / JWKS | Firebase (identity), PostgreSQL (role/profile) | Reject `401` on invalid/expired token |
| Razorpay | Outbound + Inbound Webhook | REST API + HMAC-SHA256 signed raw-body webhook | Razorpay (payment settlement), PostgreSQL (ledger & membership) | Idempotent webhook log, BullMQ reconciliation job for stuck `CREATED`/`AUTHORIZED` orders |
| Jitsi | Outbound token | Short-lived HS256/RS256 JWT generated in `services/api` | PostgreSQL (eligibility) | Reject `403` outside join window or without confirmed booking |
| FCM | Outbound async | BullMQ worker -> Firebase Admin Messaging | PostgreSQL (`NotificationLog`) | Exponential backoff retry; prune invalid device tokens |
| Private S3 | Signed URL | S3 SDK pre-signed GET/PUT URLs (TTL e.g. 5 min) | PostgreSQL (`StorageObject` metadata & ACL) | Fail closed; never fall back to public bucket URLs |
| Redis | Internal | BullMQ queues & optional rate limiting | PostgreSQL (always authoritative) | API readiness fails if Redis unavailable; jobs re-derived from DB if needed |

## 8. Timezone & Week Calculation Architecture

- All database columns storing instants use `TIMESTAMPTZ` (UTC).
- Academy timezone is stored in `AcademyConfig.timezone` as a valid IANA name (e.g., `Asia/Kolkata`, pending confirmation).
- Helper `getAcademyWeekBoundsUtc(instantUtc, academyTimezone, weekStartDay)` uses a DST-safe timezone library (e.g., `luxon` or `date-fns-tz` — to be chosen when scaffolding `services/api`) to compute `[weekStartUtc, weekEndUtc)`.
- Every `Booking` stores `academyWeekStartUtc` so weekly limit queries and auditability remain consistent even if the academy later reviews historical weeks.

## 9. Deployment Topology (Logical)

- **API + Worker:** Can run from the same container image using different entrypoints (`api` HTTP server vs `worker` BullMQ consumer) for independent scaling.
- **Database:** Managed PostgreSQL 16+ with automated backups and PITR.
- **Redis:** Managed Redis 7+ with AOF/persistence enabled.
- **Storage:** Private S3-compatible bucket with encryption at rest and public access blocked.
- **Admin CRM:** Deployed separately as a Next.js web app (SSR/static hybrid).
- **Customer App:** Built for Android (Play Store), iOS (App Store), and Web (static hosting/CDN).

See [DEPLOYMENT.md](./DEPLOYMENT.md) for environment promotion and CI/CD details.
