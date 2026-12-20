# Real-Time Event Catalog (Socket.IO)

All real-time events originate from the **Transactional Outbox** (`OutboxEvent` table) after PostgreSQL commits the authoritative transaction.

## Connection & Authentication

- Namespace: `/realtime`
- Public TV / Live Token Tracker uses an explicit unauthenticated **read-only** subscription to `public:queue` (emits **token numbers, status, department, and doctor display name only** — zero PHI).
- Authenticated clients pass a valid JWT in `handshake.auth.token`. Upon verification, the server joins the socket to authorized rooms only:
  - `role:{ROLE}`
  - `user:{userId}`
  - `patient:{patientId}` (for `PATIENT` users)
  - `dept:{departmentId}` (for clinical staff assigned to a department)
  - `management` (for `CHIEF_DOCTOR_OWNER`, `HR_MANAGER`, `ACCOUNTANT`, `INVENTORY_MANAGER`)
  - `clinical` (for `CHIEF_DOCTOR_OWNER`, `DOCTOR`, `NURSE`, `RECEPTIONIST`)

## Envelope Format

```json
{
  "eventId": "uuid-v4",
  "eventName": "queue.token_updated",
  "occurredAt": "2026-12-20T14:20:00.000Z",
  "version": 1,
  "payload": {}
}
```

Clients **must** deduplicate by `eventId` and trigger an authoritative REST refetch upon `reconnect`.

## Event Definitions

| Event Name | Trigger | Authorized Rooms | Public-Safe? | Key Payload |
|---|---|---|---|---|
| `patient.registered` | New patient created | `clinical`, `role:RECEPTIONIST`, `management` | No | `patientId`, `mrn`, `registeredAt` |
| `appointment.booked` | Appointment created | `clinical`, `user:{doctorUserId}`, `patient:{patientId}`, `management` | No | `appointmentId`, `doctorId`, `scheduledAt`, `status` |
| `appointment.cancelled` | Appointment cancelled | `clinical`, `user:{doctorUserId}`, `patient:{patientId}`, `public:queue` | Partial | `appointmentId`, `tokenNumber`, `status` |
| `queue.token_generated` | Patient checked in / walk-in token | `clinical`, `user:{doctorUserId}`, `patient:{patientId}`, `public:queue` | Token only | `tokenNumber`, `doctorId`, `department`, `status`, `etaMinutes` |
| `queue.token_updated` | Called / in-consultation / missed / recalled / completed / emergency | `clinical`, `user:{doctorUserId}`, `patient:{patientId}`, `public:queue` | Token only | `tokenNumber`, `previousStatus`, `status`, `currentToken`, `nextToken`, `etaMinutes` |
| `consultation.started` | Doctor begins consultation | `clinical`, `user:{doctorUserId}`, `patient:{patientId}` | No | `consultationId`, `appointmentId`, `tokenNumber` |
| `consultation.completed` | Consultation finalized | `clinical`, `user:{doctorUserId}`, `patient:{patientId}`, `management` | No | `consultationId`, `appointmentId`, `tokenNumber` |
| `prescription.approved` | Doctor digitally approves Rx | `user:{doctorUserId}`, `role:PHARMACIST`, `patient:{patientId}` | No | `prescriptionId`, `patientId`, `itemCount` |
| `lab.order_created` | Doctor requests lab tests | `role:LAB_TECHNICIAN`, `user:{doctorUserId}` | No | `labOrderId`, `priority`, `testCount` |
| `lab.report_verified` | Authorized verifier approves report | `user:{doctorUserId}`, `role:LAB_TECHNICIAN`, `patient:{patientId}` (if released) | No | `labOrderId`, `reportId`, `version`, `verifiedAt` |
| `radiology.order_updated` | Study scheduled / report verified | `role:RADIOLOGIST`, `user:{doctorUserId}`, `patient:{patientId}` (if verified) | No | `radiologyOrderId`, `status` |
| `pharmacy.order_updated` | Dispense / status changed | `role:PHARMACIST`, `role:ACCOUNTANT`, `management`, `patient:{patientId}` | No | `orderId`, `status` |
| `payment.succeeded` | Verified payment committed | `role:ACCOUNTANT`, `management`, `patient:{patientId}` | No | `invoiceId`, `paymentId`, `amountMinor`, `method` |
| `admission.updated` | Patient admitted / transferred / discharged | `clinical`, `management` | No | `admissionId`, `wardId`, `bedId`, `status` |
| `bed.status_changed` | Bed becomes available / occupied / cleaning / maintenance | `clinical`, `management` | No | `bedId`, `wardId`, `bedCode`, `status` |
| `attendance.punched` | Valid QR check-in / check-out / correction | `role:HR_MANAGER`, `management`, `user:{employeeUserId}` | No | `employeeId`, `action`, `punchedAt`, `isLate` |
| `task.updated` | Task created / reassigned / completed / escalated | `user:{assigneeUserId}`, `management`, `dept:{departmentId}` | No | `taskId`, `status`, `priority` |
| `mar.recorded` | Medication administered / missed / delayed | `role:NURSE`, `clinical`, `user:{doctorUserId}` | No | `scheduleId`, `status`, `recordedAt` |
| `inventory.alert` | Low stock / expiry / equipment alert | `role:INVENTORY_MANAGER`, `role:PHARMACIST`, `management` | No | `entityType`, `entityId`, `severity`, `message` |
| `notification.created` | New in-app notification | `user:{recipientUserId}` | No | `notificationId`, `title`, `category`, `unreadCount` |
| `ambulance.requested` | Emergency ambulance request | `role:RECEPTIONIST`, `clinical`, `management` | No | `requestId`, `status`, `severity` |
