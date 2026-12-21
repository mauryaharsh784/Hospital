# Feature Completion Matrix & Known Limitations

**Multi-hospital revision** · See [hospital registration, isolation, audit and Windows setup](HOSPITALS.md). The earlier single-hospital setup applies to the legacy workspace. New owners use verified hospital registration.

## Authentication and onboarding · 21 December 2026

See [Account access and onboarding](ACCOUNT_ACCESS.md) for setup, employee approvals and recovery, with synthetic screenshots.

| Area | Working features | Operational limits |
|---|---|---|
| Sign-in | All 11 roles, email and phone, password visibility, Remember me, cookie rotation and role redirects | Same-site browser deployment required. Configure trusted origins and HTTPS. |
| Patients | Code verification before registration, linked profile and MRN | SMS or email delivery credentials required. Registration and recovery use the verified channel. |
| Owner | Private setup secret, single-owner lock, first-install roles and permissions, existing owner preserved | Setup cannot replace an existing owner. |
| Employees | Nine staff roles invited by owner, application and PDF review, approval, rejection, resend, employee editor, per-role permission restrictions and activation controls | Credentials need human review. Existing doctor records keep their clinical type. |
| Recovery | Expiring single-use codes, resend cooldown, attempt limits, audit, password change and prior-session invalidation | Resend and Twilio delivery unverified externally. Owner can hand over an invitation privately when email is unavailable. |

## Frontend revision · 21 December 2026

The [UI review](UI_REVIEW.md) maps the design brief to working screens, [comparison gallery](screens/index.html) and limitations. This revision retains the existing service contracts.

| Area | Current frontend | Remaining limits |
|---|---|---|
| Public and access | Self-hosted fonts, hospital identity, illustrated homepage, token and booking actions, split authentication, password control, explicit demo flag | Verified hospital phone requires configuration. No verified testimonials supplied. Partial Hindi coverage. |
| Clinician and management | Queue filters and actions, clinical priorities, three-panel consultation, sparse-history handling, permission-filtered navigation, workforce, inventory and finance views | Follow-up list reflects bookings. No independent longitudinal reminders service. Multi-day chart rendering still needs populated history. |
| Patient and wards | Searchable directory, scoped profile display, recent visits, verified summaries, billing, floor and ward selection, preserved care actions | No standalone file archive, actual floor-plan geometry or new server-side authorization. |
| Operations and HR | Shift summary, employee search, leave forms, payroll review, separate diagnostic worklists, responsive service controls, settings and notifications | Attendance feed capped at 100 punches. Approval controls update existing records. No payment gateway or employee provisioning added. |
| QA | Isolated browser captures, six widths, light and dark appearances, Hindi and keyboard checks | Browser coverage is sampled. No certification or physical device test. |

## Earlier assessment on 21 December 2026

See the [requirement-by-requirement audit](REQUIREMENT_AUDIT.md) for implementation evidence, role coverage and unresolved items. The [test report](TEST_REPORT.md) identifies which workflows have execution evidence. No separate original master prompt was available. The assessments below use REQUIREMENTS.md and the role matrix.

| Priority | Current implementation | Limits |
|---|---|---|
| Camera attendance | HR and owner station, rotating signed QR, camera scan, local decoding, explicit punch action, replay rejection, track cleanup and error feedback | Synthetic video only. Physical camera and HTTPS deployment pending. |
| Workforce | Latest punch, staff history scope, break sequence, shift reassignment, audit, employee notification and duty counts | Payroll generation, full employee lifecycle, daily rosters, corrections UI and overnight reconciliation remain partial. |
| Inpatient and nursing | Transfers with bed locks, rounds, handover tasks, discharge drafts and review, cancellation of open MAR at discharge | No structured nurse-to-nurse acceptance, ICU chart or complete admission UI. |
| Medication | Future single-dose scheduling from approved or dispensed Rx, due indicators, MAR actions and nurse dashboard reminders | Open session required. No recurrence or escalations. |
| Role workspaces | Permission-filtered tabs, mobile navigation, specialist routing, notification read controls, clinical task filtering | Incomplete department and assignment scoping, preferences and patient notifications. |
| Patient, pharmacy, diagnostics, finance | QR patient reference, batch chooser, lab draft and release controls, radiology report form, refund-adjusted totals | See audit for open document, delegation, purchasing, POS, verification and billing work. |
| Interface and accessibility | Added form labels, focus styles, reduced motion and responsive navigation | No WCAG certification or full visual review. |
| Devices and load | Chrome width checks, concurrent reads, overlapping Socket.IO rooms, outbox row lock | No device lab, sustained stress, crash recovery or multi-replica verification. |

## Earlier review on 2026-12-20

The following review supersedes the original checklist below. It separates demonstrated workflows from open requirements. A successful API operation covers one or more scenarios. It does not establish every state transition, permission combination or UI action.

