# Architecture & System Design — Niramaya Care Hospital OS

**Multi-hospital revision** · See [hospital registration, isolation, audit and Windows setup](HOSPITALS.md). The earlier single-hospital setup applies to the legacy workspace. New owners use verified hospital registration.

## 1. Architectural Style: Modular Monolith

We use an **npm workspaces monorepo** structured as a **Modular Monolith** with strict domain boundaries and event-driven cross-module communication via a **Transactional Outbox**.

```mermaid
flowchart TB
  subgraph Client["Clients (Browser / PWA / Waiting-Room TV)"]
    WEB["Next.js App Router (TypeScript + Tailwind + TanStack Query)"]
    TV["Public Queue Display (Token Only)"]
  end

  subgraph Edge["API & Real-Time Layer (NestJS)"]
    REST["REST API + OpenAPI (/api/v1)"]
    WS["Socket.IO Gateway (Auth + Room RBAC)"]
    GUARDS["JWT + Permission + Ownership Guards"]
    OUTBOX_WORKER["Outbox Dispatcher"]
  end

  subgraph Domains["Domain Modules"]
    AUTH["Auth / RBAC / Audit"]
    CLINICAL["Patients / Appointments / Queue / Consultations / Prescriptions"]
    DIAG["Laboratory / Radiology"]
    INPAT["Wards / Beds / Admissions / MAR / Nursing"]
    OPS["Pharmacy / Inventory / Equipment / Extended Ops"]
    FIN["Billing / Payments / Refunds / Expenses"]
    HR["Employees / Shifts / QR Attendance / Leaves / Tasks / Payroll"]
    NOTIF["Notifications + Adapter Boundaries"]
    PUBLIC["Public Catalog / Packages / FAQs / Testimonials / Ambulance"]
  end

  subgraph Infra["Persistence & Infrastructure"]
    PG[("PostgreSQL (Prisma ORM)")]
    REDIS[("Redis + BullMQ (Prod/Docker)")]
    S3[("S3 / MinIO Document Storage")]
  end

  WEB --> REST
  WEB --> WS
  TV --> REST
  TV --> WS
  REST --> GUARDS --> Domains
  Domains --> PG
  Domains --> S3
  Domains --> OUTBOX_WORKER
  OUTBOX_WORKER --> PG
  OUTBOX_WORKER --> WS
  OUTBOX_WORKER --> NOTIF
  NOTIF --> REDIS
```

## 2. Repository Structure

```text
hospital-web/
├── apps/
│   ├── api/                 # NestJS Modular Monolith + Prisma + Socket.IO
│   │   ├── prisma/          # schema.prisma, migrations/, seed.ts
│   │   └── src/
│   │       ├── common/      # guards, decorators, filters, interceptors, money, crypto
│   │       ├── config/      # typed env validation
│   │       ├── database/    # PrismaService, transaction helpers
│   │       ├── outbox/      # Transactional outbox writer & dispatcher
│   │       ├── realtime/    # Authenticated Socket.IO gateway & room manager
│   │       └── modules/     # One folder per bounded context
│   └── web/                 # Next.js 15 App Router + Tailwind + TanStack Query
│       └── src/
│           ├── app/         # Public site, auth, /queue-display, /dashboard/*
│           ├── components/  # Design system primitives, charts, layout shells
│           ├── lib/         # API client, socket client, i18n (EN/HI), auth store
│           └── features/    # Role workspaces, consultation desk, floor map, QR
├── packages/
│   └── shared/              # Roles, permissions, event names, Zod schemas, types
├── docs/                    # Architecture, ERD, RBAC, Events, Security, Ops
├── docker-compose.yml       # PostgreSQL, Redis, MinIO, api, web
└── .env.example
```

## 3. Workspace Switching for Chief Doctor / Owner

A single `User` row with role `CHIEF_DOCTOR_OWNER` holds permissions spanning both clinical and management domains. The frontend exposes a zero-logout **Workspace Switcher** persisted in client state/URL segment (`/dashboard/clinical` ↔ `/dashboard/management`), while the backend enforces the exact permission set on every request regardless of which UI workspace is active.

## 4. Transactional Outbox & Reliable Real-Time Sync

Every critical state mutation (e.g., patient check-in, token advance, prescription approval, lab verification, bed admission, payment capture, attendance punch) executes inside a single `prisma.$transaction`:
1. Apply domain state change (with uniqueness/version checks to prevent race conditions).
2. Insert an immutable `AuditLog` record when required.
3. Insert an `OutboxEvent` row with deterministic `dedupeKey`, `eventName`, `targetRooms`, and sanitized `payload` (no PHI in public rooms!).
4. After commit, the `OutboxDispatcher` emits events over Socket.IO, records `publishedAt`, and handles retry/back-off if disconnected. Clients dedupe by `eventId` and re-fetch authoritative state from REST on Socket.IO reconnect.

## 5. Threat Model Summary

| Threat | Mitigation |
|---|---|
| Horizontal privilege escalation (Patient A viewing Patient B) | Server-side ownership checks against `patientId` & verified `PatientFamilyLink` |
| Vertical privilege escalation (Staff calling owner APIs) | Global `JwtAuthGuard` + `PermissionsGuard` driven by DB-seeded permissions |
| Attendance QR replay / sharing | Short-lived (30s) HMAC-SHA256 signed challenge bound to station ID + single-use nonce tracking + shift validation + manual fraud flags |
| Double bed allocation under concurrency | `Serializable`/atomic conditional `UPDATE` checking `status = 'AVAILABLE'` inside a transaction |
| Negative pharmacy stock / duplicate dispense | Conditional atomic stock decrement (`quantity >= requested`) + unique prescription dispense check |
| Duplicate payment / spoofed frontend payment success | Integer minor units (`paise`), `idempotencyKey` unique constraint, server-side HMAC webhook verification |
| PHI leak on waiting-room TV or QR codes | Public socket room emits `{ tokenNumber, status, doctorId, departmentName }` only; QR encodes signed opaque ref |
| Unintended clinical automation | AI draft & clinical alert adapters explicitly labeled `DRAFT` / `NOT_VERIFIED`; clinician sign-off required before persistence as approved |
| XSS / SQLi / CSRF / Brute force | Strict validation pipes, parameterized Prisma queries, Helmet CSP, CORS allowlist, NestJS Throttler rate limiting, hashed refresh tokens |

## 6. Scaling Path (Future Multi-Branch)

Because core tables already avoid hardcoded global singletons and business logic lives in domain services, adding a `hospitalId` tenant discriminator later is isolated to Prisma models, auth context, and Socket.IO room prefixes (`org:{id}:...`).
