# Niramaya Care Hospital OS — Requirements Specification

## 1. Product Vision & Scope

**Niramaya Care Hospital** (निरामय केयर हॉस्पिटल) is a single-hospital, doctor-centric **Intelligent Hospital Operating System** designed to cut daily administrative friction for clinicians, staff, and patients.

- **Single-hospital deployment** (no multi-tenant SaaS onboarding, no Super Admin, no subscription billing).
- **Modular Monolith** codebase cleanly partitioned by domain so future multi-branch growth stays possible without rewriting core workflows.
- **One login per user**: the **Chief Doctor / Hospital Owner** shares a single account with instant in-app switching between:
  - **Clinical Workspace** (live OPD queue, consultation desk, patients, wards, lab/radiology review)
  - **Hospital Management Workspace** (command center, HR & QR attendance, tasks, beds/inventory, finance, operations)

## 2. Core Principles

1. **Minimum clicks & typing** — single-screen smart consultation workspace, reusable specialty prescription templates, keyboard shortcuts (`Cmd/Ctrl+K` command palette, `Alt+N` next token, `Alt+W` workspace switch).
2. **Real-time by default** — authenticated Socket.IO updates backed by PostgreSQL as the source of truth and a **transactional outbox** pattern to eliminate missed or duplicate events.
3. **Zero fake metrics** — every statistic comes from transactional database state; connection loss is surfaced visibly via a live connection status indicator.
4. **Privacy & clinical safety first** — RBAC enforced server-side on every REST endpoint and WebSocket room; public queue TV shows **token numbers only** (never names or diagnoses); QR codes hold opaque signed identifiers only; AI-assisted notes are editable drafts requiring explicit clinician approval.
5. **Bilingual accessibility** — English and Hindi (`en` / `hi`) across the public site and core patient/staff navigation, WCAG 2.2 AA contrast targets, full light/dark mode support, responsive desktop/tablet/mobile layouts, and PWA manifest.

## 3. User Roles (11 Core Roles)

1. `CHIEF_DOCTOR_OWNER` — Full clinical + hospital management access; instant workspace switcher.
2. `DOCTOR` — OPD/IPD consultations, prescriptions, orders, referrals, ward rounds, attendance, tasks.
3. `RECEPTIONIST` — Patient registration, appointments, check-in, token generation, basic OPD billing, queue management.
4. `NURSE` — Vitals, ward/bed care, medication administration records (MAR), shift handover, nursing tasks, attendance.
5. `PHARMACIST` — Incoming approved prescriptions, dispensing, batch/expiry stock, POS, returns, POs, alerts.
6. `LAB_TECHNICIAN` — Incoming lab orders, sample collection & barcode labels, result entry, draft reports (verification gated by authorized role/flag).
7. `RADIOLOGIST` — Radiology queue, appointment scheduling, study references (DICOM/PACS boundary), verified reports.
8. `ACCOUNTANT` — Invoices, payments (cash/UPI/online webhooks), refunds, dues, expenses, revenue reports, payroll verification.
9. `HR_MANAGER` — Employees, shifts, leave, duty roster, attendance monitoring & audited corrections, tasks, payroll prep.
10. `INVENTORY_MANAGER` — Suppliers, purchase orders, stock transfers, equipment maintenance & calibration, low-stock alerts.
11. `PATIENT` — Personal portal: bookings, live token tracker, digital QR card, approved prescriptions, verified reports, invoices, reminders, consents, family links.

## 4. Functional Module Inventory

