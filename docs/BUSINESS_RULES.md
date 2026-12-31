# Business Rules & Domain Invariants — GVYA Platform

| Field | Value |
| --- | --- |
| Status | Foundation Baseline (with explicit open decisions) |
| Last Updated | 2026-12-31 |

This document defines the **authoritative business rules** for GVYA. Any rule marked **PENDING CONFIRMATION** must be confirmed by the academy before being finalized in code.

---

## 1. Weekly Booking Limit (Max 3 Sessions per Academy Week)

- **Rule BR-001 (Confirmed):** A customer may hold at most **3 counted sessions per academy week**.
- **Rule BR-002 (Confirmed):** The academy week is computed in the academy's **configured IANA timezone** (`AcademyConfig.timezone`), **not** UTC and **not** the customer's device timezone.
- **Rule BR-003 (Confirmed):** The weekly limit must be enforced **transactionally inside PostgreSQL** so concurrent booking requests cannot exceed 3.
  - Enforcement mechanism: acquire a transaction-scoped PostgreSQL advisory lock `pg_advisory_xact_lock(hashtext(userId || ':' || academyWeekStartUtc))` before counting and inserting the booking.
- **Rule BR-004 (Pending Confirmation):** Which booking statuses count toward the 3-session weekly limit (default baseline: `CONFIRMED`, `ATTENDED`, `NO_SHOW`; `CANCELLED_BY_ACADEMY` does **not** count; `CANCELLED_BY_CUSTOMER` late vs early cancellation requires confirmation).
- **Rule BR-005 (Pending Confirmation):** Exact start of the academy week (e.g., Monday `00:00` local vs Sunday `00:00` local).

## 2. Capacity & Duplicate Booking Prevention

- **Rule BR-010 (Confirmed):** A session must never accept more active bookings (`CONFIRMED`, `ATTENDED`) than `ClassSession.capacity`.
- **Rule BR-011 (Confirmed):** Capacity is enforced transactionally inside PostgreSQL by locking the session row with `SELECT ... FOR UPDATE` before counting active bookings and inserting.
- **Rule BR-012 (Confirmed):** A customer must never have more than one active booking for the same `ClassSession`.
  - Enforced by a **partial unique index**: `UNIQUE (user_id, session_id) WHERE status IN ('CONFIRMED', 'ATTENDED')`.
- **Rule BR-013 (Confirmed):** Booking creation endpoints must support an `Idempotency-Key` header persisted in PostgreSQL to prevent duplicate bookings caused by client retries or network drops.

## 3. Payment & Booking State Separation

- **Rule BR-020 (Confirmed):** Payment state and booking state are **strictly separate**.
  - Payment lifecycle: `PaymentOrder`, `PaymentTransaction`, `PaymentWebhookEvent`, `Refund`.
  - Booking lifecycle: `Booking`.
- **Rule BR-021 (Confirmed):** Payments purchase/renew **Memberships** (not raw direct seats in the core model — confirm with academy if drop-in single-class payments are required).
- **Rule BR-022 (Confirmed):** Booking a session validates an active `UserMembership` (and available credits if the plan is credit-based). It never triggers a Razorpay charge inside the booking transaction.

## 4. Razorpay Payment Verification & Deduplication

- **Rule BR-030 (Confirmed):** All payment amounts are calculated **server-side** from `MembershipPlan` (stored in integer minor units, e.g., paise for INR). Client-supplied amounts are ignored.
- **Rule BR-031 (Confirmed):** Duplicate payment initiation retries are guarded by `Idempotency-Key` on `PaymentOrder` creation.
- **Rule BR-032 (Confirmed):** **Signed Razorpay webhooks** (`X-Razorpay-Signature`, HMAC-SHA256 verified over the **raw request body** with constant-time comparison) are the authoritative source for payment settlement and membership activation.
- **Rule BR-033 (Confirmed):** Every webhook event is deduplicated in PostgreSQL using a unique constraint on `providerEventId` (or deterministic event hash). Replayed webhooks return `200 OK` without mutating balances or memberships a second time.
- **Rule BR-034 (Confirmed):** Client-side checkout success callbacks may display a pending/verifying state or perform signature verification for UX feedback, but **must never** bypass idempotent webhook-equivalent state transitions or double-activate a membership.

## 5. Membership Validity, Cancellation & Credit Rules

- **Rule BR-040 (Confirmed):** A customer can only book a session if they have a `UserMembership` with `status = 'ACTIVE'` whose `[validFromUtc, validToUtc]` covers `ClassSession.startsAtUtc`.
- **Rule BR-041 (Confirmed):** Any membership credit deduction, restoration, expiration, or manual admin adjustment must be recorded as an immutable row in `MembershipCreditLedger` (append-only ledger; no silent counter overwrites).
- **Rule BR-042 (Confirmed):** Cancelling a booking changes `Booking.status` via explicit state transitions and records `cancelledAtUtc`, `cancelledByUserId`, and `cancellationReason`. It never hard-deletes booking records.
- **Rule BR-043 (Pending Confirmation):** Whether plans use finite credits, unlimited-with-weekly-cap, or both.
- **Rule BR-044 (Pending Confirmation):** Cancellation cutoff hours before session start and whether late cancellations forfeit a credit and/or still count toward the 3-session weekly quota.
- **Rule BR-045 (Pending Confirmation):** Whether unused credits expire with the membership or roll over on renewal.

## 6. Timestamps & Timezone Rules

