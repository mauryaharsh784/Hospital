import { BadRequestException, ForbiddenException, Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { BedStatus, AdmissionStatus, MarStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { REALTIME_EVENTS } from '@niramaya/shared';

@Injectable()
export class InpatientService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  async getWardsFloorMap() {
    const wards = await this.prisma.ward.findMany({
      include: {
        beds: {
          orderBy: { bedCode: 'asc' },
          include: {
            admissions: {
              where: { status: AdmissionStatus.ADMITTED },
              include: {
                wardRounds: { orderBy: { recordedAt: 'desc' }, take: 5 },
                patient: { select: { id: true, mrn: true, fullName: true,
                  prescriptions: { where: {status:{in:['APPROVED','DISPENSED']}}, include: {items:true}, orderBy:{createdAt:'desc'},take:10 },
                } },
                doctor: { include: { employee: { select: { user: { select: { fullName: true } } } } } },
              },
              take: 1,
            },
          },
        },
      },
      orderBy: { floor: 'asc' },
    });

    const allBeds = wards.flatMap((w) => w.beds);
    return {
      summary: {
        totalBeds: allBeds.length,
        available: allBeds.filter((b) => b.status === 'AVAILABLE').length,
        occupied: allBeds.filter((b) => b.status === 'OCCUPIED').length,
        cleaning: allBeds.filter((b) => b.status === 'CLEANING').length,
        maintenance: allBeds.filter((b) => b.status === 'MAINTENANCE').length,
        reserved: allBeds.filter((b) => b.status === 'RESERVED').length,
      },
      wards,
    };
  }

  /**
   * Atomically allocates an AVAILABLE bed inside a transaction to prevent concurrent double allocation.
   */
  async admitPatient(
    input: { patientId: string; doctorId: string; bedId: string; reason: string },
    actor: AuthenticatedUser,
  ) {
    const { admission, outboxEvents } = await this.prisma.$transaction(async (tx) => {
      // Atomic conditional update acts as a row-level lock check in PostgreSQL
      const lockResult = await tx.bed.updateMany({
        where: { id: input.bedId, status: BedStatus.AVAILABLE },
        data: { status: BedStatus.OCCUPIED },
      });

      if (lockResult.count === 0) {
        throw new ConflictException('Selected bed is no longer available (prevented double allocation)');
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21006)`;
      const count = await tx.admission.count();
      const created = await tx.admission.create({
        data: {
          admissionNumber: `ADM-${new Date().getFullYear()}-${String(count + 101).padStart(4, '0')}`,
          patientId: input.patientId,
          doctorId: input.doctorId,
          bedId: input.bedId,
          status: AdmissionStatus.ADMITTED,
          reason: input.reason,
        },
        include: { bed: { include: { ward: true } }, patient: { select: { fullName: true, mrn: true } } },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'PATIENT_ADMITTED',
          entityType: 'Admission',
          entityId: created.id,
          metadata: { bedId: input.bedId, bedCode: created.bed.bedCode },
        },
      });

      const evt1 = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.ADMISSION_UPDATED,
        targetRooms: ['clinical', 'management'],
        payload: { admissionId: created.id, bedId: input.bedId, status: 'ADMITTED' },
      });
      const evt2 = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.BED_STATUS_CHANGED,
        targetRooms: ['clinical', 'management'],
        payload: { bedId: input.bedId, bedCode: created.bed.bedCode, status: 'OCCUPIED' },
      });

      return { admission: created, outboxEvents: [evt1, evt2] };
    });

    for (const evt of outboxEvents) await this.outbox.publishImmediate(evt.id);
    return admission;
  }

  async care(id: string, input: {action:string;notes:string;bedId?:string;itemId?:string;scheduledFor?:string}, actor:AuthenticatedUser) {
    const result = await this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21013, hashtext(${id}))`;
      const admission = await tx.admission.findUnique({where:{id}});
      if (!admission || admission.status !== 'ADMITTED') throw new ConflictException('Admission inactive');
      if (actor.role !== 'CHIEF_DOCTOR_OWNER' && actor.doctorId !== admission.doctorId &&
          !(actor.role === 'NURSE' && ['TRANSFER','DRAFT','HANDOVER'].includes(input.action))) throw new ForbiddenException();
      if (!input.notes.trim()) throw new BadRequestException('Notes required');
      let record;
      if (input.action === 'TRANSFER') {
        if (!input.bedId) throw new BadRequestException('Choose a bed');
        const claim = await tx.bed.updateMany({where:{id:input.bedId,status:'AVAILABLE'},data:{status:'OCCUPIED'}});
        if (!claim.count) throw new ConflictException('Bed unavailable');
        await tx.bed.update({where:{id:admission.bedId},data:{status:'CLEANING'}});
        await tx.admission.update({where:{id},data:{bedId:input.bedId}});
        record = await tx.bedTransfer.create({data:{admissionId:id,fromBedId:admission.bedId,toBedId:input.bedId,reason:input.notes,movedById:actor.userId}});
      } else if (input.action === 'HANDOVER') {
        if (!actor.employeeId) throw new ForbiddenException();
        record = await tx.staffTask.create({data:{
          title:'Shift handover · '+admission.admissionNumber,description:input.notes,
          isClinical:true,createdById:actor.employeeId,priority:'HIGH'
        }});
      } else if (input.action === 'ROUND') {
        if (!actor.doctorId) throw new ForbiddenException();
        record = await tx.wardRound.create({data:{admissionId:id,doctorId:actor.doctorId,notes:input.notes}});
      } else if (input.action === 'DRAFT') {
        record = await tx.admission.update({where:{id},data:{dischargeDraft:input.notes,dischargeApproved:false}});
      } else {
        const scheduledFor = new Date(input.scheduledFor || '');
        if (!input.itemId || !(scheduledFor.getTime()>Date.now())) throw new BadRequestException('Select a prescription and future time');
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(21008)`;
        const item = await tx.prescriptionItem.findFirst({where:{id:input.itemId,prescription:{
          patientId:admission.patientId,status:{in:['APPROVED','DISPENSED']},
        }}});
        if (!item) throw new BadRequestException('Inactive or mismatched prescription');
        const duplicate = await tx.medicationSchedule.findFirst({where:{patientId:admission.patientId,scheduledFor,medicineName:item.medicineName,superseded:false}});
        if (duplicate) throw new ConflictException('Dose already scheduled');
        record = await tx.medicationSchedule.create({data:{admissionId:id,patientId:admission.patientId,
          prescriptionId:item.prescriptionId,medicineName:item.medicineName,dosage:item.dosage,route:item.route,
          instructions:input.notes,scheduledFor}});
      }
      await tx.auditLog.create({data:{actorId:actor.userId,actorRole:actor.role,action:'CARE_'+input.action,entityType:'Admission',entityId:id,metadata:{recordId:record.id}}});
      const event = await this.outbox.enqueue(tx,{eventName:REALTIME_EVENTS.ADMISSION_UPDATED,targetRooms:['clinical'],payload:{admissionId:id,action:input.action}});
      return {record,event};
    });
    await this.outbox.publishImmediate(result.event.id);
    return result.record;
  }

  async dischargePatient(admissionId: string, dischargeDraft: string, actor: AuthenticatedUser) {
    const { updated, outboxEvents } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21013, hashtext(${admissionId}))`;
      const adm = await tx.admission.findUnique({ where: { id: admissionId }, include: { bed: true } });
      if (!adm) throw new NotFoundException('Admission not found');

      if (actor.role === 'DOCTOR' && actor.doctorId !== adm.doctorId) throw new ForbiddenException();
      if (!dischargeDraft.trim()) throw new BadRequestException('Discharge summary required');
      const discharge = await tx.admission.updateMany({
        where: { id: admissionId, status: AdmissionStatus.ADMITTED },
        data: {
          status: AdmissionStatus.DISCHARGED,
          dischargedAt: new Date(),
          dischargeDraft,
          dischargeApproved: true,
        },
      });

      if (!discharge.count) throw new ConflictException('Admission is no longer active');
      const result = await tx.admission.findUniqueOrThrow({ where: { id: admissionId } });

      await tx.medicationSchedule.updateMany({where:{admissionId,status:{in:['SCHEDULED','DELAYED']}},data:{status:'CANCELLED',superseded:true}});
      // Mark bed as CLEANING first for infection-control safety
      await tx.bed.update({ where: { id: adm.bedId }, data: { status: BedStatus.CLEANING } });

      const evt1 = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.ADMISSION_UPDATED,
        targetRooms: ['clinical', 'management'],
        payload: { admissionId, bedId: adm.bedId, status: 'DISCHARGED' },
      });
      const evt2 = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.BED_STATUS_CHANGED,
        targetRooms: ['clinical', 'management'],
        payload: { bedId: adm.bedId, bedCode: adm.bed.bedCode, status: 'CLEANING' },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'PATIENT_DISCHARGED',
          entityType: 'Admission',
          entityId: admissionId,
        },
      });

      return { updated: result, outboxEvents: [evt1, evt2] };
    });
    for (const evt of outboxEvents) await this.outbox.publishImmediate(evt.id);
    return updated;
  }

  async updateBedStatus(bedId: string, status: BedStatus) {
    const { bed, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      if (status === BedStatus.OCCUPIED) throw new ConflictException('Use admission to occupy a bed');
      const changed = await tx.bed.updateMany({
        where: { id: bedId, status: { not: BedStatus.OCCUPIED } }, data: { status },
      });
      if (!changed.count) throw new ConflictException('Bed unavailable or occupied');
      const updated = await tx.bed.findUniqueOrThrow({ where: { id: bedId } });
      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.BED_STATUS_CHANGED,
        targetRooms: ['clinical', 'management'],
        payload: { bedId, bedCode: updated.bedCode, status },
      });
      return { bed: updated, outboxEvent: evt };
    });
    await this.outbox.publishImmediate(outboxEvent.id);
    return bed;
  }

  listMarSchedules() {
    return this.prisma.medicationSchedule.findMany({
      where: { superseded: false, status:{in:['SCHEDULED','DELAYED']} },
      include: {
        patient: { select: { id: true, fullName: true, mrn: true } },
        administrations: { orderBy: { recordedAt: 'desc' }, take: 3 },
      },
      orderBy: { scheduledFor: 'asc' },

    });
  }

  async recordMar(scheduleId: string, status: MarStatus, notes: string | undefined, actor: AuthenticatedUser) {
    const { log, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      if (!['ADMINISTERED','DELAYED','MISSED','SKIPPED'].includes(status)) {
        throw new ConflictException('Invalid administration action');
      }
      const claimed = await tx.medicationSchedule.updateMany({
        where: { id: scheduleId, superseded: false, status: { in: ['SCHEDULED','DELAYED'] } },
        data: { status },
      });
      if (!claimed.count) throw new ConflictException('Medication schedule no longer active');
      const created = await tx.medicationAdministration.create({
        data: { scheduleId, status, notes, recordedById: actor.userId },
      });


      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.MAR_RECORDED,
        targetRooms: ['role:NURSE', 'clinical'],
        payload: { scheduleId, status, recordedAt: created.recordedAt.toISOString() },
      });
      return { log: created, outboxEvent: evt };
    });
    await this.outbox.publishImmediate(outboxEvent.id);
    return log;
  }
}
