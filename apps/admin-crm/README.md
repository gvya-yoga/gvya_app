# GVYA Admin CRM (`apps/admin-crm`)

Next.js App Router + TypeScript (strict) + Tailwind CSS + Firebase Authentication portal for Guinness Vijay Yoga Academy administrators and instructors.

## Setup

```bash
cd apps/admin-crm
cp .env.example .env.local
# Populate public Firebase Web SDK values (never put backend secrets here)
npm install
npm run dev
```

Default URL: `http://localhost:3001` (ensure `CORS_ALLOWED_ORIGINS` on `services/api` includes `http://localhost:3001`).

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start dev server on port 3001 |
| `npm run typecheck` | Run TypeScript strict check |
| `npm run lint` | Run ESLint with `--max-warnings 0` |
| `npm test` | Run Vitest component & client unit tests |
| `npm run build` | Build production Next.js bundle |

## Implemented Pages

- `/login` — Firebase Auth sign-in with backend `/users/me` role verification
- `/` — Operations Dashboard (real PostgreSQL KPIs, alerts, attendance, memberships, activity)
- `/customers` & `/customers/[id]` — Directory, search/filter, profile edit, suspend/reactivate, booking & attendance history
- `/instructors` — Faculty directory, profile create/edit, specialties, active/inactive toggle, assigned session view
- `/sessions` — Directory + Day/Week/Month calendar, template creation, scheduling, impact preview before edit/cancel, publish/unpublish
- `/bookings` — Booking directory, filters, audited admin cancellation
- `/attendance` — Session roster (`PRESENT`, `LATE`, `EXCUSED`, `ABSENT`) + history with authoritative source
- `/memberships` — Plan management, customer membership directory, manual grant, immutable credit ledger & adjustments
- `/live-classes` — 8x8 JaaS provider readiness status, online rooms, participants & recording metadata
- `/announcements` — Draft/schedule/publish/unpublish (honestly queues `notification_logs` without claiming push delivery)
- `/payments` — Explicitly deferred (Razorpay Phase 6 not yet implemented; zero fake records)
- `/audit-logs` — Append-only audit log explorer
- `/settings` — Academy name, timezone, week start, weekly cap, and optional TBD policy windows

## Security Model

- Browser roles are never trusted; every protected API route verifies the Firebase ID token and authoritative PostgreSQL role in `services/api`.
- No direct PostgreSQL, Redis, or S3 access from Next.js.
- Only `NEXT_PUBLIC_*` client configuration variables are allowed in `apps/admin-crm`.
