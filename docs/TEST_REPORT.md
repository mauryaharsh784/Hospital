# Test Execution & Verification Report

**Date:** 2026-12-20  
**Project:** Niramaya Care Hospital OS (`hospital-web`)

## Hospital workspace revision · 21 December 2026

[Implementation audit, Windows commands, files and Chrome screenshots](HOSPITALS.md)

| Check | Observed result |
|---|---|
| Live migration | Applied 20261221040000_workspaces on niramaya_hms at port 5435. Row counts and sorted row fingerprints matched across all 70 pre-existing domain tables. Migration status current, schema valid. |
| Builds and static checks | Nest build and optimized Next E2E build passed. Next generated 25 static pages. Shared, API and web TypeScript passed. ESLint applied the rules in tests/lint.cjs to 107 files. 52 compiled client scripts checked for shared credentials. |
| Unit tests | 16 Jest and four client tests passed. Repeated Jest in band with open handle detection after an initial parallel-worker shutdown warning. No open handles reported in the repeat. |
| Isolated end-to-end | tests/run.ps1 exited 0 with 366 HTTP checks including expected rejections. Successful operations covered all 96 OpenAPI method/path pairs including setup on a separate empty database. |
| Hospital scenarios | A and B owner registration and login, duplicate refusal, role injection denial, workspace JWT mismatch, refresh mismatch, WebSocket mismatch, department and ward isolation, direct patient and document ID denial, search, doctor and nurse approval, cancelled invitation, patient registration, login ID, settings, suspension, reactivation and operator history. |
| Demo | Independent schemas, distinct IDs, cross-session denial, feedback and delivery rejection, doctor break, queue call, check-in, extra-field refusal, early expiry and automatic schema cleanup confirmed. Expiry was accelerated via the operator command. |
| Chrome | All 11 roles, employee access, verification, recovery and patient flows retained. Owner registration, hospital selector, onboarding, empty dashboard and interactive demo passed. 60 access and 40 workspace viewport assertions. Desktop, tablet and mobile screenshots inspected. Browser viewports only. |
| Local observations | 5 authenticated sockets, reconnect and four simultaneous bookings without duplicate events. Maximum 27.1 ms over 10 request-to-socket transitions. Concurrent burst of 16 reads peaked at 52.9 ms. Local 40-read p95 was 19.2 ms. |
| Deployment checks | HTTP 200 for health, hospital list, login, demo, registration and login reminder pages on local development ports. Browser writes used isolated fixtures on 55436, 4410 and 3300. |

The local inbox exercised email and SMS request paths. Neither provider is configured on the local app. Public hosting, independent security review, external delivery, physical devices and production workload capacity remain unverified. Coverage counts establish exercised operations, not every possible data or access combination.

## Authentication revision · 21 December 2026

The [onboarding guide](ACCOUNT_ACCESS.md) describes the configuration and workflow changes. Earlier reports below are historical.

| Check | Result |
|---|---|
| Database preservation | Deployed the additive migration on local port 5435. A comparison of all prior fields across 68 application tables before and immediately after deployment matched. The original owner was preserved. No seed or reset was used there. |
| Build | Prisma Client generation, Nest build, both Next builds and all workspace TypeScript checks passed. 21 static pages generated. Scanned 48 client scripts for demo login literals. |
| Unit tests | 16 API and 4 client tests passed, including four new delivery and password-policy cases. Provider HTTP calls were intercepted in unit tests. |
| Integration | 308 HTTP assertions in the main suite, including expected rejections. Coverage across 90 OpenAPI operations including setup in a separate empty database. Concurrent owner setup produced one success and one conflict. Missing delivery provider returned 503. |
| Access control | Owner invitation, expiry, resend and invalidation, required PDF, download restrictions, role injection denial, pending login denial, approval, rejection, role permission restrictions, account suspension, reactivation, reset and session invalidation exercised on isolated data. |
| Chrome | All 11 role sign-ins and navigation passed. Verified patient registration, verification, recovery, phone login, session and remembered cookies, password change, invitation acceptance, pending approval, staff redirect, profile editing, deactivation and reactivation. |
| Responsive layout | 60 width checks passed across 10 access screens at 1920, 1440, 1280, 768, 390 and 320 CSS pixels in Chrome. These are browser viewport checks on a desktop. |
| QA delivery | The local inbox received codes and invitation links only from the test server. This does not verify external email or SMS delivery. |

## Frontend redesign verification · 21 December 2026

See [interface review](UI_REVIEW.md) and [before and after gallery](screens/index.html). This run used synthetic records in a fresh database on PostgreSQL port 55436, API port 4410 and Next port 3300. The application database on 5435 was not the test target.

