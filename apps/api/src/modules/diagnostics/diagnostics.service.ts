import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { REALTIME_EVENTS } from '@niramaya/shared';

@Injectable()
export class DiagnosticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  private async checkConsultation(id: string | undefined, patientId: string, doctorId: string) {
    if (!id) return;
    const match = await this.prisma.consultation.findFirst({
      where: { id, patientId, doctorId, status: 'IN_PROGRESS' }, select: { id: true },
    });
    if (!match) throw new BadRequestException('Consultation does not match this patient and clinician');
  }

  getLabCatalog() {
    return this.prisma.labTestCatalog.findMany({ where: { isActive: true }, orderBy: { category: 'asc' } });
  }

  listLabOrders(status?: OrderStatus) {
    return this.prisma.labOrder.findMany({
      where: status ? { status } : undefined,
      include: {
        patient: { select: { id: true, mrn: true, fullName: true, gender: true } },
        doctor: { include: { employee: { select: { user: { select: { fullName: true } } } } } },
        items: { include: { test: true } },
        reports: { orderBy: { version: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async createLabOrder(
    input: { patientId: string; consultationId?: string; doctorId?: string; testIds: string[]; priority?: string; clinicalNotes?: string },
    actor: AuthenticatedUser,
  ) {
    if (!input.testIds.length) throw new BadRequestException('Select at least one lab test');
    const tests = await this.prisma.labTestCatalog.findMany({ where: { id: { in: input.testIds } } });
    if (tests.length !== input.testIds.length || tests.some(t => !t.isActive)) {
      throw new BadRequestException('Select distinct active lab tests');
    }

    const resolvedDoctorId = actor.doctorId || input.doctorId;
    if (!resolvedDoctorId) throw new BadRequestException('doctorId is required');

    await this.checkConsultation(input.consultationId, input.patientId, resolvedDoctorId);
    const { order, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21010)`;
      const count = await tx.labOrder.count();
      const orderNumber = `LAB-${new Date().getFullYear()}-${String(count + 1001).padStart(4, '0')}`;
      const sampleBarcode = `SMP-${String(count + 1001).padStart(6, '0')}`;

      const created = await tx.labOrder.create({
        data: {
          orderNumber,
          sampleBarcode,
          patientId: input.patientId,
          consultationId: input.consultationId,
          doctorId: resolvedDoctorId,
          priority: input.priority || 'ROUTINE',
          clinicalNotes: input.clinicalNotes,
          items: {
            create: tests.map((t) => ({ testId: t.id, priceMinor: t.priceMinor })),
          },
        },
        include: { items: { include: { test: true } } },
      });

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.LAB_ORDER_CREATED,
        targetRooms: ['role:LAB_TECHNICIAN', `user:${actor.userId}`, 'clinical'],
        payload: { labOrderId: created.id, orderNumber, priority: created.priority, testCount: tests.length },
      });

      return { order: created, outboxEvent: evt };
    });

    await this.outbox.publishImmediate(outboxEvent.id);
    return order;
  }

  async collectSample(labOrderId: string) {
    const changed = await this.prisma.labOrder.updateMany({
      where: { id: labOrderId, status: OrderStatus.PENDING },
      data: { status: OrderStatus.SAMPLE_COLLECTED, collectedAt: new Date() },
    });
    if (!changed.count) throw new BadRequestException('Order is not awaiting collection');
    return this.prisma.labOrder.findUniqueOrThrow({ where: { id: labOrderId } });
  }

  async saveDraftReport(
    labOrderId: string,
    summary: string,
    findings: Array<{ testName: string; value: string; unit?: string; flag?: string }>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21011)`;
      const order = await tx.labOrder.findUnique({ where: { id: labOrderId } });
      if (!order) throw new NotFoundException('Lab order not found');
      if (!['SAMPLE_COLLECTED', 'IN_PROGRESS', 'DRAFT_REPORT'].includes(order.status)) {
        throw new BadRequestException('Order is not open for drafting');
      }

      const latest = await tx.labReport.findFirst({ where: { labOrderId }, orderBy: { version: 'desc' } });
      const report = await tx.labReport.create({
        data: {
          labOrderId,
          version: (latest?.version || 0) + 1,
          summary,
          findings,
          isVerified: false,
        },
      });
      await tx.labOrder.update({ where: { id: labOrderId }, data: { status: OrderStatus.DRAFT_REPORT } });
      return report;
    });
  }

  async verifyReport(reportId: string, releaseToPatient: boolean, actor: AuthenticatedUser) {
    const { report, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21011)`;
      const existing = await tx.labReport.findUnique({
        where: { id: reportId },
        include: { labOrder: { include: { doctor: { include: { employee: true } } } } },
      });
      if (!existing) throw new NotFoundException('Report not found');
      const newer = await tx.labReport.count({
        where: { labOrderId: existing.labOrderId, version: { gt: existing.version } },
      });
      if (newer || existing.releasedToPt || (existing.isVerified && !releaseToPatient)) {
        throw new BadRequestException('Report is superseded or already finalized');
      }

      const updated = await tx.labReport.update({
        where: { id: reportId },
        data: {
          isVerified: true,
          verifiedById: actor.userId,
          verifiedAt: new Date(),
          releasedToPt: releaseToPatient,
        },
      });

      await tx.labOrder.update({
        where: { id: existing.labOrderId },
        data: { status: releaseToPatient ? OrderStatus.RELEASED : OrderStatus.VERIFIED },
      });

      const rooms = [`user:${existing.labOrder.doctor.employee.userId}`, 'role:LAB_TECHNICIAN'];
      if (releaseToPatient) rooms.push(`patient:${existing.labOrder.patientId}`);

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.LAB_REPORT_VERIFIED,
        targetRooms: rooms,
        payload: {
          labOrderId: existing.labOrderId,
          reportId: updated.id,
          version: updated.version,
          releasedToPatient: releaseToPatient,
        },
      });
      return { report: updated, outboxEvent: evt };
    });
    await this.outbox.publishImmediate(outboxEvent.id);
    return report;
  }

  listRadiologyOrders() {
    return this.prisma.radiologyOrder.findMany({
      include: {
        patient: { select: { id: true, mrn: true, fullName: true } },
        doctor: { include: { employee: { select: { user: { select: { fullName: true } } } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
  }

  async createRadiologyOrder(
    input: { patientId: string; consultationId?: string; doctorId?: string; modality: string; bodyPart: string; priceMinor?: number },
    actor: AuthenticatedUser,
  ) {
    const resolvedDoctorId = actor.doctorId || input.doctorId;
    if (!resolvedDoctorId) throw new BadRequestException('doctorId is required');
    await this.checkConsultation(input.consultationId, input.patientId, resolvedDoctorId);
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21012)`;
      const count = await tx.radiologyOrder.count();
      return tx.radiologyOrder.create({
      data: {
        orderNumber: `RAD-${new Date().getFullYear()}-${String(count + 101).padStart(4, '0')}`,
        patientId: input.patientId,
        consultationId: input.consultationId,
        doctorId: resolvedDoctorId,
        modality: input.modality,
        bodyPart: input.bodyPart,
        priceMinor: input.priceMinor || 120000,
      },
      });
    });
  }

  async submitRadiologyReport(orderId: string, reportText: string, impression: string, actor: AuthenticatedUser) {
    const { updated, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      const ord = await tx.radiologyOrder.update({
        where: { id: orderId },
        data: {
          reportText,
          impression,
          status: OrderStatus.VERIFIED,
          verifiedById: actor.userId,
          verifiedAt: new Date(),
        },
        include: { doctor: { include: { employee: true } } },
      });
      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.RADIOLOGY_ORDER_UPDATED,
        targetRooms: ['role:RADIOLOGIST', `user:${ord.doctor.employee.userId}`, `patient:${ord.patientId}`],
        payload: { radiologyOrderId: ord.id, status: ord.status },
      });
      return { updated: ord, outboxEvent: evt };
    });
    await this.outbox.publishImmediate(outboxEvent.id);
    return updated;
  }
}
