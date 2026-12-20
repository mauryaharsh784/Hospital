import { Injectable, BadRequestException, ForbiddenException, ConflictException, NotFoundException } from '@nestjs/common';
import { AttendanceAction, LeaveStatus, PayrollStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { createSignedQrChallenge, verifySignedQrChallenge, QrChallengePayload } from '../../common/utils/crypto.util';
import { REALTIME_EVENTS } from '@niramaya/shared';

@Injectable()
export class HrService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  private get qrSecret(): string {
    return process.env.QR_HMAC_SECRET || 'dev-qr-hmac-secret-change-in-prod';
  }

  shifts() { return this.prisma.shift.findMany({orderBy:{startTime:'asc'}}); }

  async assignShift(id:string,shiftId:string,actor:AuthenticatedUser) {
    const result = await this.prisma.$transaction(async tx=>{
      const shift = await tx.shift.findUnique({where:{id:shiftId}});
      if (!shift) throw new NotFoundException('Unknown shift');
      const employee = await tx.employee.update({where:{id},data:{shiftId}});
      await tx.auditLog.create({data:{actorId:actor.userId,actorRole:actor.role,action:'SHIFT_ASSIGNED',entityType:'Employee',entityId:id,metadata:{shiftId}}});
      const notice = await tx.notification.create({data:{userId:employee.userId,category:'HR',title:'Shift assignment',body:shift.name+' · '+shift.startTime+'–'+shift.endTime}});
      const event = await this.outbox.enqueue(tx,{eventName:REALTIME_EVENTS.NOTIFICATION_CREATED,targetRooms:['role:HR_MANAGER','role:CHIEF_DOCTOR_OWNER','user:'+employee.userId],payload:{notificationId:notice.id}});
      return {event,shift};
    });
    await this.outbox.publishImmediate(result.event.id);
    return result.shift;
  }

  listEmployees() {
    return this.prisma.employee.findMany({
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, isActive: true, role: { select: { code: true } } } },
        department: { select: { name: true, code: true } },
        attendance: { orderBy: { punchedAt: 'desc' }, take: 1 },
        shift: true,
        doctor: { select: { id: true, specialization: true, roomNumber: true, isAvailable: true } },
      },
      orderBy: { employeeCode: 'asc' },
    });
  }

  /**
   * Issues a short-lived (30s) HMAC-SHA256 signed QR challenge bound to an authorized station.
   */
  async issueQrChallenge(stationId: string) {
    const ttl = Number(process.env.QR_CHALLENGE_TTL_SECONDS) || 30;
    const challenge = createSignedQrChallenge(stationId, ttl, this.qrSecret);

    await this.prisma.attendanceChallenge.create({
      data: {
        stationId: challenge.stationId,
        nonce: challenge.nonce,
        signature: challenge.sig,
        expiresAt: new Date(challenge.exp),
      },
    });

    return {
      ...challenge,
      ttlSeconds: ttl,
      qrToken: JSON.stringify(challenge),
      note: 'QR challenge validates cryptographic freshness & replay protection; pair with authorized station supervision.',
    };
  }

  /**
   * Punches CHECK_IN or CHECK_OUT using a verified, unconsumed, non-expired QR challenge.
   */
  async punchWithQr(
    challenge: QrChallengePayload,
    action: AttendanceAction,
    deviceId: string | undefined,
    actor: AuthenticatedUser,
  ) {
    if (!actor.employeeId) throw new ForbiddenException('Only hospital employees can punch attendance');

    if (!['CHECK_IN','CHECK_OUT','BREAK_START','BREAK_END'].includes(action)) throw new BadRequestException('Invalid punch action');
    const verified = verifySignedQrChallenge(challenge, this.qrSecret);
    if (!verified.valid) {
      throw new BadRequestException(`QR Attendance rejected: ${verified.reason}`);
    }

    const { record, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      // Replay protection: atomically mark challenge nonce as consumed
      const consume = await tx.attendanceChallenge.updateMany({
        where: {
          nonce: challenge.nonce,
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { consumedAt: new Date(), consumedBy: actor.employeeId },
      });

      if (consume.count === 0) {
        throw new ConflictException('QR challenge already used or expired (replay prevented)');
      }

      const employee = await tx.employee.findUnique({
        where: { id: actor.employeeId! },
        include: { shift: true },
      });
      if (!employee) throw new NotFoundException('Employee profile missing');

      const now = new Date();
      // Single hospital on Indian Standard Time. Keep overnight punches on the start date.
      const local = new Date(now.getTime()+330*60000);
      const overnight = employee.shift && employee.shift.endTime <= employee.shift.startTime;
      if (overnight && employee.shift && local.toISOString().slice(11,16)<employee.shift.startTime &&
          (action!=='CHECK_IN' || local.toISOString().slice(11,16)<employee.shift.endTime)) {
        local.setUTCDate(local.getUTCDate()-1);
      }
      const workDate = local.toISOString().slice(0,10);

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21005, hashtext(${employee.id}))`;
      // Duplicate punch check for CHECK_IN / CHECK_OUT on the same day
      const existingSame = await tx.attendanceRecord.findFirst({
        where: { employeeId: employee.id, workDate, action },
      });
      if (existingSame && (action === 'CHECK_IN' || action === 'CHECK_OUT')) {
        throw new ConflictException(`Already recorded ${action} today`);
      }

      if (employee.employmentStatus !== 'ACTIVE') throw new ForbiddenException('Inactive employee');
      const previous = await tx.attendanceRecord.findFirst({
        where: { employeeId: employee.id, workDate }, orderBy: { punchedAt: 'desc' },
      });
      const allowed = !previous ? ['CHECK_IN'] : previous.action === 'BREAK_START' ? ['BREAK_END']
        : ['CHECK_IN','BREAK_END'].includes(previous.action) ? ['BREAK_START','CHECK_OUT'] : [];
      if (!allowed.includes(action)) throw new ConflictException('Invalid attendance sequence');
      let isEarlyExit = false;
      let isLate = false;
      let workingMinutes: number | null = null;
      let overtimeMinutes = 0;

      if (action === 'CHECK_IN' && employee.shift) {
        const start = Date.parse(workDate+'T'+employee.shift.startTime+':00+05:30');
        isLate = now.getTime() > start + employee.shift.graceMins*60000;
      }

      if (action === 'CHECK_OUT') {
        const checkIn = await tx.attendanceRecord.findFirst({
          where: { employeeId: employee.id, workDate, action: 'CHECK_IN' },
          orderBy: { punchedAt: 'asc' },
        });
        if (checkIn) {
          const breaks = await tx.attendanceRecord.findMany({
            where:{employeeId:employee.id,workDate,action:{in:['BREAK_START','BREAK_END']}},
            orderBy:{punchedAt:'asc'}
          });
          const rest = breaks.reduce((sum,b,i)=>b.action==='BREAK_END' && breaks[i-1]?.action==='BREAK_START'
            ? sum+b.punchedAt.getTime()-breaks[i-1].punchedAt.getTime() : sum,0);
          workingMinutes = Math.max(0, Math.round((now.getTime() - checkIn.punchedAt.getTime()-rest) / 60000));
          if (employee.shift) {
            const end = new Date(Date.parse(workDate+'T'+employee.shift.endTime+':00+05:30')+(overnight?86400000:0));
            isEarlyExit = now < end;
            overtimeMinutes = Math.max(0, Math.floor((now.getTime()-end.getTime())/60000));
          }
        }
      }

      const created = await tx.attendanceRecord.create({
        data: {
          employeeId: employee.id,
          workDate,
          action,
          punchedAt: now,
          stationId: challenge.stationId,
          deviceId,
          isEarlyExit,
          isLate,
          workingMinutes,
          overtimeMinutes,
        },
      });

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.ATTENDANCE_PUNCHED,
        targetRooms: ['role:HR_MANAGER', 'management', `user:${actor.userId}`],
        payload: { employeeId: employee.id, action, isLate, punchedAt: now.toISOString(), workingMinutes },
      });

      return { record: created, outboxEvent: evt };
    });

    await this.outbox.publishImmediate(outboxEvent.id);
    return record;
  }

  /**
   * Authorized fallback / manual correction with mandatory reason and immutable audit trail.
   */
  async manualCorrection(
    input: { employeeId: string; workDate: string; action: AttendanceAction; reason: string },
    actor: AuthenticatedUser,
  ) {
    if (!input.reason || input.reason.trim().length < 5) {
      throw new BadRequestException('Correction reason (min 5 chars) is mandatory');
    }

    return this.prisma.$transaction(async (tx) => {
      const rec = await tx.attendanceRecord.create({
        data: {
          employeeId: input.employeeId,
          workDate: input.workDate,
          action: input.action,
          isCorrected: true,
          correctionReason: input.reason.trim(),
          correctedById: actor.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'ATTENDANCE_MANUAL_CORRECTION',
          entityType: 'AttendanceRecord',
          entityId: rec.id,
          reason: input.reason.trim(),
        },
      });

      return rec;
    });
  }

  listAttendance(actor: AuthenticatedUser, workDate?: string) {
    return this.prisma.attendanceRecord.findMany({
      where: { workDate, employeeId: actor.role === 'CHIEF_DOCTOR_OWNER' || actor.permissions.includes('attendance:correct') ? undefined : actor.employeeId || '__none__' },
      include: {
        employee: { select: { user: { select: { fullName: true } }, department: { select: { name: true } } } },
      },
      orderBy: { punchedAt: 'desc' },
      take: 100,
    });
  }

  listLeaves(actor: AuthenticatedUser) {
    if (!actor.employeeId) throw new ForbiddenException('Employees only');
    return this.prisma.leaveRequest.findMany({
      where: actor.role === 'CHIEF_DOCTOR_OWNER' || actor.permissions.includes('hr:employees') ? {} : { employeeId: actor.employeeId },
      include: { employee: { select: { user: { select: { fullName: true } }, department: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async requestLeave(input: { leaveType: string; startDate: string; endDate: string; reason: string }, actor: AuthenticatedUser) {
    if (!actor.employeeId) throw new ForbiddenException('Employees only');
    return this.prisma.leaveRequest.create({
      data: {
        employeeId: actor.employeeId,
        leaveType: input.leaveType,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
        reason: input.reason,
      },
    });
  }

  async decideLeave(id: string, status: LeaveStatus, actor: AuthenticatedUser) {
    return this.prisma.leaveRequest.update({
      where: { id },
      data: { status, reviewedBy: actor.userId, reviewedAt: new Date() },
    });
  }

  listPayroll(periodMonth?: string) {
    return this.prisma.payrollRecord.findMany({
      where: periodMonth ? { periodMonth } : undefined,
      include: { employee: { include: { user: { select: { fullName: true } } } } },
      orderBy: { periodMonth: 'desc' },
    });
  }

  async updatePayrollStatus(id: string, status: PayrollStatus, actor: AuthenticatedUser) {
    const previous: Partial<Record<PayrollStatus, PayrollStatus>> = {
      VERIFIED: 'DRAFT', APPROVED: 'VERIFIED', PAID: 'APPROVED',
    };
    if (!Object.hasOwn(previous, status)) throw new BadRequestException('Invalid payroll status');
    const changed = await this.prisma.payrollRecord.updateMany({
      where: { id, status: previous[status] },
      data: {
        status,
        ...(status === 'VERIFIED' ? { verifiedById: actor.userId } : {}),
        ...(status === 'APPROVED' ? { approvedById: actor.userId } : {}),
      },
    });
    if (!changed.count) throw new ConflictException('Invalid payroll transition');
    return this.prisma.payrollRecord.findUniqueOrThrow({ where: { id } });
  }
}
