import { Injectable, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma, PrescriptionStatus, TokenStatus, AppointmentStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { sha256Hex } from '../../common/utils/crypto.util';
import { REALTIME_EVENTS } from '@niramaya/shared';

export interface RxItemInput {
  medicineId?: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  route?: string;
  instructions?: string;
  quantity?: number;
}

@Injectable()
export class ClinicalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  private checkDoctor(actor: AuthenticatedUser, doctorId: string) {
    if (actor.role === 'DOCTOR' && actor.doctorId !== doctorId) throw new ForbiddenException('Not your consultation');
  }

  async openWorkspace(appointmentId: string, actor: AuthenticatedUser) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        patient: {
          include: {
            vitals: { orderBy: { recordedAt: 'desc' }, take: 5 },
            consultations: {
              orderBy: { startedAt: 'desc' },
              take: 8,
              include: {
                doctor: { include: { employee: { select: { user: { select: { fullName: true } } } } } },
                prescriptions: { include: { items: true } },
              },
            },
            labOrders: {
              orderBy: { createdAt: 'desc' },
              take: 10,
              include: { items: { include: { test: true } }, reports: { orderBy: { version: 'desc' } } },
            },
            radiologyOrders: { orderBy: { createdAt: 'desc' }, take: 5 },
            invoices: { orderBy: { createdAt: 'desc' }, take: 5 },
          },
        },
        doctor: {
          include: {
            employee: { select: { userId: true, user: { select: { fullName: true } } } },
            department: true,
            rxTemplates: true,
          },
        },
        queueToken: true,
        consultation: {
          include: {
            prescriptions: { include: { items: true }, orderBy: { createdAt: 'desc' } },
            versions: { orderBy: { versionNumber: 'desc' }, take: 10 },
            vitals: { orderBy: { recordedAt: 'desc' }, take: 3 },
          },
        },
      },
    });
    if (!appt) throw new NotFoundException('Appointment not found');

    this.checkDoctor(actor, appt.doctorId);
    if (appt.status === 'CANCELLED') throw new BadRequestException('Appointment cancelled');
    let consultation = appt.consultation;
    if (!consultation) {
      const { created, outboxEvent } = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(21002)`;
        const latest = await tx.appointment.findUniqueOrThrow({
          where: { id: appointmentId }, include: { consultation: true, queueToken: true },
        });
        if (latest.consultation || latest.status === 'CANCELLED' || latest.queueToken?.id !== appt.queueToken?.id) {
          throw new BadRequestException('Appointment changed. Reload the workspace.');
        }
        // Prevent multiple concurrent consultations for the same doctor
        if (appt.queueToken) {
          const activeOther = await tx.queueToken.findFirst({
            where: {
              doctorId: appt.doctorId,
              queueDate: appt.scheduledDate,
              status: TokenStatus.IN_CONSULTATION,
              id: { not: appt.queueToken.id },
            },
          });
          if (activeOther) {
            throw new BadRequestException(
              `Finish active token ${activeOther.tokenCode} before starting another consultation.`,
            );
          }
          await tx.queueToken.update({
            where: { id: appt.queueToken.id },
            data: { status: TokenStatus.IN_CONSULTATION, startedAt: new Date() },
          });
        }

        await tx.appointment.update({
          where: { id: appt.id },
          data: { status: AppointmentStatus.IN_CONSULTATION },
        });

        const c = await tx.consultation.create({
          data: {
            appointmentId: appt.id,
            patientId: appt.patientId,
            doctorId: appt.doctorId,
            chiefComplaint: appt.chiefComplaint || '',
            status: 'IN_PROGRESS',
          },
          include: {
            prescriptions: { include: { items: true } },
            versions: true,
            vitals: true,
          },
        });

        const evt = await this.outbox.enqueue(tx, {
          eventName: REALTIME_EVENTS.CONSULTATION_STARTED,
          targetRooms: ['clinical', 'public:queue', `user:${appt.doctor.employee.userId}`, `patient:${appt.patientId}`],
          payload: {
            consultationId: c.id,
            appointmentId: appt.id,
            tokenCode: appt.queueToken?.tokenCode ?? null,
          },
        });

        return { created: c, outboxEvent: evt };
      });
      await this.outbox.publishImmediate(outboxEvent.id);
      consultation = created;
    }

    const [medicines, labCatalog] = await Promise.all([
      this.prisma.medicine.findMany({
        where: { isActive: true },
        include: { batches: { where: { quantityOnHand: { gt: 0 }, expiryDate: { gt: new Date() } } } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.labTestCatalog.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
    ]);

    return {
      appointment: appt,
      consultation,
      patient: appt.patient,
      templates: appt.doctor.rxTemplates,
      medicines: medicines.map((m) => ({
        id: m.id,
        name: m.name,
        genericName: m.genericName,
        form: m.form,
        strength: m.strength,
        unitPriceMinor: m.unitPriceMinor,
        availableQty: m.batches.reduce((s, b) => s + b.quantityOnHand, 0),
      })),
      labCatalog,
      clinicalSafetyNotice: {
        drugInteractionProvider: 'NOT_CONNECTED',
        message: 'Verify allergies & interactions using validated clinical references before approving prescriptions.',
      },
      openedBy: actor.userId,
    };
  }

  async autosaveDraft(
    consultationId: string,
    payload: {
      chiefComplaint?: string;
      historyNotes?: string;
      examinationNotes?: string;
      assessmentNotes?: string;
      diagnosis?: string;
      planNotes?: string;
      referralDept?: string;
      referralNotes?: string;
      followUpDate?: string;
    },
    actor: AuthenticatedUser,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21007, hashtext(${consultationId}))`;
      const existing = await tx.consultation.findUnique({ where: { id: consultationId } });
      if (existing) this.checkDoctor(actor, existing.doctorId);
      if (existing && existing.status !== 'IN_PROGRESS') throw new BadRequestException('Consultation is closed');
      if (!existing) throw new NotFoundException('Consultation not found');

      const updated = await tx.consultation.update({
        where: { id: consultationId },
        data: {
          ...payload,
          followUpDate: payload.followUpDate ? new Date(payload.followUpDate) : existing.followUpDate,
        },
      });

      const lastVer = await tx.clinicalDocumentVersion.findFirst({
        where: { consultationId },
        orderBy: { versionNumber: 'desc' },
      });

      await tx.clinicalDocumentVersion.create({
        data: {
          consultationId,
          versionNumber: (lastVer?.versionNumber || 0) + 1,
          snapshot: payload as Prisma.InputJsonValue,
          savedById: actor.userId,
        },
      });

      return updated;
    });
  }

  /**
   * Generates a structured editable documentation draft from clinician-supplied notes.
   * NEVER diagnoses, prescribes, or approves clinical decisions automatically.
   */
  generateStructuredDraft(rawNotes: string) {
    const cleaned = (rawNotes || '').trim();
    if (!cleaned) {
      return {
        isDraft: true,
        requiresClinicianApproval: true,
        source: 'RULE_BASED_TEMPLATE',
        draft: 'SOAP Draft:\n- Subjective: [Enter patient-reported symptoms]\n- Objective: [Enter exam & vitals]\n- Assessment: [Clinician to complete]\n- Plan: [Clinician to complete]',
      };
    }
    return {
      isDraft: true,
      requiresClinicianApproval: true,
      source: 'RULE_BASED_STRUCTURING',
      draft: `SOAP Draft (Clinician Review Required — Not a Diagnosis):\n- Subjective: ${cleaned}\n- Objective: [Verify vitals & physical exam findings]\n- Assessment: [Enter clinician assessment]\n- Plan: [Confirm prescriptions, investigations & follow-up]`,
    };
  }

  async recordVitals(
    patientId: string,
    consultationId: string | null,
    input: {
      bloodPressure?: string;
      pulseBpm?: number;
      temperatureC?: number;
      spo2Percent?: number;
      weightKg?: number;
      heightCm?: number;
    },
    actor: AuthenticatedUser,
  ) {
    if (consultationId) {
      const consult = await this.prisma.consultation.findUnique({ where: { id: consultationId } });
      if (!consult || consult.patientId !== patientId) throw new BadRequestException('Consultation mismatch');
      this.checkDoctor(actor, consult.doctorId);
    }
    return this.prisma.vitalRecord.create({
      data: {
        patientId,
        consultationId: consultationId || undefined,
        ...input,
        recordedById: actor.userId,
      },
    });
  }

  async approvePrescription(
    input: {
      consultationId: string;
      generalAdvice?: string;
      items: RxItemInput[];
    },
    actor: AuthenticatedUser,
  ) {
    if (!input.items || input.items.length === 0) {
      throw new BadRequestException('Prescription must include at least one medicine');
    }

    const { prescription, outboxEvents } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21007, hashtext(${input.consultationId}))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21008)`;
      const consult = await tx.consultation.findUnique({
        where: { id: input.consultationId },
        include: { patient: true, doctor: { include: { employee: true } } },
      });
      if (!consult) throw new NotFoundException('Consultation not found');

      this.checkDoctor(actor, consult.doctorId);
      if (consult.status !== 'IN_PROGRESS') throw new BadRequestException('Consultation is closed');
      for (const item of input.items) {
        if (!item || ![item.medicineName, item.dosage, item.frequency, item.duration].every(v => typeof v === 'string' && v.trim()) ||
            (item.quantity !== undefined && (!Number.isSafeInteger(item.quantity) || item.quantity < 1))) {
          throw new BadRequestException('Invalid prescription item');
        }
      }
      const rxCount = await tx.prescription.count();
      const rxNumber = `RX-${new Date().getFullYear()}-${String(rxCount + 1001).padStart(5, '0')}`;
      const signatureHash = sha256Hex(
        `${rxNumber}|${consult.patientId}|${consult.doctorId}|${JSON.stringify(input.items)}|${Date.now()}`,
      );

      // Supersede any existing approved Rx on same consultation without deleting history
      const prevApproved = await tx.prescription.findMany({
        where: { consultationId: consult.id, status: {in:[PrescriptionStatus.APPROVED,PrescriptionStatus.DISPENSED]} },
      });
      const version = await tx.prescription.count({ where: { consultationId: consult.id } }) + 1;
      if (prevApproved.length > 0) {
        await tx.prescription.updateMany({
          where: { consultationId: consult.id, status: {in:[PrescriptionStatus.APPROVED,PrescriptionStatus.DISPENSED]} },
          data: { status: PrescriptionStatus.SUPERSEDED },
        });
        await tx.pharmacyOrder.updateMany({
          where: { prescriptionId: { in: prevApproved.map(p => p.id) }, status: 'PENDING' },
          data: { status: 'CANCELLED' },
        });
        // Cancel only FUTURE unadministered schedules so history remains intact
        await tx.medicationSchedule.updateMany({
          where: {
            prescriptionId: { in: prevApproved.map((p) => p.id) },
            status: { in: ['SCHEDULED', 'DELAYED'] },
            scheduledFor: { gt: new Date() },
          },
          data: { status: 'CANCELLED', superseded: true },
        });
      }

      const rx = await tx.prescription.create({
        data: {
          rxNumber,
          consultationId: consult.id,
          patientId: consult.patientId,
          doctorId: consult.doctorId,
          version,
          status: PrescriptionStatus.APPROVED,
          generalAdvice: input.generalAdvice,
          signatureHash,
          approvedAt: new Date(),
          items: {
            create: input.items.map((it) => ({
              medicineId: it.medicineId || null,
              medicineName: it.medicineName,
              dosage: it.dosage,
              frequency: it.frequency,
              duration: it.duration,
              route: it.route || 'Oral',
              instructions: it.instructions,
              quantity: it.quantity || 1,
            })),
          },
        },
        include: { items: true },
      });

      // Automatically route to Pharmacy queue
      const poCount = await tx.pharmacyOrder.count();
      const pharmOrder = await tx.pharmacyOrder.create({
        data: {
          orderNumber: `PHM-${new Date().getFullYear()}-${String(poCount + 101).padStart(4, '0')}`,
          prescriptionId: rx.id,
          patientId: consult.patientId,
          status: 'PENDING',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'PRESCRIPTION_APPROVED',
          entityType: 'Prescription',
          entityId: rx.id,
          metadata: { rxNumber, version, signatureHash },
        },
      });

      const evt1 = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.PRESCRIPTION_APPROVED,
        targetRooms: ['role:PHARMACIST', `user:${consult.doctor.employee.userId}`, `patient:${consult.patientId}`],
        payload: {
          prescriptionId: rx.id,
          rxNumber,
          pharmacyOrderId: pharmOrder.id,
          itemCount: rx.items.length,
        },
      });

      return { prescription: rx, outboxEvents: [evt1] };
    });

    for (const evt of outboxEvents) {
      await this.outbox.publishImmediate(evt.id);
    }
    return prescription;
  }

  async completeConsultation(consultationId: string, actor: AuthenticatedUser) {
    const { consult, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21007, hashtext(${consultationId}))`;
      const existing = await tx.consultation.findUnique({
        where: { id: consultationId },
        include: { appointment: { include: { queueToken: true, department: true } }, doctor: { include: { employee: true } } },
      });
      if (!existing) throw new NotFoundException('Consultation not found');

      this.checkDoctor(actor, existing.doctorId);
      if (existing.status !== 'IN_PROGRESS') throw new BadRequestException('Consultation is closed');
      const updated = await tx.consultation.update({
        where: { id: consultationId },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });

      if (existing.appointment) {
        await tx.appointment.update({
          where: { id: existing.appointment.id },
          data: { status: AppointmentStatus.COMPLETED },
        });
        if (existing.appointment.queueToken) {
          await tx.queueToken.update({
            where: { id: existing.appointment.queueToken.id },
            data: { status: TokenStatus.COMPLETED, completedAt: new Date(), estimatedWaitMinutes: 0 },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'CONSULTATION_COMPLETED',
          entityType: 'Consultation',
          entityId: consultationId,
        },
      });

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.CONSULTATION_COMPLETED,
        targetRooms: ['public:queue', 'clinical', 'management', `patient:${existing.patientId}`, `user:${existing.doctor.employee.userId}`],
        isPublic: true,
        payload: {
          consultationId,
          appointmentId: existing.appointmentId,
          tokenCode: existing.appointment?.queueToken?.tokenCode ?? null,
          status: 'COMPLETED',
        },
      });

      return { consult: updated, outboxEvent: evt };
    });

    await this.outbox.publishImmediate(outboxEvent.id);
    return consult;
  }
}
