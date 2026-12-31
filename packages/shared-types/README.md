# GVYA Shared Types (`packages/shared-types`)

Shared TypeScript contracts (enums, DTO interfaces, error codes, and OpenAPI-derived types) shared between `services/api` and `apps/admin-crm`.

> **Status:** Package manifest reserved during architecture foundation phase. No generated types or source code yet.

## Rules

- Must contain **zero** runtime secrets, framework-specific code (no NestJS/Next.js/Prisma imports), or database entities.
- Only pure TypeScript types, enums, and API contract definitions belong here.
- For `apps/customer-app` (Flutter/Dart), Dart models will be generated from the `services/api` OpenAPI specification to keep cross-language contracts in sync.
