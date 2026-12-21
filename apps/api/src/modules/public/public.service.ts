import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { REALTIME_EVENTS } from '@niramaya/shared';

@Injectable()
export class PublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  async getDepartments() {
    return this.prisma.department.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      include: { _count: { select: { doctors: true } } },
    });
  }

  async getDoctors(departmentId?: string) {
    const doctors=await this.prisma.doctor.findMany({
      where: {departmentId:departmentId||undefined,employee:{user:{isActive:true,role:{code:{in:['DOCTOR','CHIEF_DOCTOR_OWNER']}}}}},
      include: {
        employee: { select: { qualification:true, user: { select: { fullName: true,email:true } } } },
        department: { select: { id: true, name: true, nameHi: true, code: true } },
        schedules: { where: { isActive: true }, orderBy: { dayOfWeek: 'asc' } },
      },
      orderBy: { experienceYears: 'desc' },
    });
    return doctors.map(({employee,...doctor})=>({...doctor,synthetic:employee.user.email?.endsWith('@niramaya.demo')??false,employee:{qualification:employee.qualification,user:{fullName:employee.user.fullName}}}));
  }

  async getPackages() {
    return this.prisma.healthPackage.findMany({ orderBy: { priceMinor: 'asc' } });
  }

  async getTestimonials() {
    return this.prisma.testimonial.findMany({ where: { approved: true } });
  }

  async getFaqs() {
    return this.prisma.faq.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  /**
   * Public Waiting-Room Queue — strictly returns token numbers, doctor, department & status ONLY.
   * ZERO patient names, phone numbers, or diagnoses are ever exposed.
   */
  async getPublicQueue(doctorId?: string) {
    const today = new Date().toISOString().slice(0, 10);
    const tokens = await this.prisma.queueToken.findMany({
      where: {
        queueDate: today,
        status: { in: ['WAITING', 'CALLED', 'IN_CONSULTATION'] },
        ...(doctorId ? { doctorId } : {}),
      },
      include: {
        doctor: {
          include: {
            employee: { select: { user: { select: { fullName: true } } } },
            department: { select: { name: true, nameHi: true, code: true } },
          },
        },
      },
      orderBy: [{ priority: 'desc' }, { sequenceNumber: 'asc' }],
    });

    return {
      date: today,
      updatedAt: new Date().toISOString(),
      disclaimer: 'Waiting times are dynamic estimates and not guaranteed consultation times.',
      items: tokens.map((t, idx) => ({
        tokenCode: t.tokenCode,
        doctorId: t.doctorId,
        doctorName: t.doctor.employee.user.fullName,
        departmentName: t.doctor.department.name,
        departmentNameHi: t.doctor.department.nameHi,
        roomNumber: t.doctor.roomNumber,
        status: t.status,
        priority: t.priority,
        estimatedWaitMinutes: t.status === 'IN_CONSULTATION' ? 0 : t.estimatedWaitMinutes,
        queuePosition: idx + 1,
        doctorOnBreak: t.doctor.onBreak,
      })),
    };
  }

  async trackSingleToken(tokenCode: string) {
    const today = new Date().toISOString().slice(0, 10);
    const token = await this.prisma.queueToken.findFirst({
      where: { tokenCode: tokenCode.trim().toUpperCase(), queueDate: today },
      include: {
        doctor: {
          include: {
            employee: { select: { user: { select: { fullName: true } } } },
            department: { select: { name: true, nameHi: true } },
          },
        },
      },
    });
    if (!token) return null;

    const current = await this.prisma.queueToken.findFirst({
      where: {
        doctorId: token.doctorId,
        queueDate: today,
        status: { in: ['IN_CONSULTATION', 'CALLED'] },
      },
      orderBy: { calledAt: 'desc' },
    });

    const aheadCount = await this.prisma.queueToken.count({
      where: {
        doctorId: token.doctorId,
        queueDate: today,
        status: 'WAITING',
        OR: [
          { priority: token.priority, sequenceNumber: { lt: token.sequenceNumber } },
          ...(token.priority === 'NORMAL' ? [{ priority: 'EMERGENCY' as const }] : []),
        ],
      },
    });

    return {
      tokenCode: token.tokenCode,
      status: token.status,
      priority: token.priority,
      doctorName: token.doctor.employee.user.fullName,
      departmentName: token.doctor.department.name,
      roomNumber: token.doctor.roomNumber,
      currentToken: current?.tokenCode ?? null,
      tokensAhead: token.status === 'WAITING' ? aheadCount : 0,
      estimatedWaitMinutes:
        token.status === 'WAITING'
          ? Math.max(5, (aheadCount + 1) * token.doctor.avgConsultMinutes)
          : 0,
      isEstimate: true,
      doctorOnBreak: token.doctor.onBreak,
    };
  }

  async createAmbulanceRequest(input: {
    callerName: string;
    callerPhone: string;
    pickupAddress: string;
    severity?: string;
    notes?: string;
  }) {
    const { req, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      const count = await tx.ambulanceRequest.count();
      const created = await tx.ambulanceRequest.create({
        data: {
          requestCode: `AMB-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`,
          callerName: input.callerName,
          callerPhone: input.callerPhone,
          pickupAddress: input.pickupAddress,
          severity: input.severity || 'URGENT',
          notes: input.notes,
        },
      });
      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.AMBULANCE_REQUESTED,
        targetRooms: ['role:RECEPTIONIST', 'clinical', 'management'],
        payload: { requestId: created.id, requestCode: created.requestCode, severity: created.severity },
      });
      return { req: created, outboxEvent: evt };
    });
    await this.outbox.publishImmediate(outboxEvent.id);
    return { requestCode: req.requestCode, status: req.status, createdAt: req.createdAt };
  }

  async submitFeedback(input: { name: string; rating: number; category?: string; message: string }) {
    return this.prisma.feedback.create({
      data: {
        name: input.name,
        rating: Math.min(5, Math.max(1, input.rating)),
        category: input.category || 'GENERAL',
        message: input.message,
        approved: false,
      },
    });
  }
}
