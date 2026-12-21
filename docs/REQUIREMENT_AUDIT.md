# Niramaya Care Hospital OS implementation audit

**Multi-hospital revision** · See [hospital registration, isolation, audit and Windows setup](HOSPITALS.md). The earlier single-hospital setup applies to the legacy workspace. New owners use verified hospital registration.

Reviewed 21 December 2026. The repository contains [the requirements specification](REQUIREMENTS.md), [role matrix](ROLE_PERMISSION_MATRIX.md), [architecture](ARCHITECTURE.md) and earlier reports. No separate original master development prompt was located. The audit covers the written requirements available in this workspace and the ten requested priorities. Additional requirements from a separate prompt cannot be assessed here.

## Reading the findings

The first evidence column identifies implementation observed in the Nest modules under `apps/api/src/modules`, Prisma schema, and Next routes under `apps/web/src/app`. The last column lists known gaps or acceptance evidence still needed. An existing table, API or button alone does not demonstrate a complete workflow. [Execution results](TEST_REPORT.md) distinguish tests from source inspection.

## Product, roles and functional modules

| Requirement | Implementation evidence | Open work or verification gap |
|---|---|---|
| Single hospital and workspace switching | One Nest application, shared roles, owner login, clinical and management screens. | Workspace choice resets on reload. Mobile switching and parity of the two navigation menus need further work. |
| Minimum typing | Templates, structured drafts, Web Speech hook, draft autosave, search, Ctrl/Cmd+K, Alt+W, Alt+N. | Search is not a full command palette. Confirm Alt+N, dictation in supported browsers, offline edits and interrupted saves. |
| Public home and directory | Home sections for doctors, departments, packages, emergencies, testimonials and FAQs. Booking, queue and TV routes exist. | No dedicated About, facilities or directions screens found. Complete translations, appointment availability enforcement, slot conflicts, package-specific checkout and ambulance dispatch. |
| Authentication | Login by email or phone, bcrypt, JWT access, hashed rotating refresh tokens, audit events, guards. | Browser tokens in localStorage. No complete client refresh lifecycle, privileged MFA, device/session administration or active socket revocation on logout across devices. |
| Patient 360 | MRN, demographics, emergency contacts, allergies, conditions, history, consent, access log, patient reference and feedback endpoints. | Family and document models have no complete consent delegation or upload/download workflow. Registration and edits need fuller validation and duplicate resolution. Review patient summary fields and clinical access for every role. |
| Portal | Profile, bookings, live tracker link, QR rendering, releases, invoices and consent controls. | No authenticated card lookup workflow, family switching, online payment checkout, complete patient reminders or portal notification preferences. Verify radiology visibility and attachments. |
| OPD | Online and staff appointment APIs, check-in, priorities, daily numbers, call, miss, recall, completion, cancellation, break and ETA. | Dashboard exposes only part of the transition set. Enforce doctor unavailability, breaks, slot rules, consistent hospital dates and emergency ordering across all views. No queue guarantee for disconnected clients. |
| Consultation | Vitals, history, structured draft review, versions, Rx approval hash, pharmacy lookup, doctor ownership checks, orders and printable markup. | History comparison UI, follow-up booking and closed-loop referral, printable document acceptance, radio ordering UI, dictation accuracy and clinical signoff need work. Hash is not an externally verified digital signature. |
| Wards and ICU | Bed map and status changes, atomic admission, transfer log, ward rounds, clinical handover tasks, discharge drafts and clinician approval. | Admission creation still needs a dedicated browser flow. Handover uses shared clinical tasks without incoming-nurse acknowledgement. No detailed ICU chart, longitudinal transfer viewer, independent draft concurrency check or ward-specific assignment controls. |
| Medication | Doctor selects a prescribed item and local time for one dose. Schedule records link admission and prescription. Supersession and discharge cancel pending doses. MAR actions preserve administration history. | No recurrence builder, complete dose reconciliation UI, medication-specific alert provider, guaranteed background reminders, overdue escalation, double-signature workflow or full nursing chart. In-app due review depends on an open session. |
| Pharmacy | Catalog, batch expiry/stock checks, incoming prescriptions, inventory ledger, batch allocation, dispense records and suppliers. | Split-batch UI, substitutions, OTC POS, returns, supplier editing, purchase receipt and stock transfers missing. Validate expiry alerts and near-expiry policy. |
| Laboratory | Catalog and order, sample ID, collection, versioned draft entry, verification and release, patient filtering. | Barcode and report printing, corrections after finalization, units and reference range validation, sample rejection/recollection, explicit laboratory verifier flags and durable physician notifications remain incomplete. |
| Radiology | Request list, digital order and report submission. | Appointment scheduling, study identifiers, image viewer, versioned amendments, PACS/DICOM exchange and printable reports incomplete. |
| Billing | Integer minor units, itemized invoice, partial payments, replay protection, signed callback, refunds, department grouping, net collection totals. | UI cash action lacks partial payment selection. Authorize discounts and scope department access. Complete expense entry, payment reconciliation, refunds UI and gateway checkout. Department totals represent billed line items, not net collections. |
| Employee records and roster | HR views directory, latest punch and shift assignments. Shift changes are audited and notify the employee. | Onboarding, offboarding, employee edits, shift creation, multi-day rosters, overlap detection, substitutions, weekly offs and comprehensive leave calendars incomplete. |
| Attendance | Signed expiring station challenges, QR rendering, local camera decode, single-use validation, own log, correction API and work duration calculations. | Validate actual physical devices and HTTPS deployment. No location attestation or complete fraud flag workflow. Verify overnight shifts, break changes, split shifts, leave overlaps and corrections against payroll. |
| Payroll and leave | Leave requests, scoped lists, HR review, payroll status progression and separate approval fields. | Manual payroll fixture required. No automatic generation from attendance, payslips, deduction rules, maker/checker separation, complete employee self-service or HR screens. |
| Tasks | Priority, assignee, department and due fields, clinical access checks, status updates and clinical handover creation. | Assignment and filtering UI, assignee-only enforcement, overdue timers, escalation routing, acknowledgment and independent completion verification incomplete. |
| Executive and extended ops | Command center reads PostgreSQL. Extended overview reads equipment, ambulance, blood units, OT schedules, licenses and incidents. | No complete CRUD, dispatch, blood issue, emergency triage, OT conflict management, calibration or incident lifecycle. Housekeeping, CSSD, diet, laundry and visitor registers missing. Duty counts require reconciliation with scheduled shifts. |
| Notifications | User-specific reads, mark-read action, assignment notices and realtime invalidation. | Add preferences, durable delivery attempts, retries, unread pagination, patient inbox, richer event producers and channel adapters. |

