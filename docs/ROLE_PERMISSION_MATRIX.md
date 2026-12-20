# Role-Permission Matrix — Niramaya Care Hospital OS

All permissions are enforced on the **backend** via `@RequirePermissions(...)` and `PermissionsGuard`. Frontend navigation and button visibility mirror these grants for UX convenience only.

Legend: `FULL` = Create/Read/Update/Approve/Manage | `RW` = Create/Read/Update | `R` = Read (scoped) | `OWN` = Own records / assigned only | `-` = Denied

| Permission Domain | Chief Doctor / Owner | Doctor | Receptionist | Nurse | Pharmacist | Lab Tech | Radiologist | Accountant | HR Manager | Inventory Mgr | Patient |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `workspace:clinical` | FULL | R | R | R | - | - | - | - | - | - | - |
| `workspace:management` | FULL | - | - | - | - | - | - | R | R | R | - |
| `patients:read` | FULL | RW | RW | R | R (Rx) | R (order) | R (order) | R (billing) | - | - | OWN |
| `patients:write` | FULL | RW | RW | - | - | - | - | - | - | - | OWN (profile) |
| `appointments:manage` | FULL | R/OWN | FULL | R | - | - | R (rad) | - | - | - | OWN |
| `queue:manage` | FULL | FULL (own) | FULL | R | - | - | - | - | - | - | Public token |
| `consultations:write` | FULL | FULL (own) | - | R (assigned) | - | - | - | - | - | - | OWN (summary) |
| `prescriptions:approve` | FULL | FULL | - | - | R | - | - | - | - | - | OWN (approved) |
| `prescriptions:dispense` | R | - | - | - | FULL | - | - | - | - | - | - |
| `lab:order` | FULL | FULL | - | - | - | R | - | - | - | - | - |
| `lab:process` | FULL | R | - | - | - | FULL | - | - | - | - | OWN (verified) |
| `lab:verify` | FULL | FULL | - | - | - | - (draft) | - | - | - | - | - |
| `radiology:order` | FULL | FULL | - | - | - | - | R | - | - | - | - |
| `radiology:report` | FULL | R | - | - | - | - | FULL | - | - | - | OWN (verified) |
| `wards:manage` | FULL | RW | R | RW | - | - | - | - | - | - | - |
| `admissions:approve` | FULL | FULL | RW (req) | R | - | - | - | - | - | - | OWN (read) |
| `mar:administer` | FULL | RW (order) | - | FULL | - | - | - | - | - | - | OWN (reminder) |
| `pharmacy:inventory` | FULL | R (avail) | - | - | FULL | - | - | R | - | FULL | - |
| `billing:read` | FULL | R (own consult) | RW (OPD) | - | RW (Rx) | - | - | FULL | - | - | OWN |
| `billing:write` | FULL | - | RW (OPD) | - | RW (Rx) | - | - | FULL | - | - | OWN (pay) |
| `billing:refund` | FULL | - | - | - | - | - | - | FULL (auth) | - | - | - |
| `hr:employees` | FULL | OWN | OWN | OWN | OWN | OWN | OWN | OWN | FULL | OWN | - |
| `attendance:qr` | FULL | OWN | OWN | OWN | OWN | OWN | OWN | OWN | FULL | OWN | - |
| `attendance:correct` | FULL | - | - | - | - | - | - | - | FULL (audit) | - | - |
| `payroll:manage` | FULL (approve) | - | - | - | - | - | - | RW (verify) | RW (prep) | - | - |
| `tasks:manage` | FULL | RW | RW | RW | RW | RW | RW | RW | FULL | RW | - |
| `inventory:hospital` | FULL | - | - | R | R | R | R | R | - | FULL | - |
| `ops:extended` | FULL | R | R (amb) | R | - | - | - | R | R | FULL | - |
| `audit:read` | FULL | - | - | - | - | - | - | R (fin) | R (HR) | - | - |
| `settings:manage` | FULL | - | - | - | - | - | - | - | - | - | - |
| `notifications:own` | FULL | FULL | FULL | FULL | FULL | FULL | FULL | FULL | FULL | FULL | FULL |

## Backend Guard Enforcement Strategy

1. Every protected route uses `JwtAuthGuard` (verifies access token & active user status).
2. `PermissionsGuard` intersects the user's DB role permissions (plus any explicit per-user overrides) with `@RequirePermissions(...)`.
3. Service methods enforce **horizontal scope**:
   - Patients can only query their own `patientId` or an approved `PatientFamilyLink`.
   - Doctors can only finalize consultations/prescriptions assigned to them (unless `CHIEF_DOCTOR_OWNER`).
   - Clinical tasks require clinical roles (`CHIEF_DOCTOR_OWNER`, `DOCTOR`, `NURSE`).
   - Manual attendance corrections require a non-empty `reason` and always emit an immutable `AuditLog`.
