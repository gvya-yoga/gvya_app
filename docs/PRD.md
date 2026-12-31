# Product Requirements Document (PRD) — GVYA Platform

| Field | Value |
| --- | --- |
| Product | Guinness Vijay Yoga Academy (GVYA) Commercial Platform |
| Status | Foundation / Architecture Draft |
| Last Updated | 2026-12-31 |
| Author | Lead Software Architect |

---

## 1. Vision & Goals

Build a commercial, reliable, and auditable digital platform for **Guinness Vijay Yoga Academy (GVYA)** that enables:

- **Customers** to discover classes, purchase/manage memberships via Razorpay, book up to three live sessions per academy week, join Jitsi live classes, receive reminders via FCM, and access private academy materials.
- **Instructors** to view assigned sessions, view confirmed attendee rosters for their own sessions, host live classes via Jitsi, and record attendance (pending final academy policy).
- **Administrators** to operate the academy: configure plans, schedules, capacity, academy timezone/policies, review audited payments/webhooks/refunds, manage customers and memberships, and monitor platform operations.

## 2. Target Platforms & Stack

| Component | Technology | Target |
| --- | --- | --- |
| Customer App | Flutter | Android, iOS, Web |
| Admin CRM | Next.js + TypeScript | Web (`ADMIN`, `INSTRUCTOR`) |
| Backend API | NestJS + TypeScript (Modular Monolith) | REST JSON API (`/api/v1`) |
| Database | PostgreSQL + Prisma | Authoritative transactional store |
| Background Jobs | Redis + BullMQ | Async dispatch, retries, expiry, reminders |
| Authentication | Firebase Auth / OIDC | Federated identity + server-side RBAC |
| Payments | Razorpay | Orders, Checkout, signed webhooks, refunds |
| Live Classes | Jitsi | Server-issued short-lived room JWTs |
| Notifications | Firebase Cloud Messaging (FCM) | Push notifications |
| Storage | Private S3-compatible storage | Pre-signed URL access only |
| Testing | Jest + Playwright | Unit, integration, concurrency, E2E |

## 3. Personas & Access Roles

| Role | Primary Client | Capabilities |
| --- | --- | --- |
| `CUSTOMER` | Flutter App (Android, iOS, Web) | View published catalog/schedule, buy memberships, book/cancel own sessions (max 3/academy week), join own booked live classes, view own payment/booking/credit history, receive notifications, download authorized private assets |
| `INSTRUCTOR` | Admin CRM (scoped view) | View own assigned sessions and confirmed attendee list, launch Jitsi session as moderator, mark attendance (if enabled by academy policy) |
| `ADMIN` | Admin CRM | Full operational management: academy config, plans, class templates, scheduled sessions, instructor assignments, customer directory, audited membership/credit adjustments, booking overrides, payment/webhook/refund review, broadcasts, reports |

## 4. MVP Scope (Phase-by-Phase Functional Scope)

### 4.1 In Scope for Core Platform
1. **Identity & Onboarding:** Firebase Auth / OIDC sign-in, server-side token verification, user profile creation, FCM device token registration, strict RBAC.
2. **Academy Configuration:** Configured IANA timezone (e.g., `Asia/Kolkata` pending confirmation), week start day/time, weekly session booking limit (default `3`), booking/cancellation cutoffs.
3. **Membership Plans & Lifecycle:** Plan catalog, purchase initiation via Razorpay, webhook-driven activation, validity windows, credit ledger, expiry tracking.
4. **Class Scheduling:** Class templates, scheduled sessions (UTC timestamps), instructor assignment, max capacity, publication status (`DRAFT`, `PUBLISHED`, `CANCELLED`).
5. **Transactional Booking Engine:** Enforce active membership, validity at session start, available capacity, no duplicate booking, and max 3 sessions per academy week transactionally inside PostgreSQL.
6. **Cancellation & Credit Handling:** Customer/admin/academy cancellations with auditable state transitions and configurable credit return policy.
7. **Payments & Webhooks:** Razorpay Order creation, idempotent Checkout verification, authoritative signed webhook ingestion, payment ledger separated from booking state, refund tracking.
8. **Live Classes (Jitsi):** Controlled room creation and short-lived JWT issuance only to authorized booked customers (within join window) and assigned instructors/admins.
9. **Notifications (FCM):** Queued booking confirmations, cancellations, reminders, membership expiry notices, and admin broadcasts via BullMQ.
10. **Private Assets (S3):** Authorized uploads/downloads via short-lived pre-signed URLs.
11. **Admin CRM & Audit Trail:** Operational workflows and immutable audit logs for sensitive administrative mutations.

### 4.2 Explicitly Out of Scope (Current Foundation Phase)
- Implementation of application features, UI screens, or production infrastructure provisioning.
- Multi-tenant SaaS white-labeling (single academy — GVYA — with configuration designed cleanly).
- Native video hosting/transcoding pipelines outside Jitsi + private S3 storage.
- Third-party ERP/accounting integrations until requested by GVYA.

## 5. Key Non-Functional Requirements

- **Correctness & Consistency:** Zero overbooking and zero weekly limit breaches under concurrent requests (enforced transactionally in PostgreSQL).
- **Idempotency:** Duplicate booking submissions, payment initiation retries, and duplicate Razorpay webhooks must be safe and produce no duplicate side effects.
- **Timezone Accuracy:** All timestamps stored in UTC; schedules and academy-week quota boundaries evaluated deterministically in the academy's configured IANA timezone.
- **Security:** Zero secrets in client bundles or git; strict server-side RBAC; constant-time Razorpay webhook HMAC verification; private object storage.
- **Observability:** Structured JSON logs, correlation IDs, health/readiness probes, webhook/queue failure visibility.
- **Maintainability:** Modular monolith with clear domain boundaries and OpenAPI-backed contracts.

## 6. Success Metrics (To Be Baselined by GVYA)

- Booking transaction error/conflict rate and p95 latency
- Webhook processing lag and dead-letter count (target: 0 unprocessed verified webhooks)
- Live class join success rate
- Duplicate booking / overbooking incidents (target: 0)
- Membership renewal and class attendance rates

## 7. Unresolved Business Decisions Requiring Academy Confirmation

Do **not** invent policies for the items below. Each must be confirmed by GVYA before implementing the corresponding rule logic (full details in [BUSINESS_RULES.md](./BUSINESS_RULES.md#9-unresolved-business-decisions)):

1. **Academy timezone & week boundary** (e.g., `Asia/Kolkata`, Monday 00:00 vs Sunday 00:00).
2. **Membership plan structure** (duration, pricing, currency, GST/tax invoicing, session credits vs unlimited within 3/week cap, rollover rules).
3. **Cancellation cutoff window & credit refund rules** (late cancellation penalty, no-show penalty, credit expiry).
4. **Academy-cancelled session handling** (auto-restore credit, auto-reschedule, bonus credit, partial refund).
5. **Booking open/close windows** (how far in advance customers can book; cutoff minutes before start).
6. **Waitlist policy** (whether waitlists exist in MVP or only direct capacity booking).
7. **Live class join window & recording retention** (minutes before start, grace period after end, whether sessions are recorded and who can watch them).
8. **Refund & chargeback policy** (full/partial/pro-rated refunds, admin approval threshold).
9. **Attendance tracking** (manual by instructor vs automatic from Jitsi join events, impact on weekly quota/credits).
10. **Weekly limit exception handling** (whether admins can override the 3-session limit for specific plans or VIP customers).
11. **Multi-device / concurrent login policy** and **minimum supported app versions**.
12. **Data retention, legal terms, health/medical waiver & privacy consent** requirements.
