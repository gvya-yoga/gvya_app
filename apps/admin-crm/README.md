# GVYA Admin CRM (`apps/admin-crm`)

**Technology:** Next.js + TypeScript

> **Status:** Directory reserved during architecture foundation phase. No Next.js application scaffold or UI screens have been created yet.

## Planned Scope

- Role-gated web portal for `ADMIN` and `INSTRUCTOR` users (strict RBAC enforced by `services/api`)
- Admin operations:
  - Membership plan & pricing configuration
  - Academy timezone, week-start boundary, and policy settings
  - Class template & scheduled session management (instructor assignment, capacity)
  - Customer directory, membership grants/adjustments (audited), and booking overrides
  - Payment order, Razorpay webhook event, and refund audit log viewer
  - Notification broadcasts & operational reporting
- Instructor operations:
  - View assigned sessions and confirmed attendee rosters (scoped to own sessions)
  - Start/manage Jitsi live sessions with server-issued moderator JWT
  - Record attendance (subject to academy policy)

## Architectural Rules

- Admin CRM is a client of `services/api`; it must never connect directly to PostgreSQL or Redis.
- All authorization is enforced server-side in `services/api`; UI hiding is never a security boundary.
- End-to-end tests will use Playwright against a running staging/test stack.
- See [../../GEMINI.md](../../GEMINI.md) and [../../docs/SYSTEM_ARCHITECTURE.md](../../docs/SYSTEM_ARCHITECTURE.md).