## Role acceptance

| Role | Verified entry point or capability | Remaining role-specific concerns |
|---|---|---|
| Owner | Both workspaces | Cross-domain exception review, mobile parity, operational drill-down |
| Doctor | Assigned queue and consultation | Ward follow-up, referrals, clinical document review and task scope |
| Reception | Patient list and check-in | Walk-in and billing UI, appointment conflicts and queue recovery |
| Nurse | Wards, MAR, vitals, attendance | Assignment scope, structured handover and medication escalation |
| Pharmacist | Pharmacy workspace | POS, returns, purchasing and matching exceptions |
| Lab technician | Lab queue and drafts | Sample labels, rejection and amendments |
| Radiologist | Imaging queue and reports | Scheduling and study connections |
| Accountant | Command center and billing | Department reconciliation, expenses, refunds UI and payroll controls |
| HR manager | Employee and attendance views | Workforce lifecycle, payroll creation and duty roster |
| Inventory manager | Stock and equipment reads | Purchasing, transfers and maintenance workflow |
| Patient | Mobile portal and own records | Family links, documents, reminders and self-service billing |

## Nonfunctional and external requirements

- **Privacy and security.** Guards and ownership checks cover selected cases. A complete role-by-field denial suite is outstanding. Public queue responses include clinician, department, room and status context. Global search sends terms in query strings. Review minimum necessary access, logging, input schemas, CSP, CORS, secret rotation, MFA and session expiry before any real data use.
- **Real time.** PostgreSQL outbox events and endpoint refetches cover selected domains. Row locks reduce overlapping poller dispatch. Emission followed by process failure can still cause retries. Verify restart recovery, dead letters, disconnected clients, multiple replicas and ordering. Redis and BullMQ deployment behavior remains unverified.
- **Performance.** Compare the report's local read and broadcast samples with the specified 200 ms and 300 ms thresholds. These samples do not define nominal hospital load. Several endpoints use fixed limits or unbounded lists. Test indexed pagination, sustained mixed load, memory use and degraded network conditions.
- **UX, accessibility and PWA.** EN/HI dictionaries, dark mode, mobile navigation, keyboard focus and reduced-motion CSS exist. Full translation, screen reader behavior, contrast in both themes, form labels, touch targets and responsive coverage across all states need validation. The manifest has no icons. Offline capability and installability remain unverified.
- **Synthetic data.** Only the patient model has an explicit synthetic marker. Use isolated databases. No evidence supports treating all related rows as individually flagged.
- **Third parties.** Local HMAC callbacks are testable. Live Razorpay/UPI, WhatsApp, SMS, SMTP, Web Push, S3/MinIO document delivery, drug interaction checks, ABDM/ABHA and DICOM/PACS are unverified. The repository does not establish complete adapters for every service. No live provider was contacted for verification.

