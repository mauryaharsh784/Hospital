import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { AppointmentStatus, TokenStatus, TokenPriority, VisitType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { REALTIME_EVENTS } from '@niramaya/shared';

@Injectable()
export class QueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  private checkDoctor(actor: AuthenticatedUser, doctorId: string) {
    if (actor.role === 'DOCTOR' && actor.doctorId !== doctorId) throw new ForbiddenException('Not your queue');
  }

  async listAppointments(date?: string, doctorId?: string, actor?: AuthenticatedUser) {
    const targetDate = date || new Date().toISOString().slice(0, 10);
    const where: Record<string, unknown> = { scheduledDate: targetDate };
    if (doctorId) where.doctorId = doctorId;
    if (actor?.role === 'DOCTOR') where.doctorId = actor.doctorId || '__none__';
    if (actor?.role === 'PATIENT') {
      where.patientId = actor.patientId || '__none__';
    }

    return this.prisma.appointment.findMany({
      where,
      include: {
        patient: {
          select: { id: true, mrn: true, fullName: true, phone: true, gender: true, dateOfBirth: true, allergies: true },
        },
        doctor: {
          include: {
            employee: { select: { user: { select: { fullName: true } } } },
            department: { select: { name: true, code: true } },
          },
        },
        queueToken: true,
        consultation: { select: { id: true, status: true } },
      },
      orderBy: [{ slotTime: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async bookAppointment(
    input: {
      patientId?: string;
      doctorId: string;
      scheduledDate: string;
      slotTime: string;
      visitType?: VisitType;
      chiefComplaint?: string;
    },
    actor: AuthenticatedUser,
  ) {
    this.checkDoctor(actor, input.doctorId);
    const resolvedPatientId = actor.role === 'PATIENT' ? actor.patientId : input.patientId;
    if (!resolvedPatientId) {
      throw new BadRequestException('patientId is required');
    }
    if (actor.role === 'PATIENT' && input.patientId && input.patientId !== actor.patientId) {
      throw new ForbiddenException('Patients may only book appointments for themselves');
    }

    const doctor = await this.prisma.doctor.findUnique({
      where: { id: input.doctorId,employee:{user:{isActive:true,role:{code:{in:['DOCTOR','CHIEF_DOCTOR_OWNER']}}}} },
      include: { department: true, employee: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');

    const { appt, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21001)`;
      const count = await tx.appointment.count();
      const created = await tx.appointment.create({
        data: {
          bookingRef: `BK-${new Date().getFullYear()}-${String(count + 101).padStart(4, '0')}`,
          patientId: resolvedPatientId,
          doctorId: doctor.id,
          departmentId: doctor.departmentId,
          scheduledDate: input.scheduledDate,
          slotTime: input.slotTime,
          visitType: input.visitType || VisitType.OPD,
          chiefComplaint: input.chiefComplaint,
          feeMinor: doctor.consultationFee,
          status: AppointmentStatus.BOOKED,
        },
        include: {
          patient: { select: { id: true, fullName: true, mrn: true } },
          doctor: { include: { employee: { select: { user: { select: { fullName: true } } } } } },
        },
      });

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.APPOINTMENT_BOOKED,
        targetRooms: ['clinical', `user:${doctor.employee.userId}`, `patient:${resolvedPatientId}`, 'management'],
        payload: {
          appointmentId: created.id,
          bookingRef: created.bookingRef,
          doctorId: doctor.id,
          scheduledDate: created.scheduledDate,
          status: created.status,
        },
      });

      return { appt: created, outboxEvent: evt };
    });

    await this.outbox.publishImmediate(outboxEvent.id);
    return appt;
  }

  /**
   * Check in a patient and atomically assign the next daily sequence token per doctor.
   */
  async checkIn(appointmentId: string, priority: TokenPriority, actor: AuthenticatedUser) {
    const { token, outboxEvents } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21002)`;
      const appt = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: { department: true, doctor: { include: { employee: true } }, queueToken: true },
      });
      if (!appt) throw new NotFoundException('Appointment not found');
      this.checkDoctor(actor, appt.doctorId);
      if (appt.queueToken) return { token: appt.queueToken, outboxEvents: [] };
      if (appt.status === AppointmentStatus.CANCELLED) {
        throw new BadRequestException('Cannot check in a cancelled appointment');
      }

      const maxToken = await tx.queueToken.findFirst({
        where: { doctorId: appt.doctorId, queueDate: appt.scheduledDate },
        orderBy: { sequenceNumber: 'desc' },
      });
      const nextSeq = (maxToken?.sequenceNumber || 0) + 1;
      // Public tracking uses code and date alone. Keep the doctor's sequence
      // independent while avoiding collisions within a shared department.
      let publicNumber = nextSeq;
      const publicCode = () => `${appt.department.code}-${String(publicNumber).padStart(3, '0')}`;
      const taken = await tx.queueToken.findMany({
        where: { queueDate: appt.scheduledDate, tokenCode: { startsWith: appt.department.code + '-' } },
        select: { tokenCode: true },
      });
      const codes = new Set(taken.map(t => t.tokenCode));
      while (codes.has(publicCode())) publicNumber++;
      const tokenCode = publicCode();

      const waitingCount = await tx.queueToken.count({
        where: { doctorId: appt.doctorId, queueDate: appt.scheduledDate, status: TokenStatus.WAITING },
      });

      const createdToken = await tx.queueToken.create({
        data: {
          appointmentId: appt.id,
          doctorId: appt.doctorId,
          queueDate: appt.scheduledDate,
          sequenceNumber: nextSeq,
          tokenCode,
          priority,
          status: TokenStatus.WAITING,
          estimatedWaitMinutes: Math.max(5, (waitingCount + 1) * appt.doctor.avgConsultMinutes),
        },
      });

      await tx.appointment.update({
        where: { id: appt.id },
        data: { status: AppointmentStatus.CHECKED_IN, checkedInAt: new Date() },
      });

      // Public event carries token metadata ONLY — zero PHI
      const pubEvt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.QUEUE_TOKEN_GENERATED,
        targetRooms: ['public:queue', 'clinical', `user:${appt.doctor.employee.userId}`, `patient:${appt.patientId}`],
        isPublic: true,
        payload: {
          tokenCode: createdToken.tokenCode,
          doctorId: appt.doctorId,
          departmentName: appt.department.name,
          status: createdToken.status,
          priority: createdToken.priority,
          estimatedWaitMinutes: createdToken.estimatedWaitMinutes,
        },
      });

      return { token: createdToken, outboxEvents: [pubEvt] };
    });

    for (const evt of outboxEvents) {
      await this.outbox.publishImmediate(evt.id);
    }
    return token;
  }

  /**
   * Transition token status and optionally prevent multiple simultaneous active consultations per doctor.
   */
  async updateTokenStatus(tokenId: string, newStatus: TokenStatus, actor: AuthenticatedUser) {
    const { updated, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21002)`;
      const token = await tx.queueToken.findUnique({
        where: { id: tokenId },
        include: { appointment: { include: { department: true, doctor: { include: { employee: true } } } } },
      });
      if (!token) throw new NotFoundException('Token not found');

      this.checkDoctor(actor, token.doctorId);
      if (token.status === 'CANCELLED' || token.status === 'COMPLETED') throw new BadRequestException('Token is closed');
      if (newStatus === TokenStatus.IN_CONSULTATION) {
        const activeOther = await tx.queueToken.findFirst({
          where: {
            doctorId: token.doctorId,
            queueDate: token.queueDate,
            status: TokenStatus.IN_CONSULTATION,
            id: { not: token.id },
          },
        });
        if (activeOther) {
          throw new BadRequestException(
            `Doctor already has active token ${activeOther.tokenCode} in consultation. Complete it first.`,
          );
        }
      }

      const data: Record<string, unknown> = { status: newStatus };
      const apptStatusMap: Record<TokenStatus, AppointmentStatus> = {
        WAITING: AppointmentStatus.CHECKED_IN,
        CALLED: AppointmentStatus.CHECKED_IN,
        IN_CONSULTATION: AppointmentStatus.IN_CONSULTATION,
        COMPLETED: AppointmentStatus.COMPLETED,
        MISSED: AppointmentStatus.MISSED,
        CANCELLED: AppointmentStatus.CANCELLED,
      };

      if (newStatus === TokenStatus.CALLED) {
        data.calledAt = new Date();
        if (token.status === TokenStatus.MISSED) data.recallCount = { increment: 1 };
      }
      if (newStatus === TokenStatus.IN_CONSULTATION) data.startedAt = new Date();
      if (newStatus === TokenStatus.COMPLETED) {
        data.completedAt = new Date();
        data.estimatedWaitMinutes = 0;
      }

      const result = await tx.queueToken.update({ where: { id: token.id }, data });
      await tx.appointment.update({
        where: { id: token.appointmentId },
        data: { status: apptStatusMap[newStatus] },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: `TOKEN_${newStatus}`,
          entityType: 'QueueToken',
          entityId: token.id,
          metadata: { tokenCode: token.tokenCode, from: token.status, to: newStatus },
        },
      });

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.QUEUE_TOKEN_UPDATED,
        targetRooms: ['public:queue', 'clinical', `user:${token.appointment.doctor.employee.userId}`, `patient:${token.appointment.patientId}`],
        isPublic: true,
        payload: {
          tokenCode: result.tokenCode,
          doctorId: result.doctorId,
          departmentName: token.appointment.department.name,
          previousStatus: token.status,
          status: result.status,
        },
      });

      return { updated: result, outboxEvent: evt };
    });

    await this.outbox.publishImmediate(outboxEvent.id);
    return updated;
  }

  async cancelAppointment(appointmentId: string, reason: string, actor: AuthenticatedUser) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { queueToken: true, doctor: { include: { employee: true } } },
    });
    if (!appt) throw new NotFoundException('Appointment not found');
    this.checkDoctor(actor, appt.doctorId);
    if (actor.role === 'PATIENT' && appt.patientId !== actor.patientId) {
      throw new ForbiddenException();
    }

    const { updated, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21002)`;
      const current = await tx.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: { queueToken: true } });
      if (!['BOOKED','CHECKED_IN','MISSED'].includes(current.status)) throw new BadRequestException('Cannot cancel this appointment');
      const a = await tx.appointment.update({
        where: { id: appointmentId },
        data: { status: AppointmentStatus.CANCELLED, cancelledReason: reason || 'Cancelled by user' },
      });
      if (current.queueToken) {
        await tx.queueToken.update({
          where: { id: current.queueToken.id },
          data: { status: TokenStatus.CANCELLED },
        });
      }
      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.APPOINTMENT_CANCELLED,
        targetRooms: ['public:queue', 'clinical', `user:${appt.doctor.employee.userId}`, `patient:${appt.patientId}`],
        isPublic: true,
        payload: { appointmentId, tokenCode: current.queueToken?.tokenCode ?? null, status: 'CANCELLED' },
      });
      return { updated: a, outboxEvent: evt };
    });
    await this.outbox.publishImmediate(outboxEvent.id);
    return updated;
  }

  async toggleDoctorBreak(doctorId: string, onBreak: boolean, actor: AuthenticatedUser) {
    this.checkDoctor(actor, doctorId);
    const doc = await this.prisma.doctor.update({
      where: { id: doctorId },
      data: {
        onBreak,
        breakUntil: onBreak ? new Date(Date.now() + 15 * 60000) : null,
      },
    });
    return { doctorId: doc.id, onBreak: doc.onBreak, breakUntil: doc.breakUntil };
  }

  /**
   * Authoritative, non-double-counted live clinical dashboard KPIs from PostgreSQL.
   */
  async getClinicalDashboardStats(date?: string, doctorId?: string) {
    const targetDate = date || new Date().toISOString().slice(0, 10);
    const start = new Date(targetDate+'T00:00:00.000Z');
    if (isNaN(start.getTime())) throw new BadRequestException('Invalid date');
    const day = {gte:start,lt:new Date(start.getTime()+86400000)};
    const apptWhere: Record<string, unknown> = { scheduledDate: targetDate };
    if (doctorId) apptWhere.doctorId = doctorId;

    const [
      appointments,
      pendingLabReports,
      admittedCount,
      recentAudit,
      todayInvoices,
      todayRefunds,
      totalRegisteredToday,
    ] = await Promise.all([
      this.prisma.appointment.findMany({
        where: apptWhere,
        include: { queueToken: true },
      }),
      this.prisma.labOrder.count({ where: { status: { in: ['PENDING', 'SAMPLE_COLLECTED', 'IN_PROGRESS', 'DRAFT_REPORT'] } } }),
      this.prisma.admission.count({ where: { status: 'ADMITTED', ...(doctorId ? { doctorId } : {}) } }),
      this.prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 12 }),
      this.prisma.payment.aggregate({
        where: { status: 'SUCCEEDED', createdAt: day },
        _sum: { amountMinor: true },
      }),
      this.prisma.refund.aggregate({where:{createdAt:day},_sum:{amountMinor:true}}),
      this.prisma.patient.count({
        where: { createdAt: day },
      }),
    ]);

    const statusCounts = {
      totalBooked: appointments.length,
      checkedIn: 0,
      waiting: 0,
      inConsultation: 0,
      completed: 0,
      notCheckedIn: 0,
      cancelled: 0,
      missed: 0,
      emergency: 0,
    };

    let currentToken: string | null = null;
    let nextToken: string | null = null;
    let etaMinutes: number | null = null;

    const sortedTokens = appointments
      .filter((a) => a.queueToken)
      .map((a) => a.queueToken!)
      .sort((a, b) => (a.priority === 'EMERGENCY' ? -1 : 1) - (b.priority === 'EMERGENCY' ? -1 : 1) || a.sequenceNumber - b.sequenceNumber);

    for (const a of appointments) {
      if (a.status === 'BOOKED') statusCounts.notCheckedIn++;
      if (a.status === 'CHECKED_IN') {
        statusCounts.checkedIn++;
        if (a.queueToken?.status === 'WAITING' || a.queueToken?.status === 'CALLED') {
          statusCounts.waiting++;
        }
      }
      if (a.status === 'IN_CONSULTATION') {
        statusCounts.checkedIn++;
        statusCounts.inConsultation++;
      }
      if (a.status === 'COMPLETED') {
        statusCounts.checkedIn++;
        statusCounts.completed++;
      }
      if (a.status === 'CANCELLED') statusCounts.cancelled++;
      if (a.status === 'MISSED') statusCounts.missed++;
      if (a.visitType === 'EMERGENCY' || a.queueToken?.priority === 'EMERGENCY') statusCounts.emergency++;
    }

    const active = sortedTokens.find((t) => t.status === 'IN_CONSULTATION' || t.status === 'CALLED');
    const next = sortedTokens.find((t) => t.status === 'WAITING');
    currentToken = active?.tokenCode ?? null;
    nextToken = next?.tokenCode ?? null;
    etaMinutes = next?.estimatedWaitMinutes ?? null;

    return {
      date: targetDate,
      registeredToday: totalRegisteredToday,
      ...statusCounts,
      remaining: statusCounts.waiting + statusCounts.notCheckedIn + statusCounts.inConsultation,
      currentToken,
      nextToken,
      estimatedWaitMinutes: etaMinutes,
      pendingLabReports,
      admittedPatients: admittedCount,
      todayRevenueMinor: (todayInvoices._sum.amountMinor || 0) - (todayRefunds._sum.amountMinor || 0),
      recentActivity: recentAudit,
    };
  }
}
