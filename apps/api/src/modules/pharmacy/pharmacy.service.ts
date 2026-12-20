import { Injectable, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { REALTIME_EVENTS } from '@niramaya/shared';

@Injectable()
export class PharmacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  async getInventoryOverview() {
    const meds = await this.prisma.medicine.findMany({
      include: { batches: { orderBy: { expiryDate: 'asc' } } },
      orderBy: { name: 'asc' },
    });

    const thirtyDaysFromNow = new Date(Date.now() + 30 * 86400000);
    const enriched = meds.map((m) => {
      const totalQty = m.batches.reduce((s, b) => s + b.quantityOnHand, 0);
      const expiringSoon = m.batches.some((b) => b.quantityOnHand > 0 && b.expiryDate <= thirtyDaysFromNow);
      return {
        ...m,
        totalQty,
        isLowStock: totalQty <= m.reorderLevel,
        expiringSoon,
      };
    });

    return {
      medicines: enriched,
      alerts: {
        lowStockCount: enriched.filter((m) => m.isLowStock).length,
        expiringSoonCount: enriched.filter((m) => m.expiringSoon).length,
      },
    };
  }

  listOrders() {
    return this.prisma.pharmacyOrder.findMany({
      include: {
        prescription: {
          include: {
            items: true,
            patient: { select: { fullName: true, mrn: true } },
            doctor: { include: { employee: { select: { user: { select: { fullName: true } } } } } },
          },
        },
        dispenseRecords: { include: { batch: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /**
   * Atomically dispenses a pharmacy order with negative-stock prevention and duplicate-dispense guard.
   */
  async dispenseOrder(
    orderId: string,
    allocations: Array<{ batchId: string; quantity: number }>,
    actor: AuthenticatedUser,
  ) {
    const { order, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.pharmacyOrder.findUnique({ where: { id: orderId } });
      if (!existing) throw new NotFoundException('Pharmacy order not found');
      if (existing.status !== 'PENDING') {
        throw new ConflictException('Order already dispensed (duplicate dispensing prevented)');
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21008)`;
      const rx = existing.prescriptionId ? await tx.prescription.findUnique({
        where: { id: existing.prescriptionId }, include: { items: true },
      }) : null;
      if (existing.prescriptionId && rx?.status !== 'APPROVED') throw new ConflictException('Prescription is not active');
      const remaining = new Map<string, number>();
      for (const item of rx?.items ?? []) {
        if (!item.medicineId) throw new BadRequestException('Prescription needs a catalog match before dispensing');
        remaining.set(item.medicineId, (remaining.get(item.medicineId) ?? 0) + item.quantity);
      }
      if (!allocations.length) throw new BadRequestException('Missing allocations');
      const claim = await tx.pharmacyOrder.updateMany({
        where: { id: orderId, status: 'PENDING' }, data: { status: 'DISPENSED' },
      });
      if (!claim.count) throw new ConflictException('Order already processed');
      let totalMinor = 0;
      for (const alloc of allocations) {
        if (!alloc || typeof alloc.batchId !== 'string' || !Number.isSafeInteger(alloc.quantity) || alloc.quantity <= 0) throw new BadRequestException('Quantity must be positive');

        const updatedBatch = await tx.medicineBatch.updateMany({
          where: { id: alloc.batchId, expiryDate: { gt: new Date() }, quantityOnHand: { gte: alloc.quantity } },
          data: { quantityOnHand: { decrement: alloc.quantity } },
        });

        if (updatedBatch.count === 0) {
          throw new ConflictException(`Insufficient batch stock for batch ${alloc.batchId}`);
        }

        const batch = await tx.medicineBatch.findUniqueOrThrow({ where: { id: alloc.batchId } });
        if (rx) {
          const left = (remaining.get(batch.medicineId) ?? 0) - alloc.quantity;
          if (left < 0) throw new BadRequestException('Batch does not match prescription');
          remaining.set(batch.medicineId, left);
        }
        totalMinor += batch.mrpMinor * alloc.quantity;

        await tx.dispenseRecord.create({
          data: {
            pharmacyOrderId: orderId,
            batchId: batch.id,
            quantity: alloc.quantity,
            unitPriceMinor: batch.mrpMinor,
          },
        });

        await tx.inventoryTransaction.create({
          data: {
            batchId: batch.id,
            deltaQty: -alloc.quantity,
            reason: 'DISPENSE',
            referenceId: orderId,
            performedById: actor.userId,
          },
        });
      }

      if ([...remaining.values()].some(q => q !== 0)) throw new BadRequestException('Incomplete prescription');
      const done = await tx.pharmacyOrder.update({
        where: { id: orderId },
        data: { status: 'DISPENSED', totalMinor, dispensedById: actor.userId, dispensedAt: new Date() },
      });

      if (existing.prescriptionId) {
        await tx.prescription.update({
          where: { id: existing.prescriptionId },
          data: { status: 'DISPENSED' },
        });
      }

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.PHARMACY_ORDER_UPDATED,
        targetRooms: ['role:PHARMACIST', 'role:ACCOUNTANT', 'management', `patient:${existing.patientId}`],
        payload: { orderId, status: 'DISPENSED', totalMinor },
      });
      return { order: done, outboxEvent: evt };
    });

    await this.outbox.publishImmediate(outboxEvent.id);
    return order;
  }

  listSuppliers() {
    return this.prisma.supplier.findMany({ orderBy: { name: 'asc' } });
  }
}
