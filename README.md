# GVYA — Guinness Vijay Yoga Academy Platform

Monorepo for the Guinness Vijay Yoga Academy (GVYA) commercial platform.

> **Status:** Architecture and technical foundation phase. Application features and UI screens have **not** been implemented yet.

## Repository Structure

```text
gvya_app/
├── apps/
│   ├── customer-app/       # Flutter client (Android, iOS, Web)
│   └── admin-crm/          # Next.js + TypeScript admin & operations CRM
├── services/
│   └── api/                # NestJS + TypeScript modular monolith backend
├── packages/
│   └── shared-types/       # Shared API contract types & enums (TS)
├── docs/                   # Architecture, domain, database, API, security & test docs
├── infrastructure/         # Local dev infrastructure (Docker Compose: Postgres, Redis, MinIO)
├── GEMINI.md               # Permanent engineering, architecture, security & testing rules
├── .env.example            # Environment variable template (no real secrets)
└── package.json            # Monorepo root (npm workspaces)
```

## Core Architecture

- **Backend:** NestJS modular monolith (`services/api`)
- **Authoritative Database:** PostgreSQL with Prisma ORM (all bookings, capacity, weekly limits, credits, and payment state transitions are transactional)
- **Background Jobs:** Redis + BullMQ (reminders, webhook retries, reconciliation, expiry jobs)
- **Authentication:** Firebase Auth / OIDC with server-side token verification and RBAC (`CUSTOMER`, `INSTRUCTOR`, `ADMIN`)
- **Payments:** Razorpay with signed webhook verification and strict separation between payment state and booking state
- **Live Classes:** Jitsi with short-lived, server-issued JWT room tokens
- **Notifications:** Firebase Cloud Messaging (FCM)
- **Storage:** Private S3-compatible object storage accessed via short-lived pre-signed URLs
- **Testing:** Jest (unit & integration) + Playwright (E2E)

## Documentation Index

| Document | Purpose |
| --- | --- |
| [GEMINI.md](./GEMINI.md) | Permanent project rules for architecture, coding, security, and testing |
| [docs/PRD.md](./docs/PRD.md) | Product requirements, personas, scope, and unresolved business decisions |
| [docs/SYSTEM_ARCHITECTURE.md](./docs/SYSTEM_ARCHITECTURE.md) | Modular monolith design, C4 context, auth flow, and integration boundaries |
| [docs/DATABASE_DESIGN.md](./docs/DATABASE_DESIGN.md) | PostgreSQL entities, relationships, constraints, and locking strategy |
| [docs/API_SPECIFICATION.md](./docs/API_SPECIFICATION.md) | API modules, REST conventions, endpoint surface, and webhook contracts |
| [docs/BUSINESS_RULES.md](./docs/BUSINESS_RULES.md) | Authoritative business invariants, state machines, and open policy questions |
| [docs/SECURITY.md](./docs/SECURITY.md) | Auth/RBAC, webhook verification, secrets, privacy, and storage security |
| [docs/TEST_STRATEGY.md](./docs/TEST_STRATEGY.md) | Testing pyramid, concurrency tests, webhook tests, Jest & Playwright plans |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Environments, CI/CD pipeline, migrations, backups, and runbooks |

## Local Development Prerequisites

- Node.js >= 22 LTS and npm >= 10
- Flutter SDK (stable) and Dart SDK (for `apps/customer-app`)
- Docker Engine + Docker Compose (for local PostgreSQL, Redis, and MinIO)
- Java JDK (for Android builds, when implementing mobile)

See [infrastructure/README.md](./infrastructure/README.md) for local services setup.
