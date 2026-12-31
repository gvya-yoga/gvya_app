# GVYA API (`services/api`)

**Technology:** NestJS + TypeScript (Modular Monolith) + PostgreSQL + Prisma + Redis + BullMQ

> **Status:** Directory reserved during architecture foundation phase. No NestJS application code or Prisma schema has been implemented yet.

## Planned Domain Modules

1. `auth` — Firebase Auth / OIDC token verification, session identity mapping, RBAC guards
2. `users` — User profiles, role management, device tokens (FCM)
3. `academy-config` — Academy timezone, week start rule, global booking settings
4. `memberships` — Membership plans, user memberships, validity windows, credit ledger
5. `classes` — Class templates, scheduled sessions, instructor assignment, capacity
6. `bookings` — Transactional booking, cancellation, weekly 3-session limit, attendance
7. `payments` — Razorpay order creation, signed webhook ingestion, payment ledger, refunds
8. `live-classes` — Jitsi room lifecycle and short-lived JWT token issuance
9. `notifications` — FCM dispatch via BullMQ background jobs and notification log
10. `storage` — Private S3-compatible upload/download pre-signed URL issuance
11. `admin` — Audited administrative queries, overrides, and reporting
12. `health` — Liveness, readiness (PostgreSQL + Redis), and operational metrics

## Architectural Rules

- Keep as a **modular monolith** with strict module boundaries (no cross-module direct DB mutations bypassing domain services).
- PostgreSQL is the authoritative transactional store.
- Payment state and booking state are **always** kept in separate tables and state machines.
- Never put booking/payment logic inside controllers or background workers directly; call domain services.
- See [../../GEMINI.md](../../GEMINI.md), [../../docs/SYSTEM_ARCHITECTURE.md](../../docs/SYSTEM_ARCHITECTURE.md), and [../../docs/API_SPECIFICATION.md](../../docs/API_SPECIFICATION.md).
