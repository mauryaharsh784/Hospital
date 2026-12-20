import { Injectable, ForbiddenException } from '@nestjs/common';
import { TaskStatus, TaskPriority } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { CLINICAL_TASK_ROLES, REALTIME_EVENTS } from '@niramaya/shared';

@Injectable()
export class OperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * Executive Management Command Center snapshot — strictly avoids unnecessary PHI.
   */
  async getCommandCenterStats() {
    const today = new Date(Date.now()+330*60000).toISOString().slice(0, 10);
    const thirtyDays = new Date(Date.now() + 30 * 86400000);

    const [
      totalPatients,
      totalEmployees,
      roster,
      refunds,
      activeDepts,
      pendingTasks,
      completedTasks,
      beds,
      labPending,
      pharmacyPending,
      payments,
      expenses,
      equipmentAlerts,
      medicines,
      ambulanceActive,
    ] = await Promise.all([
      this.prisma.patient.count(),
      this.prisma.employee.count({ where: { employmentStatus: 'ACTIVE' } }),
      this.prisma.employee.findMany({
        where:{employmentStatus:'ACTIVE'},
        select:{
          user:{select:{role:{select:{code:true}}}},
          attendance:{where:{workDate:today},orderBy:{punchedAt:'desc'},take:1,select:{action:true}},
          leaveRequests:{where:{status:'APPROVED',startDate:{lte:new Date(today)},endDate:{gte:new Date(today)}},take:1,select:{id:true}},
        }
      }),
      this.prisma.refund.aggregate({_sum:{amountMinor:true}}),
      this.prisma.department.count({ where: { isActive: true } }),
      this.prisma.staffTask.count({ where: { status: { in: ['PENDING', 'IN_PROGRESS', 'OVERDUE'] } } }),
      this.prisma.staffTask.count({ where: { status: 'COMPLETED' } }),
      this.prisma.bed.findMany({ select: { status: true } }),
      this.prisma.labOrder.count({ where: { status: { in: ['PENDING', 'SAMPLE_COLLECTED', 'IN_PROGRESS', 'DRAFT_REPORT'] } } }),
      this.prisma.pharmacyOrder.count({ where: { status: 'PENDING' } }),
      this.prisma.payment.aggregate({ where: { status: 'SUCCEEDED' }, _sum: { amountMinor: true } }),
      this.prisma.expense.aggregate({ _sum: { amountMinor: true } }),
      this.prisma.equipment.count({ where: { OR: [{ status: { not: 'OPERATIONAL' } }, { nextServiceDue: { lte: thirtyDays } }] } }),
      this.prisma.medicine.findMany({ include: { batches: true } }),
      this.prisma.ambulanceRequest.count({ where: { status: { in: ['REQUESTED', 'DISPATCHED'] } } }),
    ]);

    const present = roster.filter(e => ['CHECK_IN','BREAK_END'].includes(e.attendance[0]?.action));
    const checkedInEmployees = present.length;
    const approvedLeavesToday = roster.filter(e=>e.leaveRequests.length && !e.attendance.length).length;
    const doctorsOnDuty = present.filter(e=>['DOCTOR','CHIEF_DOCTOR_OWNER'].includes(e.user.role.code)).length;
    const nursesOnDuty = present.filter(e=>e.user.role.code==='NURSE').length;
    const lowStockAlerts = medicines.filter((m) => {
      const qty = m.batches.reduce((s, b) => s + b.quantityOnHand, 0);
      return qty <= m.reorderLevel || m.batches.some((b) => b.quantityOnHand > 0 && b.expiryDate <= thirtyDays);
    }).length;

    return {
      totalPatients,
      doctorsOnDuty,
      nursesOnDuty,
      totalEmployees,
      employeesWorking: checkedInEmployees,
      employeesOnLeave: approvedLeavesToday,
      employeesAbsent: roster.filter(e=>!e.attendance.length && !e.leaveRequests.length).length,
      activeDepartments: activeDepts,
      pendingTasks,
      completedTasks,
      availableBeds: beds.filter((b) => b.status === 'AVAILABLE').length,
      occupiedBeds: beds.filter((b) => b.status === 'OCCUPIED').length,
      totalBeds: beds.length,
      labWorkload: labPending,
      pharmacyWorkload: pharmacyPending,
      revenueMinor: (payments._sum.amountMinor || 0) - (refunds._sum.amountMinor || 0),
      expensesMinor: expenses._sum.amountMinor || 0,
      equipmentAlerts,
      stockAlerts: lowStockAlerts,
      ambulanceActive,
      generatedAt: new Date().toISOString(),
    };
  }

  listTasks(actor: AuthenticatedUser) {
    return this.prisma.staffTask.findMany({
      where: CLINICAL_TASK_ROLES.includes(actor.role) ? {} : {isClinical:false},
      include: {
        department: { select: { name: true, code: true } },
        assignee: { select: { user: { select: { fullName: true } } } },
        creator: { select: { user: { select: { fullName: true } } } },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createTask(
    input: { title: string; description?: string; departmentId?: string; assigneeId?: string; isClinical?: boolean; priority?: TaskPriority; dueAt?: string },
    actor: AuthenticatedUser,
  ) {
    if (input.isClinical && !CLINICAL_TASK_ROLES.includes(actor.role)) {
      throw new ForbiddenException('Only authorized clinical roles can create clinical tasks');
    }
    if (!actor.employeeId) throw new ForbiddenException('Employees only');

    const { task, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      const created = await tx.staffTask.create({
        data: {
          title: input.title,
          description: input.description,
          departmentId: input.departmentId,
          assigneeId: input.assigneeId,
          createdById: actor.employeeId!,
          isClinical: Boolean(input.isClinical),
          priority: input.priority || TaskPriority.MEDIUM,
          dueAt: input.dueAt ? new Date(input.dueAt) : null,
        },
      });
      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.TASK_UPDATED,
        targetRooms: ['management', 'clinical'],
        payload: { taskId: created.id, status: created.status, priority: created.priority },
      });
      return { task: created, outboxEvent: evt };
    });
    await this.outbox.publishImmediate(outboxEvent.id);
    return task;
  }

  async updateTaskStatus(taskId: string, status: TaskStatus, actor: AuthenticatedUser) {
    const existing = await this.prisma.staffTask.findUnique({ where: { id: taskId } });
    if (existing?.isClinical && !CLINICAL_TASK_ROLES.includes(actor.role)) {
      throw new ForbiddenException('Only authorized clinical roles can update clinical tasks');
    }
    const { task, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.staffTask.update({
        where: { id: taskId },
        data: { status, completedAt: status === 'COMPLETED' ? new Date() : null },
      });
      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.TASK_UPDATED,
        targetRooms: ['management', 'clinical'],
        payload: { taskId: updated.id, status: updated.status },
      });
      return { task: updated, outboxEvent: evt };
    });
    await this.outbox.publishImmediate(outboxEvent.id);
    return task;
  }

  getMyNotifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  markNotificationRead(id: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
  }

  async getExtendedOpsOverview() {
    const [equipment, bloodUnits, ambulanceRequests, otSchedules, licenses, incidents] = await Promise.all([
      this.prisma.equipment.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.bloodUnit.findMany({ orderBy: { expiryDate: 'asc' } }),
      this.prisma.ambulanceRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.otSchedule.findMany({ orderBy: { scheduledFor: 'asc' }, take: 20 }),
      this.prisma.hospitalLicense.findMany({ orderBy: { validUntil: 'asc' } }),
      this.prisma.incidentReport.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
    ]);
    return { equipment, bloodUnits, ambulanceRequests, otSchedules, licenses, incidents };
  }

  getAuditLogs() {
    return this.prisma.auditLog.findMany({
      include: { actor: { select: { fullName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async globalSearch(query: string, actor: AuthenticatedUser) {
    const q = (query || '').trim();
    if (!q || q.length < 2) return { patients: [], doctors: [], medicines: [], tasks: [] };

    const canReadPatients = ['CHIEF_DOCTOR_OWNER', 'DOCTOR', 'RECEPTIONIST', 'NURSE', 'LAB_TECHNICIAN', 'RADIOLOGIST', 'PHARMACIST'].includes(actor.role);

    const [patients, doctors, medicines, tasks] = await Promise.all([
      canReadPatients
        ? this.prisma.patient.findMany({
            where: { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { mrn: { contains: q, mode: 'insensitive' } }] },
            select: { id: true, mrn: true, fullName: true },
            take: 5,
          })
        : Promise.resolve([]),
      this.prisma.doctor.findMany({
        where: { employee: { user: { fullName: { contains: q, mode: 'insensitive' } } } },
        include: { employee: { select: { user: { select: { fullName: true } } } }, department: { select: { name: true } } },
        take: 5,
      }),
      this.prisma.medicine.findMany({
        where: { name: { contains: q, mode: 'insensitive' } },
        select: { id: true, name: true, strength: true },
        take: 5,
      }),
      actor.role !== 'PATIENT'
        ? this.prisma.staffTask.findMany({
            where: { ...(CLINICAL_TASK_ROLES.includes(actor.role) ? {} : { isClinical:false }), title: { contains: q, mode: 'insensitive' } },
            select: { id: true, title: true, status: true },
            take: 5,
          })
        : Promise.resolve([]),
    ]);
    return { patients, doctors, medicines, tasks };
  }
}
