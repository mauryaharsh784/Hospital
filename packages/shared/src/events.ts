export const REALTIME_EVENTS = {
  PATIENT_REGISTERED: 'patient.registered',
  APPOINTMENT_BOOKED: 'appointment.booked',
  APPOINTMENT_CANCELLED: 'appointment.cancelled',
  QUEUE_TOKEN_GENERATED: 'queue.token_generated',
  QUEUE_TOKEN_UPDATED: 'queue.token_updated',
  CONSULTATION_STARTED: 'consultation.started',
  CONSULTATION_COMPLETED: 'consultation.completed',
  PRESCRIPTION_APPROVED: 'prescription.approved',
  LAB_ORDER_CREATED: 'lab.order_created',
  LAB_REPORT_VERIFIED: 'lab.report_verified',
  RADIOLOGY_ORDER_UPDATED: 'radiology.order_updated',
  PHARMACY_ORDER_UPDATED: 'pharmacy.order_updated',
  PAYMENT_SUCCEEDED: 'payment.succeeded',
  ADMISSION_UPDATED: 'admission.updated',
  BED_STATUS_CHANGED: 'bed.status_changed',
  ATTENDANCE_PUNCHED: 'attendance.punched',
  TASK_UPDATED: 'task.updated',
  MAR_RECORDED: 'mar.recorded',
  INVENTORY_ALERT: 'inventory.alert',
  NOTIFICATION_CREATED: 'notification.created',
  AMBULANCE_REQUESTED: 'ambulance.requested',
} as const;

export type RealtimeEventName =
  (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];

export interface RealtimeEnvelope<TPayload = Record<string, unknown>> {
  eventId: string;
  eventName: RealtimeEventName;
  occurredAt: string;
  version: number;
  payload: TPayload;
}

export interface PublicQueueSnapshotItem {
  tokenCode: string;
  doctorId: string;
  doctorName: string;
  departmentName: string;
  status: string;
  estimatedWaitMinutes: number | null;
  priority: 'NORMAL' | 'EMERGENCY';
  queuePosition: number;
}
