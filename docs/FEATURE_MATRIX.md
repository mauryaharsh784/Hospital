# Feature Completion Matrix & Known Limitations

## Requirements review on 2026-12-20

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