| Check | Result |
|---|---|
| TypeScript and units | All three workspace type checks passed. 12 API tests and 4 client tests passed. |
| Web production build | Next generated 13 static pages, with 11 application page files including the dynamic consultation route. The QA output directory is `.next-e2e`. The dashboard first-load estimate fell from 276 kB in the initial redesign build to 167 kB after deferring chart code. This is a build estimate, not a measured page-load time. |
| API compatibility | 248 HTTP assertions passed. Successful coverage of 80 OpenAPI operations. 40 sequential reads at p95 40.0 ms, slowest of 16 concurrent reads 116.5 ms. |
| Socket.IO | Five clients, a reconnect and four simultaneous bookings passed without duplicate delivery. Ten local request-to-event transitions peaked at 46.4 ms. |
| Rendered application | Chrome completed all 11 role logins and all 11 route patterns. Passed 162 document-width checks on 27 views at 1920, 1440, 1280, 768, 390 and 320 CSS pixels. Light and dark captures, Hindi font loading, mobile menu, password toggle, settings, keyboard shortcuts, dashboard filters, ward selection, employee search and record drawer dismissal were exercised. |
| Workflow checks | A reception token call appeared on a separate waiting-room display within the 7-second test deadline. Draft autosave survived reload. Nurse reminders, notification read, pharmacy dispensing, lab draft, radiology verification and patient QR passed. The scanner consumed a canvas video of the real test station code, recorded a punch, released the stream and handled denied access. |
| Gallery | 27 before and 77 after images. Matched baseline widths and local font files passed. Chrome decoded the main and auxiliary images for every gallery selection. Screenshot review included every role. |
| Limits | Document width checks do not detect every internal clipping or keyboard issue. Not every form, dialog state or button was exercised in Chrome. Leave and payroll transitions have API coverage, with browser checks limited to presentation. Populated trends, real cameras, screen readers, other browsers and external deployment remain unverified. |
| Login artifacts | Scanned 39 JavaScript chunks in the non-demo build for seeded email suffix, demo panel title and default demo password. None found. |

Run from the repository root with the existing test dependencies installed. Use PowerShell and a TEMP drive with adequate room for the isolated test database and Chrome profile.

```powershell
npm.cmd run typecheck
npm.cmd test
pwsh -NoProfile -File tests/build-web.ps1
$env:NCH_CAPTURE = 'after'
pwsh -NoProfile -File tests/run.ps1
node tests/check-ui.mjs
```

The baseline captures predate the visual changes. Do not regenerate the before directory from the current app. No production traffic, live clinical validation, external integrations, physical camera or long-duration load certification was involved.

## Earlier verification on 21 December 2026

The [requirements audit](REQUIREMENT_AUDIT.md) records source-level gaps. The original tests remain in place. The following findings apply to the new synthetic test run, separate from the earlier report below.

| Check | Evidence |
|---|---|
| Build and static checks | Shared package, Nest API and Next production builds succeeded. The web build generated 13 static pages. The separate Next test build also succeeded. All three TypeScript checks passed. |
| Unit tests | 12 Jest API and 4 Node client tests passed. |
| Isolation | Fresh test-only PostgreSQL database on 55436, seeded from the existing migration. Local API on 4410 and Next on 3300. No application writes directed to the original data store. Temporary databases remain available under the test cluster in the selected TEMP directory. |
| API | 248 successful HTTP assertions, including expected denials and conflicts. Every one of 80 OpenAPI operations had at least one success. The previous report recorded 185 checks and 77 operations. Added shift list, shift assignment and admission care endpoints. |
| Workforce | Checked station issuance restrictions, replay rejection, own history, denied checkout before check-in, break start and end, checkout, headcount changes, HR shift update, audit access and assignment notice. |
| Clinical | Checked nurse rejection for doctor-only actions, ward rounds, handover visibility, discharge draft, transfer conflict, dose creation and duplicate prevention, MAR visibility, and administration denial after discharge. |
| Finance | Compared net collection totals before and after payment and refund with both billing summary and command center. |
| Local latency | 40 sequential reads at p95 35.4 ms. Slowest of 16 concurrent reads 197.8 ms. Ten request-to-socket transitions peaked at 44.2 ms. The latter interval includes API processing before commit. |
| Socket reliability | Five authenticated clients, including one reconnect before the test, each received four distinct simultaneous booking events without duplicates. Anonymous payload filtering was also exercised. No network partition, multi-worker restart or prolonged saturation test. |
| Chrome | All 11 role logins and existing public, workspace, consultation and mobile portal checks passed. Pharmacy batch dispensing, lab draft submission, radiology report submission, nurse due reminders, notification read and patient reference QR rendering passed. |
| Camera and layout | The owner station SVG was drawn to a canvas video track in headless Chrome. The regular scanner decoded it, submitted a valid check-in, stopped the video track and handled denied permission. Attendance had no horizontal overflow at 390, 768 and 1440 CSS pixels. Patient portal was checked at 390 pixels. |

The final runner exited successfully and stopped the temporary database. See [HTTP and socket tests](../tests/e2e.mjs), [browser tests](../tests/browser.mjs) and [reproduction steps](../README.md). The live device camera, printed QR, long-running rotations, hardware-specific permissions, screen reader output, all-page accessibility and production traffic have not been verified. Ward care actions were tested through HTTP. Browser tests do not cover every new control or failure state.

## Previous verification on 20 December 2026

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
