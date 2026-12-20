import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { Gender } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { generateOpaqueRef } from '../../common/utils/crypto.util';
import { REALTIME_EVENTS } from '@niramaya/shared';

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  async list(search?: string, page = 1, limit = 25) {
    const skip = (page - 1) * limit;
    const where = search
      ? {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' as const } },
            { mrn: { contains: search, mode: 'insensitive' as const } },
            { phone: { contains: search } },
          ],
        }
      : {};

    const [items, total] = await Promise.all([
      this.prisma.patient.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          mrn: true,
          qrRefToken: true,
          fullName: true,
          phone: true,
          gender: true,
          bloodGroup: true,
          dateOfBirth: true,
          allergies: true,
          chronicConditions: true,
          isSyntheticDemo: true,
          createdAt: true,
        },
      }),
      this.prisma.patient.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  async getPatient360(patientId: string, actor: AuthenticatedUser) {
    // Horizontal privilege escalation guard: patients can only view their own record
    if (actor.role === 'PATIENT' && actor.patientId !== patientId) {
      throw new ForbiddenException('You can only access your own medical profile');
    }

    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      include: {
        consents: true,
        familyLinks: true,
        vitals: { orderBy: { recordedAt: 'desc' }, take: 10 },
        appointments: {
          orderBy: { scheduledDate: 'desc' },
          take: 15,
          include: {
            doctor: { include: { employee: { select: { user: { select: { fullName: true } } } } } },
            department: { select: { name: true } },
            queueToken: true,
          },
        },
        consultations: {
          orderBy: { startedAt: 'desc' },
          take: 15,
          include: {
            doctor: { include: { employee: { select: { user: { select: { fullName: true } } } } } },
            prescriptions: { include: { items: true } },
          },
        },
        labOrders: {
          orderBy: { createdAt: 'desc' },
          take: 15,
          include: { items: { include: { test: true } }, reports: { orderBy: { version: 'desc' } } },
        },
        radiologyOrders: { orderBy: { createdAt: 'desc' }, take: 10 },
        admissions: { orderBy: { admittedAt: 'desc' }, take: 10, include: { bed: { include: { ward: true } } } },
        invoices: { orderBy: { createdAt: 'desc' }, take: 15, include: { items: true, payments: true } },
      },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    // Audit sensitive medical record access
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.userId,
        actorRole: actor.role,
        action: 'PATIENT_RECORD_VIEWED',
        entityType: 'Patient',
        entityId: patient.id,
      },
    });

    // Filter unverified drafts from patient portal view
    if (actor.role === 'PATIENT') {
      patient.consultations = patient.consultations.map((c) => ({
        ...c,
        aiDraftNote: null,
        prescriptions: c.prescriptions.filter((p) => ['APPROVED', 'DISPENSED'].includes(p.status)),
      }));
      patient.labOrders = patient.labOrders.map((o) => ({
        ...o,
        reports: o.reports.filter((r) => r.isVerified && r.releasedToPt),
      }));
    }

    return patient;
  }

  async create(
    input: {
      fullName: string;
      phone: string;
      email?: string;
      gender?: Gender;
      bloodGroup?: string;
      dateOfBirth?: string;
      address?: string;
      allergies?: string[];
      chronicConditions?: string[];
      emergencyContactName?: string;
      emergencyContactPhone?: string;
    },
    actor: AuthenticatedUser,
  ) {
    const { patient, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21009)`;
      const count = await tx.patient.count();
      const mrn = `NCH-${new Date().getFullYear()}-${String(count + 1001).padStart(6, '0')}`;

      const created = await tx.patient.create({
        data: {
          mrn,
          qrRefToken: generateOpaqueRef('QR'),
          fullName: input.fullName,
          phone: input.phone,
          email: input.email || null,
          gender: input.gender || Gender.UNDISCLOSED,
          bloodGroup: input.bloodGroup,
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
          address: input.address,
          allergies: input.allergies || [],
          chronicConditions: input.chronicConditions || [],
          emergencyContactName: input.emergencyContactName,
          emergencyContactPhone: input.emergencyContactPhone,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'PATIENT_CREATED',
          entityType: 'Patient',
          entityId: created.id,
        },
      });

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.PATIENT_REGISTERED,
        targetRooms: ['clinical', 'role:RECEPTIONIST', 'management'],
        payload: { patientId: created.id, mrn: created.mrn, registeredAt: new Date().toISOString() },
      });

      return { patient: created, outboxEvent: evt };
    });

    await this.outbox.publishImmediate(outboxEvent.id);
    return patient;
  }

  async updateConsent(patientId: string, scope: string, granted: boolean, actor: AuthenticatedUser) {
    if (actor.role === 'PATIENT' && actor.patientId !== patientId) {
      throw new ForbiddenException();
    }
    return this.prisma.patientConsent.upsert({
      where: { patientId_scope: { patientId, scope } },
      update: { granted, revokedAt: granted ? null : new Date(), grantedAt: new Date() },
      create: { patientId, scope, granted },
    });
  }
}
