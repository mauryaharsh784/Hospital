# Entity-Relationship Diagram (PostgreSQL / Prisma)

```mermaid
erDiagram
    Role ||--o{ RolePermission : grants
    Permission ||--o{ RolePermission : assigned
    Role ||--o{ User : has
    User ||--o| Employee : profile
    User ||--o| Patient : portal
    User ||--o{ RefreshToken : sessions
    User ||--o{ Notification : receives
    User ||--o{ AuditLog : performs

    Department ||--o{ Doctor : houses
    Department ||--o{ Employee : assigns
    Department ||--o{ Ward : contains
    Employee ||--o| Doctor : practices_as

    Patient ||--o{ PatientConsent : grants
    Patient ||--o{ PatientFamilyLink : shares_with
    Patient ||--o{ Appointment : books
    Patient ||--o{ Consultation : attends
    Patient ||--o{ Admission : stays
    Patient ||--o{ Invoice : billed

    Doctor ||--o{ DoctorSchedule : defines
    Doctor ||--o{ Appointment : sees
    Doctor ||--o{ Consultation : conducts
    Doctor ||--o{ Prescription : signs

    Appointment ||--o| QueueToken : generates
    Appointment ||--o| Consultation : starts
    Consultation ||--o{ ClinicalDocumentVersion : snapshots
    Consultation ||--o{ VitalRecord : captures
    Consultation ||--o{ Prescription : produces
    Consultation ||--o{ LabOrder : orders
    Consultation ||--o{ RadiologyOrder : orders

    Prescription ||--o{ PrescriptionItem : lists
    Prescription ||--o{ PharmacyOrder : routes_to
    Prescription ||--o{ MedicationSchedule : schedules

    Medicine ||--o{ MedicineBatch : stocked_in
    MedicineBatch ||--o{ InventoryTransaction : tracks
    PharmacyOrder ||--o{ DispenseRecord : fulfills

    LabTestCatalog ||--o{ LabOrderItem : defines
    LabOrder ||--o{ LabOrderItem : contains
    LabOrder ||--o{ LabReport : versions

    Ward ||--o{ Bed : contains
    Bed ||--o{ Admission : allocates
    Admission ||--o{ BedTransfer : moves
    Admission ||--o{ WardRound : reviewed_by
    Admission ||--o{ MedicationSchedule : inpatient_meds
    MedicationSchedule ||--o{ MedicationAdministration : logs

    Employee ||--o{ AttendanceRecord : punches
    Shift ||--o{ Employee : assigned_shift
    Employee ||--o{ LeaveRequest : requests
    Employee ||--o{ PayrollRecord : paid
    Employee ||--o{ StaffTask : assigned_tasks

    Invoice ||--o{ InvoiceItem : itemizes
    Invoice ||--o{ Payment : settles
    Payment ||--o{ Refund : reverses
```

## Key Data Integrity Constraints

- **Unique Tokens**: `@@unique([doctorId, queueDate, sequenceNumber])` and unique human-readable `tokenCode` per day.
- **No Double Bed Allocation**: Atomic conditional update inside PostgreSQL transaction ensuring `Bed.status == 'AVAILABLE'` and partial unique constraint concept on active `Admission` per `bedId`.
- **Money in Minor Units**: All financial amounts stored as integer `BigInt`/`Int` in `paise` (INR × 100) — zero floating-point rounding drift.
- **Idempotency**: `Payment.idempotencyKey @unique`, `AttendanceChallenge.nonce @unique`, `OutboxEvent.dedupeKey @unique`.
- **Immutable History**: Clinical document versions, financial refunds/adjustments, and MAR administration logs are append-only; never silently deleted.
- **Soft/Status Transitions**: Users, patients, medicines, and employees use status flags rather than destructive deletes where history exists.