| Domain | Scope |
|---|---|
| Public Website | Home, About, Facilities, Doctors Directory & Availability, Departments & Fees, Online Booking, Live Token Tracker, Public Waiting Room TV (`/queue-display`), Emergency & Ambulance Request, Health Checkup Packages, Testimonials, FAQs, Contact/Directions, EN/HI toggle |
| Auth & RBAC | Email/Phone + Password (`argon2`/`bcrypt`), JWT access + rotating HTTP-only/stored refresh tokens, MFA (TOTP) hook for privileged roles, server-side permission guards, audit log |
| Patient 360 | Unique `NCH-YYYY-NNNNNN` ID, opaque QR token, demographics, allergies, conditions, emergency contacts, consents, family links, clinical timeline, documents, feedback |
| OPD & Live Token Queue | Online & walk-in bookings, check-in, atomic token numbering, call/start/complete/miss/recall/emergency-priority, doctor break/unavailable, dynamic ETA labeled as *estimate*, public token-only TV screen |
| Smart Consultation Workspace | Single-screen clinical desk: patient banner, allergies, vitals, history, clinical notes + voice-to-text (Web Speech API where supported), structured draft helper (clinician-review required), prescription editor + templates + medicine search + availability, lab/radiology ordering, referrals, follow-up, digital approval, PDF print/download, immutable document version history |
| IPD, ICU & Wards | Wards, beds (`AVAILABLE`, `OCCUPIED`, `CLEANING`, `MAINTENANCE`, `RESERVED`), atomic admission transaction preventing double allocation, transfers, ward rounds, nursing handover, discharge summary draft + clinician approval |
| Medication Schedule & Nursing | Doctor-approved MAR schedules; prescription changes version future doses without deleting historical administration logs; confirm/miss/delay recording |
| Pharmacy | Medicine catalog, batch & expiry tracking, atomic transactional stock deduction preventing negative stock, dispensing idempotency, low-stock & expiry alerts, POS billing, suppliers & POs |
| Lab & Radiology | Test catalog, pricing, digital requests, sample barcode IDs, draft entry, verification & approval workflow, versioned reports, print/PDF, doctor notification; DICOM/PACS adapter interface |
| Billing & Finance | Integer minor units (`paise` in INR) everywhere; itemized multi-department invoices; authorized discounts; cash/UPI/online payment webhook with idempotency keys; partial payments, dues, refunds, expenses, revenue analytics |
| HR, Payroll & Dynamic QR Attendance | Employee profiles, shifts, duty roster, leave requests, short-lived HMAC-signed rotating QR attendance challenges with replay protection, shift/late/early/overtime calculation, audited manual correction fallback, fraud flags, payroll verify/approve workflow |
| Live Staff Tasks | Priority tasks with department/assignee, due times, status workflow, completion verification, escalation flags, clinical-task authorization |
| Hospital Command Center & Extended Modules | Executive KPIs without unnecessary PHI, workforce status, floor/bed occupancy map, emergency cases, ambulance dispatch, OT scheduling, blood bank inventory, equipment maintenance/calibration, housekeeping/CSSD/dietary/laundry/visitor/incident/license registers |
| Notification Engine | In-app real-time notifications + read/unread + preferences + delivery log + provider adapter boundaries for Web Push, WhatsApp, SMS, and Email (mocked locally until credentials provided) |

## 5. Non-Functional Requirements

- **Security**: Input validation (Zod/class-validator), strict CORS, Helmet headers, rate limiting, parameterized Prisma queries, no PHI in URLs/QR/public displays/external messages, RBAC + horizontal ownership checks (e.g., patient sees only own records or consented family links).
- **Reliability**: Database transactions + optimistic/pessimistic locking on bed allocation, token generation, pharmacy dispensing, and payment capture; idempotency keys on billing mutations; transactional outbox for Socket.IO emission.
- **Performance Targets (to be measured, not assumed)**: API p95 `< 200ms` for standard reads under nominal load; WebSocket broadcast `< 300ms` after commit; paginated list endpoints with indexed queries.
- **Synthetic Data Only**: All seeded patients, staff, labs, and invoices are clearly marked synthetic demo data.

## 6. External Integration Boundaries

The following external services require real vendor credentials/approvals and are implemented behind clean adapter interfaces with local mock/console providers until configured:
- Payment gateway webhook provider (Razorpay/UPI compatible boundary)
- WhatsApp Business API / SMS / SMTP Email
- Web Push VAPID keys
- S3-compatible object storage (MinIO configured in Docker Compose; local signed storage adapter fallback for dev)
- Verified clinical drug-interaction database (placeholder adapter returns `NOT_CONNECTED` status — never fabricates clinical alerts)
- ABDM / ABHA & DICOM/PACS connectors (interface contracts ready; inactive pending authorization)