- **Rule BR-050 (Confirmed):** All timestamps in PostgreSQL, API JSON payloads (ISO-8601 UTC `Z`), logs, and BullMQ jobs are stored and transmitted in **UTC**.
- **Rule BR-051 (Confirmed):** Academy scheduling rules, "same day", and "academy week" limits are evaluated exclusively using `AcademyConfig.timezone` (valid IANA timezone ID).
- **Rule BR-052 (Confirmed):** Clients may additionally format session times in the customer's local device timezone for display convenience, clearly showing the timezone label.

## 7. Role Separation & Access Control

- **Rule BR-060 (Confirmed):** Three distinct roles exist: `CUSTOMER`, `INSTRUCTOR`, `ADMIN`.
- **Rule BR-061 (Confirmed):** `CUSTOMER` can only read/manage their own profile, memberships, bookings, payments, notifications, and authorized live-class/storage resources.
- **Rule BR-062 (Confirmed):** `INSTRUCTOR` can only view sessions assigned to them and the confirmed attendee roster for those sessions (minimal PII — no payment details or other instructors' sessions).
- **Rule BR-063 (Confirmed):** `ADMIN` has operational access across the academy; sensitive mutations (role changes, manual membership/credit grants, booking overrides, academy config edits, refunds) **must** write an immutable `AuditEvent`.

## 8. Core State Machines

### 8.1 Booking State Machine

```mermaid
stateDiagram-v2
  [*] --> CONFIRMED: Transactional booking succeeds
  CONFIRMED --> CANCELLED_BY_CUSTOMER: Customer cancels
  CONFIRMED --> CANCELLED_BY_ACADEMY: Admin cancels session or booking
  CONFIRMED --> ATTENDED: Attendance marked present
  CONFIRMED --> NO_SHOW: Session ended without attendance
```

### 8.2 PaymentOrder State Machine

```mermaid
stateDiagram-v2
  [*] --> CREATED: Order created on Razorpay
  CREATED --> AUTHORIZED: Webhook payment.authorized
  CREATED --> CAPTURED: Webhook payment.captured
  AUTHORIZED --> CAPTURED: Webhook payment.captured
  CREATED --> FAILED: Webhook payment.failed
  AUTHORIZED --> FAILED: Webhook payment.failed
  CREATED --> EXPIRED: Reconciliation expiry
  CAPTURED --> PARTIALLY_REFUNDED: Refund processed (partial)
  CAPTURED --> REFUNDED: Refund processed (full)
  PARTIALLY_REFUNDED --> REFUNDED: Remaining amount refunded
```

### 8.3 UserMembership State Machine

```mermaid
stateDiagram-v2
  [*] --> PENDING_PAYMENT: Optional awaiting payment
  PENDING_PAYMENT --> ACTIVE: Payment CAPTURED webhook
  [*] --> ACTIVE: Admin manual grant (audited)
  ACTIVE --> EXPIRED: validToUtc passed
  ACTIVE --> CANCELLED: Refund/admin cancellation
  ACTIVE --> SUSPENDED: Admin suspension (audited)
  SUSPENDED --> ACTIVE: Admin reactivation (audited)
```

## 9. Unresolved Business Decisions

| ID | Topic | Question for GVYA | Architectural Default Until Confirmed |
| --- | --- | --- | --- |
| TBD-01 | Timezone & Week Start | Confirm IANA timezone (`Asia/Kolkata`?) and week start (`MONDAY 00:00` vs `SUNDAY 00:00`). | Stored in `AcademyConfig`; no hardcoded timezone in domain logic. |
| TBD-02 | Plan & Credit Model | Are memberships unlimited (capped at 3/week), fixed-credit packs, or both? Can drop-in single classes be purchased? | Schema supports optional `totalCredits` (null = unlimited within weekly cap). |
| TBD-03 | Pricing, Currency & Tax | Confirm currency (INR?), GST/tax handling, and invoice numbering requirements. | Store `amountMinor`, `currency`, and optional tax fields in integer minor units. |
| TBD-04 | Cancellation Cutoff | How many hours/minutes before start can a customer cancel free? Does a late cancel forfeit credit and/or weekly slot? | Configurable in `AcademyConfig`; policy branch gated on confirmation. |
| TBD-05 | Academy Cancellation | When GVYA cancels a session, is credit auto-restored and weekly slot freed? Any bonus credit or refund? | Free weekly slot (`CANCELLED_BY_ACADEMY` excluded from count); auto-restore policy TBD. |
| TBD-06 | Booking Windows | How many days ahead can customers book? Cutoff minutes before class start? | Configurable `bookingOpenDaysAhead`, `bookingCloseMinutesBefore`. |
| TBD-07 | Waitlist | Should full classes support a waitlist with auto-promotion? | Not in MVP schema until confirmed. |
| TBD-08 | Live Class Join Window | How many minutes before start can customers/instructors join Jitsi? Any grace period after end? Are recordings stored in S3? | Configurable `jitsiJoinOpenMinutesBefore`, `jitsiJoinCloseMinutesAfter`. |
| TBD-09 | Attendance & No-Show | Marked manually by instructor or auto-derived from Jitsi events? Penalty for no-shows? | Manual instructor endpoint prepared; automation/penalty TBD. |
| TBD-10 | Refund Policy | Full, partial, or pro-rated refunds? Who can trigger refunds? Impact on active membership? | Separate `Refund` table; auto-cancellation of membership on refund TBD. |
| TBD-11 | Admin Overrides | Can admins override the 3/week cap or capacity for VIP/special cases? | Flagged as audited admin-only action; disabled by default until confirmed. |
| TBD-12 | Compliance & Waivers | Required health waiver, age restrictions, terms acceptance, and data retention period? | Track consent timestamp/version on user profile once legal copy is provided. |
