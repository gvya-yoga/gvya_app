# GVYA Customer App (`apps/customer-app`)

**Technology:** Flutter (Android, iOS, Web)

> **Status:** Directory reserved during architecture foundation phase. No Flutter project scaffold or UI screens have been created yet.

## Planned Scope

- Authentication via Firebase Auth / OIDC
- Browse published class schedule (converted from UTC to user's display timezone alongside academy timezone context)
- Membership plans, Razorpay checkout initiation, and membership status/credits view
- Class booking, cancellation, and weekly quota status (max 3 sessions per academy week)
- Live class launch via Jitsi using short-lived server-issued room JWT
- Push notifications via Firebase Cloud Messaging (FCM)
- Access to private class materials/recordings via short-lived pre-signed URLs

## Architectural Rules

- Never trust client-side calculations for booking limits, capacity, membership validity, credits, or prices.
- Never embed Razorpay secret keys, Jitsi JWT secrets, or S3 credentials in client code or bundles.
- Treat `services/api` as the single source of truth for all state changes.
- See [../../GEMINI.md](../../GEMINI.md) and [../../docs/SYSTEM_ARCHITECTURE.md](../../docs/SYSTEM_ARCHITECTURE.md).
