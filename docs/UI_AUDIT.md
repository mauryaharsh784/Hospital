# Niramaya interface audit

Before implementation I inspected the 24 page entries, shared shell and services, local development site, and the production-mode QA build with synthetic records. [Baseline captures](screenshots/before/) include separate local public screens and authenticated test workspaces. The following issues are design review findings. High identifies workflow or interpretation risk, medium identifies avoidable friction and low identifies polish.

| Screens and components | Severity | Finding and planned correction |
|---|---|---|
| Home, sticky header, mobile menu, footer | High | Patient and owner journeys compete. Separate the hospital offer, expose registration and the tour, keep emergency access and a labeled request form. |
| Department, doctor and package grids, book | High | Profile icons identical, singular grammar wrong, availability and booking destinations ambiguous. Identify available clinicians and specialties, show fees, support comparison and carry selections to the appointment form. |
| Live queue, queue display | Medium | Sparse tracker, small metadata and status hierarchy. Group token actions and improve display scale. |
| Login, role choices, patient signup | High | Detached password button, duplicate links and tall photograph obscure the form. Use one centered access surface, visible role context and inline password control. |
| Register, accept-invitation, pending, setup, forgot-login, forgot-password, reset-password, account | Medium | Short and long tasks share an oversized split image. Give the form priority, preserve codes, resend, file validation, loading, success and status messages. |
| Register-hospital, onboarding, demo | Medium | Registration stages and next steps hard to scan. Add progress, confirmation and a tour introduction. |
| Chief doctor, doctor, nurse, reception | High | Emergency and allergy flags compete with small status chips. Improve triage and patient search, add shift context and distinguish actionable visits. |
| Management, HR, inventory and accountant | High | Lifetime and daily figures ambiguous, two blank charts, unrelated role panels, up to fourteen clinical requests. Use a scoped aggregate, clearer periods, role-specific worklists and isolated demo history. |
| Sidebar, workspace switch, notifications, search, settings dialog | High | Active service tabs missing from rail, no collapse, crowded mobile actions. Add active navigation, keyboard-accessible collapse, menu and context. |
| Patient directory, record drawer, consultation and patient portal | Medium | Dense small metadata, weak visit navigation. Strengthen record hierarchy, clinical headings, tables and links between portal sections. |
| Wards, bed controls, transfer and medication forms | Medium | Many equal panels. Improve bed status hierarchy, wrapping and control size. Preserve approvals. |
| Operations, pharmacy stock, lab, radiology and billing | High | Specialist queues share a generic heading. No quick counts or ledger controls. Add task-specific counts, filtering, sorting and page controls. |
| HR, payroll, QR, attendance, leave forms | Medium | Shift history lacks monthly context, scanner indistinct, leave type free entry only. Add a punch calendar and guided inputs. |
| Employee accounts, invitations, edit dialog, tasks, extended services, audit, notifications | Medium | Lists and forms vary in density, status and overflow. Standardize dialogs, actions, service panels and search. |
| Shared states | High | Some failed reads appear as empty lists. Add failed-request feedback, retry, loading, empty and permission cues. |
| Hindi, dark mode, zoom and mobile | High | Mixed English actions, pale utility text, cramped rows, nested scroll and long labels. Check ten widths and large text, keyboard, accessible names and contrast. |
| Performance | Medium | 1.98 MB illustration and repeated analytics requests. Use optimized responsive assets, summary queries and real Lighthouse runs. |

No separate administrator dashboard exists. The platform operator uses a CLI. No new role is proposed. Native inputs and dialogs are retained. Page coverage and residual issues are tracked separately from this baseline.

## Source inventory

Source occurrences before redesign, including shared components. State keyword counts are discovery aids, not runtime assertions.

| File | Forms | Tables | Dialogs | Selects | Navigation | Loading | Error | Empty | Dark styles |
|---|---|---|---|---|---|---|---|---|---|
| app/layout.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/page.tsx | 1 | 0 | 0 | 1 | 0 | 0 | 7 | 0 | 28 |
| components/access-flow.tsx | 1 | 0 | 0 | 0 | 0 | 10 | 12 | 0 | 0 |
| components/activity-trend.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components/attendance.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 |
| components/brand.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components/dashboard-shell.tsx | 0 | 0 | 1 | 1 | 2 | 5 | 2 | 3 | 27 |
| components/hospital-picker.tsx | 0 | 0 | 0 | 1 | 0 | 0 | 4 | 0 | 0 |
| components/providers.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components/public-header.tsx | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 10 |
| components/start.tsx | 1 | 0 | 0 | 1 | 0 | 0 | 6 | 1 | 0 |
| lib/auth-context.tsx | 0 | 0 | 0 | 0 | 0 | 6 | 1 | 0 | 1 |
| app/accept-invitation/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/account/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/book/page.tsx | 1 | 0 | 0 | 1 | 0 | 3 | 10 | 2 | 15 |
| app/dashboard/page.tsx | 0 | 0 | 0 | 1 | 0 | 17 | 28 | 11 | 0 |
| app/demo/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/forgot-login/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/forgot-password/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/live-queue/page.tsx | 1 | 0 | 0 | 0 | 0 | 0 | 5 | 1 | 14 |
| app/login/page.tsx | 1 | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 10 |
| app/onboarding/page.tsx | 1 | 0 | 0 | 2 | 1 | 3 | 7 | 1 | 0 |
| app/patient/page.tsx | 0 | 0 | 0 | 0 | 0 | 4 | 1 | 7 | 8 |
| app/pending/page.tsx | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |
| app/queue-display/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 |
| app/register/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/register-hospital/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/reset-password/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/setup/page.tsx | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| app/dashboard/accounts/page.tsx | 2 | 0 | 1 | 4 | 0 | 6 | 9 | 2 | 0 |
| app/dashboard/operations/page.tsx | 4 | 3 | 0 | 2 | 1 | 15 | 19 | 17 | 18 |
| app/dashboard/patients/page.tsx | 1 | 1 | 1 | 2 | 0 | 2 | 5 | 5 | 1 |
| app/dashboard/wards/page.tsx | 1 | 0 | 0 | 5 | 0 | 3 | 7 | 3 | 18 |
| app/dashboard/consult/[appointmentId]/page.tsx | 0 | 0 | 0 | 0 | 0 | 12 | 11 | 5 | 17 |