| Requirements area | Demonstrated in local tests | Remaining work or evidence needed |
|---|---|---|
| Public website and accessibility | Chrome opened home, booking, tracker and waiting-room pages. API checks cover catalogs, ambulance requests and feedback. Both dictionaries expose matching keys. | Check full Hindi content, accessible keyboard navigation, contrast, dark mode and tablet layouts. Validate emergency dispatch beyond request intake. |
| Authentication and roles | All 11 roles signed in through Chrome and exercised authorized API reads. Selected denials, refresh rotation and logout passed. Owner switched workspaces and used keyboard shortcuts. | Refresh credentials use browser local storage. MFA, privilege revocation during live connections, and complete field-level access checks remain open. |
| Patient records and portal | Walk-in creation, online registration, cross-patient denial, consent, own bookings, released reports and invoice reads. Mobile-width portal loaded. | Family delegation, document storage, digital QR scanning and reminders need implementation or end-to-end evidence. Review exposure of clinical notes to nonclinical roles. |
| Queue and live delivery | Concurrent booking and check-in, repeat check-in, cancellation, token status changes, break toggling, public tracking and socket payload checks. | Test multiple API replicas, worker crashes, reconnect replay, timezone boundaries and sustained traffic. TV includes clinician and department context. |
| Consultation | Open workspace, record vitals, save and reload draft in Chrome, generate structured draft, approve Rx, complete consultation, reject late draft. | Validate browser speech capture, printing, document history UI, templates, referrals and follow-up scheduling. Drug interaction provider remains disconnected. |
| IPD and nursing | Bed contention, occupied-bed guard, discharge, cleaning transition, MAR recording and repeat administration denial. | MAR fixture supplied directly. Clinician schedule creation, transfers, rounds, handover and separate discharge review need work. |
| Pharmacy and inventory | Inventory and supplier reads, prescription routing, stock decrement, insufficient stock rollback and duplicate dispense denial. | POS, returns, purchase orders, stock transfers and full browser dispensing need work. Unmapped items require a catalog match. |
| Lab and radiology | Catalog, lab order, collection, report draft, role-gated release, patient visibility and radiology report submission. | Validate barcode printing, report exports, scheduling, PACS and revisions after verification. |
| Finance | Invoice arithmetic, parallel payment retry, overpayment rejection, refund, signed local callback, summary read. | Reconcile net revenue after refunds. Validate department scopes, discount authority, expense entry and live provider reconciliation. |
| HR, payroll and attendance | Signed challenge, valid punch, replay rejection, correction, leave decision, payroll verification and approval. | Payroll input supplied directly. The station shows challenge text. Physical scan, automatic rotation, roster, fraud detection and attendance calculations across shifts need validation. |
| Tasks, command center and extended operations | Task creation, clinical role rejection, completion, command center, search, audit and extended reads. | Verify assignee visibility, escalation and completion review. Overview reads do not establish full workflows for OT, blood bank, equipment, ambulance or support registers. Reconcile duty KPIs against shift attendance. |
| Notifications and external services | Own notification list and read ownership using a fixture. Local payment signature verification. | Verify actual notification creation, preferences, delivery records and providers. No live SMS, email, WhatsApp, push, storage, ABDM or DICOM integration tested. |
| Reliability and nonfunctional targets | Local production builds, isolated migration, HTTP and socket timings. | Nominal-load performance, pagination across lists, durable event delivery, accessibility, backup recovery and clinical acceptance remain unverified. |

## Historical checklist from the original implementation

The checkmarks below are earlier claims retained for traceability. Use the review above and [execution report](TEST_REPORT.md) for current status.

| Module | Backend API | Database Schema | Frontend UI | Real-Time Events | Notes / Boundaries |
|---|:---:|:---:|:---:|:---:|---|
| Public Hospital Website (EN/HI) | ✅ | ✅ | ✅ | ✅ | Live departments, doctors, packages, FAQs, testimonials, ambulance dispatch |
| Live Token Tracker & TV Display | ✅ | ✅ | ✅ | ✅ | Public room emits token numbers only (zero PHI) |
| Auth & 11-Role RBAC | ✅ | ✅ | ✅ | — | Chief Doctor/Owner switches Clinical ↔ Management without logout |
| Patient 360 & Consent | ✅ | ✅ | ✅ | ✅ | Opaque QR token; audit-logged access; horizontal guard |
| Patient Mobile Portal | ✅ | ✅ | ✅ | ✅ | Digital card, bookings, approved Rx, verified labs, invoices, consents |
| Smart Consultation Workspace | ✅ | ✅ | ✅ | ✅ | SOAP autosave + versions, voice note, draft helper, templates, digital Rx approval, printable view |
| Lab & Radiology | ✅ | ✅ | ✅ | ✅ | Orders, barcode, sample collect, draft/verify/release; DICOM/PACS boundary ready |
| Pharmacy & Inventory | ✅ | ✅ | ✅ | ✅ | Batch/expiry, low-stock alerts, atomic dispense preventing negative stock |
| IPD, Wards, Beds & Nursing MAR | ✅ | ✅ | ✅ | ✅ | Interactive floor map, atomic bed lock preventing double allocation, MAR confirmation |
| Billing & Finance | ✅ | ✅ | ✅ | ✅ | Integer `paise`, idempotent payments, HMAC webhook, refunds, dept revenue |
| HR, Payroll & Dynamic QR Attendance | ✅ | ✅ | ✅ | ✅ | 30s HMAC rotating QR, replay protection, late/OT calc, audited manual correction |
| Live Staff Tasks & Extended Ops | ✅ | ✅ | ✅ | ✅ | Clinical task role lock, equipment, blood bank, ambulance, audit log |
| External Integrations | Boundary | Ready | Status shown | — | WhatsApp/SMS/Email/Web Push, Payment Gateway, Drug Interaction DB, ABDM/ABHA, DICOM/PACS require vendor credentials/approval |
