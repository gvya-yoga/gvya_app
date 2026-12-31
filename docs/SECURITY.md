# Security Architecture — GVYA Platform

| Field | Value |
| --- | --- |
| Status | Foundation Baseline |
| Last Updated | 2026-12-31 |

---

## 1. Core Security Principles

1. **Zero-Trust Clients:** Neither Flutter (`apps/customer-app`) nor Next.js (`apps/admin-crm`) is trusted for roles, pricing, membership validity, weekly quotas, capacity, or timestamps.
2. **Defense in Depth:** Enforce invariants in application services **and** in PostgreSQL (unique partial indexes, CHECK constraints, foreign keys, advisory locks).
3. **Least Privilege & Deny by Default:** Every API route requires authentication and explicit role authorization unless explicitly marked `@Public()`.
4. **No Secrets in Code or Clients:** Production secrets live exclusively in a secrets manager / runtime environment injection.

## 2. Authentication & Session Security

- **Identity Provider:** Firebase Auth / OIDC.
- **Server Verification:** `services/api` verifies every Bearer ID token signature, issuer (`iss`), audience (`aud`), and expiration (`exp`) using Firebase Admin SDK / OIDC JWKS.
- **Revocation / Account Suspension:** Check `User.status === 'ACTIVE'` in PostgreSQL on authenticated requests so suspended accounts lose access immediately.
- **Role Authority:** Roles (`CUSTOMER`, `INSTRUCTOR`, `ADMIN`) are stored and enforced from PostgreSQL. Self-registration always assigns `CUSTOMER`.
- **No Sensitive Tokens in URLs:** Never pass Firebase ID tokens, Jitsi JWTs, or API keys in query strings (except where unavoidable for short-lived S3 pre-signed URLs).

## 3. Authorization (RBAC + Ownership)

| Resource | `CUSTOMER` | `INSTRUCTOR` | `ADMIN` |
| --- | --- | --- | --- |
| Own profile & device tokens | Read/Write | Read/Write | Read/Write |
| Other users' profiles / PII | Denied | Minimal attendee roster for **own** sessions only | Read/Write (audited) |
| Academy config | Read public-safe subset | Read public-safe subset | Read/Write (audited) |
| Membership plans | Read active | Read active | Read/Write (audited) |
| Bookings | Own only | View attendees of **own** sessions; mark attendance | All (audited overrides) |
| Payments & refunds | Own orders/history | Denied | All (audited refunds) |
| Webhook logs | Denied | Denied | Read only |
| Live class JWT | Booked + within window | Assigned + within window (moderator) | Moderator |
| Private S3 objects | Entitled assets via pre-signed URL | Assigned class assets | All (audited upload/delete) |
| Audit events | Denied | Denied | Read only (append-only) |

## 4. Razorpay & Webhook Security

- **Raw Body Verification:** Enable raw body preservation specifically on `POST /api/v1/webhooks/razorpay` so HMAC-SHA256 is computed over the exact byte payload sent by Razorpay.
- **Constant-Time Comparison:** Use `crypto.timingSafeEqual` when comparing expected vs received `X-Razorpay-Signature`.
- **No Trust in Client Payment Fields:** `amountMinor` and `currency` are derived solely from `MembershipPlan` in PostgreSQL.
- **Webhook Idempotency:** Deduplicate via `UNIQUE (provider_event_id)` in `payment_webhook_events` to prevent replay attacks and double activation.
- **Never Log Secrets:** Redact `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `Authorization` headers in all logs.

## 5. Jitsi Live Class Security

- Room slugs are unguessable server-generated identifiers (never predictable sequential IDs).
- Rooms require a **short-lived JWT** signed by `services/api` (`JITSI_JWT_SECRET` / RS256 key).
- Tokens carry explicit claims: `room`, `sub`, `moderator` (`true` only for assigned `INSTRUCTOR`/`ADMIN`), `nbf` (not before join window), `exp` (short TTL).
- Lobby/guest access must be disabled on the Jitsi deployment configuration for private academy classes.

## 6. Private Object Storage (S3-Compatible)

- All buckets are **strictly private** (`Block Public Access` enabled, encryption at rest enabled).
- Clients never receive permanent S3 credentials or public URLs.
- Pre-signed upload URLs enforce allowed MIME types, max file size, and generated object keys (never trust client-supplied file paths to prevent path traversal).
- Pre-signed download URLs use short TTL (default 300 seconds) and are issued only after server-side entitlement checks.

## 7. API & Infrastructure Hardening

- **Input Validation:** Global NestJS `ValidationPipe` with `whitelist: true`, `forbidNonWhitelisted: true`, and `transform: true`.
- **SQL Injection:** Parameterized queries via Prisma ORM; any `$queryRaw` must use tagged template literals (never string interpolation).
- **CORS:** Explicit allowlist via `CORS_ALLOWED_ORIGINS` (never `*` with credentials).
- **Security Headers:** Apply `helmet` on API and strict CSP/security headers on Next.js Admin CRM.
- **Rate Limiting:** Redis-backed throttling on auth, booking, payment order creation, and public endpoints.
- **Audit Logging:** All sensitive `ADMIN` and `INSTRUCTOR` actions append to `audit_events`.
- **Dependency Hygiene:** Lockfiles committed, automated vulnerability scanning (`npm audit` / Dependabot) in CI.

## 8. Secrets Management

- Local development uses `.env` (gitignored); only `.env.example` with placeholder values is committed.
- Staging/Production use cloud secrets manager / IAM workload identity.
- Rotate immediately if any key (`RAZORPAY_*`, `JITSI_*`, `S3_*`, Firebase Admin key) is accidentally exposed.

## 9. Privacy & Data Protection Checklist (To Finalize With GVYA Legal)

- Define data retention policy for deleted accounts vs financial/tax records (financial ledgers must typically be retained per local law).
- Document user consent flow for Terms of Service, Privacy Policy, and Yoga Health/Medical Waiver (TBD-12).
- Minimize PII returned to instructors and logged in application telemetry.
