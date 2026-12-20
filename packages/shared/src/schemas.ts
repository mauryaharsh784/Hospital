import { z } from 'zod';

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Email or phone is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const registerPatientSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^[0-9+\-\s]{8,15}$/, 'Enter a valid phone number'),
  email: z.string().email().optional().or(z.literal('')),
  password: z.string().min(8, 'Password must be at least 8 characters').optional(),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNDISCLOSED']).default('UNDISCLOSED'),
  bloodGroup: z.string().max(10).optional(),
  address: z.string().max(300).optional(),
  emergencyContactName: z.string().max(100).optional(),
  emergencyContactPhone: z.string().max(20).optional(),
  preferredLanguage: z.enum(['en', 'hi']).default('en'),
});

export const bookAppointmentSchema = z.object({
  patientId: z.string().min(1).optional(),
  doctorId: z.string().min(1, 'Please select a doctor'),
  departmentId: z.string().min(1).optional(),
  scheduledDate: z.string().min(10, 'Select an appointment date'),
  slotTime: z.string().min(3, 'Select a time slot'),
  visitType: z.enum(['OPD', 'FOLLOW_UP', 'EMERGENCY', 'WALK_IN']).default('OPD'),
  chiefComplaint: z.string().max(400).optional(),
});

export const prescriptionItemSchema = z.object({
  medicineId: z.string().optional(),
  medicineName: z.string().trim().min(1).max(160),
  dosage: z.string().trim().min(1).max(80),
  frequency: z.string().trim().min(1).max(80),
  duration: z.string().trim().min(1).max(60),
  route: z.string().max(40).default('Oral'),
  instructions: z.string().max(240).optional(),
  quantity: z.number().int().positive().default(1),
});

export const ambulanceRequestSchema = z.object({
  callerName: z.string().trim().min(2).max(120),
  callerPhone: z.string().trim().regex(/^[0-9+\-\s]{8,15}$/, 'Valid phone required'),
  pickupAddress: z.string().trim().min(5).max(400),
  severity: z.enum(['CRITICAL', 'URGENT', 'STANDARD']).default('URGENT'),
  notes: z.string().max(400).optional(),
});

export const feedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  category: z.enum(['CARE', 'WAIT_TIME', 'CLEANLINESS', 'BILLING', 'STAFF', 'GENERAL']).default('GENERAL'),
  message: z.string().trim().min(5).max(1000),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterPatientInput = z.infer<typeof registerPatientSchema>;
export type BookAppointmentInput = z.infer<typeof bookAppointmentSchema>;
export type PrescriptionItemInput = z.infer<typeof prescriptionItemSchema>;
export type AmbulanceRequestInput = z.infer<typeof ambulanceRequestSchema>;
export type FeedbackInput = z.infer<typeof feedbackSchema>;
