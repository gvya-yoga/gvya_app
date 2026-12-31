# Database Design — GVYA Platform

| Field | Value |
| --- | --- |
| Engine | PostgreSQL 16+ |
| ORM | Prisma (with raw SQL migrations for partial indexes, CHECK constraints & advisory locks) |
| Status | Foundation / Logical Schema Specification |
| Last Updated | 2026-12-31 |

---

## 1. Design Conventions

- **Primary Keys:** UUID (`@id @default(uuid())`) for all entities.
- **Naming:** Tables in `snake_case` plural (e.g., `class_sessions`, `payment_orders`); columns in `snake_case`.
- **Timestamps:** Always `TIMESTAMPTZ` stored in **UTC** (`created_at`, `updated_at`, `starts_at_utc`, `ends_at_utc`, etc.).
- **Money:** Always integer **minor units** (`amount_minor`, e.g., paise for INR) + ISO-4217 `currency` (`CHAR(3)`). Never `FLOAT` or `DOUBLE`.
- **Soft Deletes / Immutability:** Financial ledgers, webhook events, credit ledger entries, bookings, and audit events are **never hard-deleted**.
- **Raw SQL Additions:** Prisma migrations must include PostgreSQL-specific guarantees that Prisma schema DSL does not express directly:
  - Partial unique index on active bookings
  - `CHECK` constraints (`capacity > 0`, `amount_minor >= 0`, `ends_at_utc > starts_at_utc`, etc.)
  - Transaction-scoped advisory locks via `$queryRaw`

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
  User ||--o{ DeviceToken : "registers"
  User ||--o{ UserMembership : "owns"
  User ||--o{ Booking : "makes"
  User ||--o{ PaymentOrder : "initiates"
  User ||--o{ ClassSession : "instructs"
  User ||--o{ NotificationLog : "receives"
  User ||--o{ AuditEvent : "acts"

  MembershipPlan ||--o{ UserMembership : "defines"
  MembershipPlan ||--o{ PaymentOrder : "quoted_in"

  UserMembership ||--o{ MembershipCreditLedger : "records"
  UserMembership ||--o{ Booking : "authorizes"
  UserMembership ||--o| PaymentOrder : "activated_by"

  ClassTemplate ||--o{ ClassSession : "schedules"
  ClassSession ||--o{ Booking : "contains"
  ClassSession ||--o| LiveRoom : "hosts"

  PaymentOrder ||--o{ PaymentTransaction : "settles"
  PaymentOrder ||--o{ Refund : "refunds"
  PaymentWebhookEvent }o--o| PaymentOrder : "references"

  StorageObject ||--o| ClassSession : "attaches_to"
```

## 3. Core Tables & Key Constraints

### 3.1 `academy_configs` (singleton row or versioned config)
| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `timezone` | VARCHAR(64) NOT NULL | IANA timezone (e.g., `Asia/Kolkata`, TBD-01) |
| `week_start_day` | VARCHAR(16) NOT NULL | `MONDAY`..`SUNDAY` (TBD-01) |
| `max_bookings_per_week` | INT NOT NULL DEFAULT 3 | `CHECK (max_bookings_per_week > 0)` |
| `booking_open_days_ahead` | INT NULL | TBD-06 |
| `booking_close_minutes_before` | INT NULL | TBD-06 |
| `cancel_free_cutoff_minutes` | INT NULL | TBD-04 |
| `jitsi_join_open_minutes_before` | INT NULL | TBD-08 |
| `jitsi_join_close_minutes_after` | INT NULL | TBD-08 |
| `updated_at` | TIMESTAMPTZ NOT NULL | |
| `updated_by_user_id` | UUID FK -> `users.id` | |

### 3.2 `users`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | Internal canonical user ID |
| `external_auth_id` | VARCHAR(128) UNIQUE NOT NULL | Firebase Auth UID / OIDC `sub` |
| `email` | VARCHAR(255) UNIQUE NULL | Lowercased |
| `phone` | VARCHAR(32) NULL | E.164 format |
| `full_name` | VARCHAR(200) NOT NULL | |
| `role` | ENUM(`CUSTOMER`,`INSTRUCTOR`,`ADMIN`) NOT NULL | Authoritative RBAC role |
| `status` | ENUM(`ACTIVE`,`SUSPENDED`,`DELETED`) NOT NULL | |
| `preferred_display_timezone` | VARCHAR(64) NULL | Display only; never affects rules |
| `created_at` / `updated_at` | TIMESTAMPTZ NOT NULL | |

### 3.3 `device_tokens`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `user_id` | UUID FK -> `users.id` NOT NULL | Indexed |
| `fcm_token` | TEXT UNIQUE NOT NULL | Pruned on FCM invalid-token error |
| `platform` | ENUM(`ANDROID`,`IOS`,`WEB`) NOT NULL | |
| `last_seen_at` | TIMESTAMPTZ NOT NULL | |

### 3.4 `membership_plans`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `code` | VARCHAR(64) UNIQUE NOT NULL | |
| `name` | VARCHAR(150) NOT NULL | |
| `description` | TEXT NULL | |
| `duration_days` | INT NOT NULL | `CHECK (duration_days > 0)` |
| `total_credits` | INT NULL | `NULL` = unlimited within weekly cap (TBD-02) |
| `price_minor` | INT NOT NULL | Integer minor units (`CHECK (price_minor >= 0)`) |
| `currency` | CHAR(3) NOT NULL | e.g., `INR` (TBD-03) |
| `is_active` | BOOLEAN NOT NULL DEFAULT true | |
| `created_at` / `updated_at` | TIMESTAMPTZ NOT NULL | |

### 3.5 `user_memberships`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `user_id` | UUID FK -> `users.id` NOT NULL | Index `(user_id, status, valid_to_utc)` |
| `plan_id` | UUID FK -> `membership_plans.id` NOT NULL | |
| `source_payment_order_id` | UUID FK -> `payment_orders.id` UNIQUE NULL | Ensures one payment order activates at most one membership |
| `status` | ENUM(`PENDING_PAYMENT`,`ACTIVE`,`SUSPENDED`,`EXPIRED`,`CANCELLED`) NOT NULL | |
| `valid_from_utc` | TIMESTAMPTZ NOT NULL | |
| `valid_to_utc` | TIMESTAMPTZ NOT NULL | `CHECK (valid_to_utc > valid_from_utc)` |
| `created_at` / `updated_at` | TIMESTAMPTZ NOT NULL | |

### 3.6 `membership_credit_ledger` (Append-Only)
| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `user_membership_id` | UUID FK -> `user_memberships.id` NOT NULL | Indexed |
| `booking_id` | UUID FK -> `bookings.id` NULL | Linked when booking/cancel adjusts credits |
| `delta` | INT NOT NULL | Positive = grant/restore, Negative = consume/expire |
| `reason` | ENUM(`PLAN_GRANT`,`BOOKING_DEBIT`,`CANCEL_RESTORE`,`EXPIRED`,`ADMIN_ADJUSTMENT`) NOT NULL | |
| `note` | TEXT NULL | Required for `ADMIN_ADJUSTMENT` |
| `created_by_user_id` | UUID FK -> `users.id` NULL | |
| `created_at` | TIMESTAMPTZ NOT NULL | |

### 3.7 `class_templates` & `class_sessions`
**`class_templates`:** `id`, `title`, `description`, `level`, `default_duration_minutes`, `default_capacity`, `is_active`, `created_at`, `updated_at`.

**`class_sessions`:**
| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `template_id` | UUID FK -> `class_templates.id` NOT NULL | |
| `instructor_id` | UUID FK -> `users.id` NOT NULL | Must have role `INSTRUCTOR` or `ADMIN` |
| `starts_at_utc` | TIMESTAMPTZ NOT NULL | Indexed |
| `ends_at_utc` | TIMESTAMPTZ NOT NULL | `CHECK (ends_at_utc > starts_at_utc)` |
| `capacity` | INT NOT NULL | `CHECK (capacity > 0)` |
| `status` | ENUM(`DRAFT`,`PUBLISHED`,`CANCELLED`) NOT NULL | Index `(status, starts_at_utc)` |
| `cancellation_reason` | TEXT NULL | |
| `created_at` / `updated_at` | TIMESTAMPTZ NOT NULL | |

### 3.8 `bookings`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `user_id` | UUID FK -> `users.id` NOT NULL | |
| `session_id` | UUID FK -> `class_sessions.id` NOT NULL | |
| `user_membership_id` | UUID FK -> `user_memberships.id` NOT NULL | |
| `status` | ENUM(`CONFIRMED`,`CANCELLED_BY_CUSTOMER`,`CANCELLED_BY_ACADEMY`,`ATTENDED`,`NO_SHOW`) NOT NULL | |
| `academy_week_start_utc` | TIMESTAMPTZ NOT NULL | Computed via `AcademyConfig.timezone`; index `(user_id, academy_week_start_utc, status)` |
| `booked_at_utc` | TIMESTAMPTZ NOT NULL | |
| `cancelled_at_utc` | TIMESTAMPTZ NULL | |
| `cancelled_by_user_id` | UUID FK -> `users.id` NULL | |
| `cancellation_reason` | TEXT NULL | |
| `is_counted_toward_weekly_limit` | BOOLEAN NOT NULL DEFAULT true | Audit snapshot of rule evaluation |
| `created_at` / `updated_at` | TIMESTAMPTZ NOT NULL | |

**Required Partial Unique Index (Raw SQL Migration):**
```sql
CREATE UNIQUE INDEX uq_bookings_active_user_session
  ON bookings (user_id, session_id)
  WHERE status IN ('CONFIRMED', 'ATTENDED');
```

### 3.9 `live_rooms`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | UUID PK | |
| `session_id` | UUID FK -> `class_sessions.id` UNIQUE NOT NULL | One room per session |
| `room_slug` | VARCHAR(128) UNIQUE NOT NULL | Unguessable server-generated identifier |
| `status` | ENUM(`SCHEDULED`,`OPEN`,`CLOSED`) NOT NULL | |
| `created_at` / `updated_at` | TIMESTAMPTZ NOT NULL | |

### 3.10 Payment Tables (Separated from Bookings)

**`payment_orders`:**
- `id` (UUID PK), `user_id` (FK), `plan_id` (FK)
- `razorpay_order_id` (`VARCHAR(128) UNIQUE NOT NULL`)
- `amount_minor` (`INT NOT NULL`, `CHECK >= 0`), `currency` (`CHAR(3) NOT NULL`)
- `status` (`ENUM('CREATED','AUTHORIZED','CAPTURED','FAILED','EXPIRED','PARTIALLY_REFUNDED','REFUNDED')`)
- `idempotency_key` (`VARCHAR(128) UNIQUE NOT NULL`)
- `receipt` (`VARCHAR(64) UNIQUE NOT NULL`)
- `created_at`, `updated_at`

**`payment_transactions`:**
- `id` (UUID PK), `payment_order_id` (FK)
- `razorpay_payment_id` (`VARCHAR(128) UNIQUE NOT NULL`)
- `amount_minor` (`INT NOT NULL`), `currency` (`CHAR(3) NOT NULL`)
- `method` (`VARCHAR(64) NULL`), `status` (`VARCHAR(64) NOT NULL`)
- `error_code` (`VARCHAR(128) NULL`), `error_description` (`TEXT NULL`)
- `captured_at_utc` (`TIMESTAMPTZ NULL`), `created_at`

**`payment_webhook_events` (Immutable Log & Deduplication):**
- `id` (UUID PK)
- `provider_event_id` (`VARCHAR(128) UNIQUE NOT NULL`) — Razorpay event ID or deterministic payload hash
- `event_type` (`VARCHAR(128) NOT NULL`)
- `signature_verified` (`BOOLEAN NOT NULL`)
- `payload_json` (`JSONB NOT NULL`) — redacted of any sensitive headers
- `processing_status` (`ENUM('RECEIVED','PROCESSED','IGNORED','FAILED')`)
- `payment_order_id` (`UUID FK NULL`)
- `error_message` (`TEXT NULL`)
- `received_at_utc`, `processed_at_utc`

**`refunds`:**
- `id` (UUID PK), `payment_order_id` (FK)
- `razorpay_refund_id` (`VARCHAR(128) UNIQUE NULL`)
- `amount_minor` (`INT NOT NULL`, `CHECK > 0`), `currency` (`CHAR(3) NOT NULL`)
- `status` (`ENUM('REQUESTED','PROCESSED','FAILED')`)
- `reason` (`TEXT NOT NULL`), `requested_by_user_id` (`UUID FK NOT NULL`)
- `created_at`, `updated_at`

### 3.11 Supporting Tables
- **`idempotency_keys`:** `id`, `scope`, `key`, `user_id`, `request_hash`, `response_status`, `response_body_json`, `expires_at_utc`, `created_at`. `UNIQUE (scope, key, user_id)`.
- **`notification_logs`:** `id`, `user_id`, `channel` (`FCM`), `template_key`, `status` (`QUEUED`,`SENT`,`FAILED`), `error_message`, `sent_at_utc`, `created_at`.
- **`storage_objects`:** `id`, `bucket`, `object_key` (`UNIQUE`), `content_type`, `size_bytes`, `visibility` (`PRIVATE`), `owner_user_id`, `session_id` (nullable), `created_at`.
- **`audit_events` (Append-Only):** `id`, `actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `metadata_json`, `request_id`, `ip_address`, `created_at_utc`.

## 4. Concurrency & Locking Strategy

| Contention Scenario | Mechanism | Guarantee |
| --- | --- | --- |
| User submits 5 concurrent bookings in the same week | `pg_advisory_xact_lock(hashtext(userId || ':' || weekStartUtc))` | Serialized per `(user, academyWeek)` → max 3 strictly holds |
| 10 users compete for the last seat | `SELECT id, capacity, status, starts_at_utc FROM class_sessions WHERE id = $1 FOR UPDATE` | Serialized per session → never exceeds `capacity` |
| Same user double-clicks "Book" | Partial unique index `uq_bookings_active_user_session` + `idempotency_keys` | Exactly 1 active booking |
| Razorpay retries the same webhook 3 times | `UNIQUE (provider_event_id)` on `payment_webhook_events` + `UNIQUE (source_payment_order_id)` on `user_memberships` | Exactly-once membership activation |
| Two admins adjust credits simultaneously | Append-only `membership_credit_ledger` + lock parent `user_memberships` row `FOR UPDATE` before checking balance | Accurate running balance |

**Deadlock Prevention:** When a transaction locks multiple resources, always acquire locks in canonical order:
1. User/week advisory lock
2. `class_sessions` row (`FOR UPDATE`)
3. `user_memberships` row (`FOR UPDATE`)
