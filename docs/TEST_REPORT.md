# Test Execution & Verification Report

**Date:** 2026-12-20  
**Project:** Niramaya Care Hospital OS (`hospital-web`)

## Current verification

The installed workspace built and ran successfully. The older disk-space failure below is historical.

| Check | Result | Evidence |
|---|---|---|
| Original PostgreSQL 16 | Verified, initially stopped | Located the existing cluster on D: and started it on 127.0.0.1 port 5435 with read-only transactions. Prisma reported one migration and an up-to-date schema. Aggregate counts were 13 users, 5 patients, 5 appointments and 1 invoice. The cluster was shut down cleanly afterward. |
| Data isolation | Pass | No migration, seed or application writes ran on the original database. A separate temporary cluster on 55436 received a fresh test database, migration and synthetic seed for each final run. |
| API and web | Pass | NestJS ran on 4100. Next.js 15.5.31 served the production build on 3000. The build generated 13 static pages and listed 12 route entries including the dynamic consultation page and built-in not-found page. |
| Compilation | Pass | Shared, API and web builds succeeded. All three TypeScript checks passed. |
| Unit tests | Pass | 12 Jest API tests and 4 Node web client tests. The previous web test command was a placeholder. |
| HTTP and Socket.IO | Pass | 185 HTTP checks including successful requests for 77 of 77 OpenAPI operations. The suite compares successful method and path pairs against the running server's Swagger document. Anonymous socket events were checked for allowed payload fields. |
| Chrome | Pass | Public home, tracker, waiting room, booking page, all 11 role logins, owner workspace switching and shortcuts, staff navigation, consultation autosave and reload, patient portal at 390 px. No uncaught page exceptions or HTTP error responses observed in these paths. |
| Local timing sample | Pass for this sample | Read p95 was 43.3 ms over 40 sequential authenticated appointment and statistics requests. The maximum from starting an HTTP mutation to receiving the queue event was 59.3 ms across ten local transitions. This includes pre-commit work. No production load simulation was performed. |

### Regression coverage and fixes

- Added permission and ownership checks for diagnostic lists, ward data, visits, consultations, vitals, invoices, consent and leave. Reduced exposed employee data and filtered public queue events. Socket room unions avoid sending one event repeatedly to a client in overlapping rooms.
- Tested concurrent refresh, payment, appointment, check-in and bed requests. Added transaction locks and conditional updates to protect state changes. Verified duplicate dispensing, stock rollback, repeat discharge, repeat MAR administration and QR replay rejection.
- Tested draft saving, clinician review, prescription routing, sample collection, report release and post-completion edits. Verified the local payment callback against a signature over the raw request body.
- Checked manual attendance corrections, payroll transitions, tasks and notification ownership. The tests create synthetic payroll, medication schedule and notification fixtures directly because corresponding creation flows are absent from the API.
- Added browser regression checks for specialist landing pages, owner switching, draft persistence and mobile layout. Cleared cached query data on account changes.

### Reproduction and limitations

See the [README](../README.md) for Windows prerequisites and commands. The [runner](../tests/run.ps1) launches [API and socket checks](../tests/e2e.mjs) followed by [Chrome checks](../tests/browser.mjs). The local test servers stop on completion. Temporary synthetic databases remain available for inspection.

The [requirements review](FEATURE_MATRIX.md) lists missing workflows and unverified behavior. Route coverage does not certify clinical safety, complete role isolation, WCAG conformity, production load capacity or live vendor interoperability.

## Historical report before dependencies were installed

## 1. Environment Check

| Tool / Resource | Status | Detail |
|---|---|---|
| Node.js | Available | `v24.19.0` |
| npm | Available | `11.17.0` |
| Docker CLI | Available | `29.6.2` (daemon unreachable inside sandbox) |
| PostgreSQL CLI (`psql`) | Not found | Not installed on PATH |
| Free Disk Space (`C:`) | **Blocker** | `~768 MB` free (`805,851,136 bytes`) after cleaning partial `node_modules` |

## 2. Executed Checks

| Check | Result | Notes |
|---|---|---|
| JSON config validation (`package.json`, `tsconfig.json`, `manifest.json`) | **PASS** | Verified valid JSON via Node.js |
| `npm install --no-audit --no-fund` | **BLOCKED (`ENOSPC`)** | Failed with `ENOSPC: no space left on device, write` on `C:` (~1.2–1.5 GB needed for full NestJS + Next.js + Prisma workspace). Partial `node_modules` was cleaned up automatically. |
| `prisma generate` / `prisma migrate` / `prisma seed` | **NOT RUN** | Blocked on `npm install` + running PostgreSQL |
| `npm run typecheck` & `npm run build` | **NOT RUN** | Blocked on `npm install` |
| `npm run test:api` (Jest) | **NOT RUN** | Blocked on `npm install` |

## 3. Automated Tests Authored (Ready to Run)

1. `apps/api/src/common/utils/crypto.util.spec.ts`
   - Fresh HMAC-SHA256 QR challenge creation & verification
   - Expired QR challenge rejection
   - Tampered station/nonce rejection
   - Timing-safe payment webhook HMAC verification
   - Opaque non-PHI QR reference generation
2. `apps/api/src/modules/security-and-domain.spec.ts`
   - Integer minor units (`paise`) INR financial math precision
   - Backend `PermissionsGuard` RBAC enforcement (deny patient refund, allow accountant, allow owner)
   - Horizontal privilege escalation guard in Patient 360
   - Atomic bed allocation conflict preventing double booking
   - Duplicate pharmacy dispensing prevention
   - Payment idempotency key deduplication
   - Public waiting-room queue non-PHI assertion & dynamic wait estimate disclaimer

## 4. Next Steps to Execute Tests & Run Live

1. Free at least **3 GB** of disk space on drive `C:` (or move the repository to a drive with more free space).
2. Run:
   ```powershell
   npm install
   docker compose up -d postgres redis minio
   npm run build:shared
   npm run db:generate
   npm run db:migrate -- --name init
   npm run db:seed
   npm run test:api
   npm run typecheck
   npm run build
   ```
3. Start dev servers:
   ```powershell
   npm run dev:api   # http://localhost:4000/api/v1 (Swagger at /api/v1/docs)
   npm run dev:web   # http://localhost:3000
   ```
