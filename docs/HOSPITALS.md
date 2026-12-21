# Hospital workspaces and evaluation

## Start an evaluation

- [Try interactive demo](http://localhost:3000/demo) creates a private synthetic hospital. Pick any of 11 roles. Try check-in, calling a waiting patient or taking a doctor break. A different role starts a separate tour. The server rejects clinical free text, invitations, codes, financial writes and other mutations. Avoid entering personal information. The workspace expires after 30 minutes.
- [Register your hospital](http://localhost:3000/register-hospital) requires an email code, owner contact information, hospital name and address, a password and acknowledgement. The email provider must be configured. A normalized hospital name and address pair identifies duplicate submissions. Verification proves control of an email address only. Hospital legitimacy and professional credentials require independent review.
- [Sign in](http://localhost:3000/login) with the correct hospital selected. The role buttons explain the destination. Stored membership decides access. The same person can hold separate accounts at multiple hospitals. Sign out, select the other hospital and authenticate there. There is no shared global password.
- On first owner sign-in, confirm the profile, add departments, optionally publish your medical registration, specialty, Monday–Saturday hours and fee, invite staff, add wards and beds, set slot duration and owner language, then open the dashboard. Return via Management → Hospital setup. Finish later by skipping optional steps. Choose Employee accounts for approval and document review. Owners start with an employee record. Publishing consultations creates the doctor profile.
- Copy the patient link from step 7, or choose a hospital on [patient registration](http://localhost:3000/register). The invitation URL contains a hospital selector and a private fragment. Confirm the correct workspace before submitting. [Forgot login ID](http://localhost:3000/forgot-login) sends a reminder to the verified contact. [Forgot password](http://localhost:3000/forgot-password) uses the existing single-use recovery code service in the selected hospital. See [account controls](ACCOUNT_ACCESS.md) for provider configuration, recovery and staff onboarding.

## Implementation audit

| Scope | Before | Current behavior and limits |
|---|---|---|
| Password login, permissions and role dashboards | Working | All 11 roles retained. Login checks the selected hospital. JWTs, browser refresh and sockets are scoped. |
| Owner registration | Partial | Original secret-based bootstrap stays limited to legacy. Independent email-verified registration creates CHIEF_DOCTOR_OWNER in a new workspace. Live delivery needs configuration. |
| Recovery | Working locally | Existing code, expiry, attempt count, resend cooldown, change and session revocation retained. External delivery unverified. |
| Forgot login ID | Missing | Private reminder through the existing challenge and delivery layer. |
| Staff | Working | Invitation links now carry hospital context. Existing role and department assignment, document review, ID generation, approval, resend, cancellation and activation retained. |
| Patient registration | Partial | Patient link and selector added to verified signup. Reception and patient dashboards retained. |
| Isolation | Missing | Separate schemas cover all 70 domain tables, including employees, patients, appointments, queues, wards, beds, pharmacy, diagnostics, attendance, inventory, billing, reports, documents, audit, settings, notifications and outbox. Public directories expose hospital names and IDs. |
| Demo | Partial | Shared sign-in shortcuts removed. Per-tour schema and random private credential with restricted actions, expiry and cleanup. Unrestricted writes require a registered hospital. |
| First-run configuration | Missing | Seven-step setup, saved settings and owner return link. New hospitals have role defaults, general medicine and a day shift. No synthetic patient data is copied. |
| Platform operations | Missing | Database operator CLI with lifecycle audit, independent of hospital roles. |
| Development startup | Broken for API dev alias | Root dev:api and dev:web retained. API workspace dev alias added. |

## Database boundaries

Migration 20261221040000_workspaces adds Workspace and PlatformEvent to public and registers legacy. The original 70 tables remain in place. No records move. New schemas have a generated identifier and their own types, indexes, constraints and tables. Provisioning replays the two audited domain migrations with a transaction-local search path, initializes the owner and marks the catalog entry active only after success. Failed workspaces stay inaccessible. Investigate failed or interrupted provisioning manually. Future domain migrations must be deployed to every tenant schema and added to the provisioning list. The simple SQL splitter is for the current static migrations only.

The HTTP selector x-hospital and Socket.IO auth.hospital are routing hints. An absent selector defaults to legacy. The catalog validates status and expiry. AsyncLocalStorage selects a schema-bound Prisma client, including for transactional SQL. Authenticated requests check JWT hospital, user, role, session and permissions. Refresh credentials, challenge digests and documents are stored inside the selected schema. Existing public data such as the anonymous token queue remains public per hospital. Authenticated and public rooms use workspace prefixes. The dispatcher re-enters each durable workspace separately. Demo mutations use immediate dispatch. HTTP responses disable storage, client caches clear on login/logout and new hospital registration sessions reload. Credentials are independent per hospital.

The local service account can create and access schemas. This is application-enforced isolation with shared database credentials. Before public hosting review least privilege, limit concurrent provisioning and database pools, protect backups, review all existing seed accounts, configure HTTPS and mail, test multiple API replicas and assess privacy obligations. The in-process cleanup timer checks expired demo schemas every 30 seconds and removes only expired, non-registered, generated demo schemas. Operator suspension denies subsequent requests. Socket status is rechecked every ten seconds. Reactivation can resume unexpired sessions. Payment webhooks remain legacy-only until a dedicated provider binding exists. No external file storage, malware scanning or production deployment was verified.

## Windows PowerShell

Use the project root. Preserve existing secrets. Configure apps/api/.env with DATABASE_URL pointing to the intended public schema on 127.0.0.1 port 5435, API_PORT=4100, API_HOST=127.0.0.1, API_PREFIX=api/v1, CORS_ORIGIN and WEB_ORIGIN set to http://localhost:3000, strong private JWT_ACCESS_SECRET, AUTH_CODE_SECRET and QR_HMAC_SECRET. Supply RESEND_API_KEY and AUTH_FROM_EMAIL for new owner verification. SMS needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM. Keep HOSPITAL_SETUP_SECRET unset except during initial legacy installation. In apps/web/.env.local set NEXT_PUBLIC_API_URL=http://localhost:4100/api/v1 and NEXT_PUBLIC_WS_URL=http://localhost:4100. Never put API secrets in public variables.

With dependencies installed and the app stopped, run the following once. If PostgreSQL already answers on port 5435, skip starting it.

```powershell
Set-Location 'C:\Users\Harsh Vardhan Maurya\OneDrive\Desktop\hospital-web'
$pg = 'C:\Program Files\PostgreSQL\16\bin'
& "$pg\pg_isready.exe" -h 127.0.0.1 -p 5435
if ($LASTEXITCODE -eq 2) { & "$pg\pg_ctl.exe" -D D:/niramaya-hms/pgdata -l D:/niramaya-hms/postgres.log -o "-p 5435 -h 127.0.0.1" start }
npm.cmd run build:shared
npm.cmd run db:generate
npm.cmd --workspace=@niramaya/api run prisma:deploy
```

Use separate root PowerShell windows. Start one process per port.

```powershell
npm.cmd run dev:api
```

```powershell
npm.cmd run dev:web
```

Optional local database operator commands from the repository root follow. The lifecycle commands accept a generated workspace ID returned by list. Access requires database credentials. Protect the operator shell.

```powershell
node --env-file=apps/api/.env apps/api/prisma/platform.cjs list
node --env-file=apps/api/.env apps/api/prisma/platform.cjs history
# Replace the command and ID as appropriate
# node --env-file=apps/api/.env apps/api/prisma/platform.cjs suspend <id>
# node --env-file=apps/api/.env apps/api/prisma/platform.cjs activate <id>
# node --env-file=apps/api/.env apps/api/prisma/platform.cjs expire-demo <id>
Set-Location apps/api
../../node_modules/.bin/prisma.cmd studio --port 5557 --browser none
```

## Evidence and file map

[Sign in](screens/hospitals/login.jpg) · [Register](screens/hospitals/register.jpg) · [Profile](screens/hospitals/profile.jpg) · [Hours](screens/hospitals/hours.jpg) · [New dashboard](screens/hospitals/dashboard.jpg) · [Reminder](screens/hospitals/reminder.jpg) · [Demo entry](screens/hospitals/demo.jpg) · [Synthetic tour](screens/hospitals/tour.jpg)

- Database and backend changes cover apps/api/prisma/{schema.prisma,seed.ts,platform.cjs,migrations/20261221040000_workspaces/migration.sql}, apps/api/src/{main.ts,database/{database.module,workspaces,synthetic}.ts,common/guards/jwt-auth.guard.ts,realtime/realtime.gateway.ts,outbox/outbox.service.ts}, modules/auth/{hospital.controller,auth.controller,auth.service,auth.module,jwt.strategy,staff.service,security.service}.ts and modules/billing/billing.service.ts.
- Frontend changes cover apps/web/src/lib/{api.ts,socket.ts,auth-context.tsx}, components/{access-flow,dashboard-shell,hospital-picker,start}.tsx, app/system.css and pages for home, login, registration, demo, forgot-login, onboarding, dashboard and patient.
- Scripts and evidence include both root and API package.json, .env.example, tests/{setup.cjs,lint.cjs,e2e.mjs,browser.mjs,hospitals.mjs,hospital-browser.mjs}, .qa/quality/package*.json, documentation and screenshots. Run npm.cmd ci --prefix .qa/quality --workspaces=false --ignore-scripts for isolated lint dependencies. See [test report](TEST_REPORT.md).

