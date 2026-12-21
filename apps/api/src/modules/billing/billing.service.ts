import {current} from '../../database/workspaces';
import { Injectable, BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { PaymentMethod, InvoiceStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { hmacVerify } from '../../common/utils/crypto.util';
import { REALTIME_EVENTS } from '@niramaya/shared';

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  async listInvoices(actor: AuthenticatedUser) {
    const where = actor.role === 'PATIENT' ? { patientId: actor.patientId || '__none__' } : {};
    return this.prisma.invoice.findMany({
      where,
      include: {
        patient: { select: { id: true, fullName: true, mrn: true } },
        items: true,
        payments: { include: { refunds: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async createInvoice(
    input: {
      patientId: string;
      discountMinor?: number;
      discountNote?: string;
      taxMinor?: number;
      items: Array<{ departmentTag: string; description: string; quantity: number; unitPriceMinor: number }>;
    },
    actor: AuthenticatedUser,
  ) {
    if (!input.items.length) throw new BadRequestException('Invoice must contain at least one item');
    for (const it of input.items) {
      if (!it || !Number.isSafeInteger(it.quantity) || !Number.isSafeInteger(it.unitPriceMinor) || it.quantity <= 0 || it.unitPriceMinor < 0) {
        throw new BadRequestException('Invalid item quantity or price');
      }
    }

    const subtotalMinor = input.items.reduce((s, it) => s + it.quantity * it.unitPriceMinor, 0);
    const discountMinor = Math.max(0, Math.min(subtotalMinor, input.discountMinor || 0));
    const taxMinor = Math.max(0, input.taxMinor || 0);
    const totalMinor = subtotalMinor - discountMinor + taxMinor;

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21004)`;
      const count = await tx.invoice.count();
      const inv = await tx.invoice.create({
        data: {
          invoiceNumber: `INV-${new Date().getFullYear()}-${String(count + 1001).padStart(4, '0')}`,
          patientId: input.patientId,
          subtotalMinor,
          discountMinor,
          taxMinor,
          totalMinor,
          discountNote: input.discountNote,
          items: {
            create: input.items.map((it) => ({
              departmentTag: it.departmentTag,
              description: it.description,
              quantity: it.quantity,
              unitPriceMinor: it.unitPriceMinor,
              totalMinor: it.quantity * it.unitPriceMinor,
            })),
          },
        },
        include: { items: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'INVOICE_CREATED',
          entityType: 'Invoice',
          entityId: inv.id,
          metadata: { invoiceNumber: inv.invoiceNumber, totalMinor },
        },
      });

      return inv;
    });
  }

  /**
   * Idempotent payment capture in integer minor units (paise).
   */
  async recordPayment(
    input: {
      invoiceId: string;
      amountMinor: number;
      method: PaymentMethod;
      idempotencyKey: string;
      gatewayRef?: string;
    },
    actorId?: string,
  ) {
    if (!Number.isSafeInteger(input.amountMinor) || typeof input.idempotencyKey !== 'string' || !input.idempotencyKey.trim() || input.amountMinor <= 0) throw new BadRequestException('Amount must be positive');

    // Return existing payment on duplicate idempotencyKey without double-charging
    const existing = await this.prisma.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    const replay = (payment: NonNullable<typeof existing>) => {
      if (payment.invoiceId !== input.invoiceId || payment.amountMinor !== input.amountMinor ||
          payment.method !== input.method || payment.gatewayRef !== (input.gatewayRef ?? null)) {
        throw new BadRequestException('Payment key already used for a different request');
      }
      return payment;
    };
    if (existing) return replay(existing);

    const { payment, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      // Serialize receipt numbering and balance changes with refunds.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21003)`;
      const duplicate = await tx.payment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return { payment: replay(duplicate), outboxEvent: null };
      const invoice = await tx.invoice.findUnique({ where: { id: input.invoiceId } });
      if (!invoice) throw new NotFoundException('Invoice not found');

      const remaining = invoice.totalMinor - invoice.paidMinor;
      if (input.amountMinor > remaining) {
        throw new BadRequestException(`Payment exceeds pending balance (${remaining} paise)`);
      }

      const count = await tx.payment.count();
      const created = await tx.payment.create({
        data: {
          paymentNumber: `PAY-${new Date().getFullYear()}-${String(count + 1001).padStart(4, '0')}`,
          invoiceId: invoice.id,
          amountMinor: input.amountMinor,
          method: input.method,
          status: 'SUCCEEDED',
          idempotencyKey: input.idempotencyKey,
          gatewayRef: input.gatewayRef,
          receivedById: actorId,
        },
      });

      const newPaid = invoice.paidMinor + input.amountMinor;
      const newStatus: InvoiceStatus = newPaid >= invoice.totalMinor ? InvoiceStatus.PAID : InvoiceStatus.PARTIAL;
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { paidMinor: newPaid, status: newStatus },
      });

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.PAYMENT_SUCCEEDED,
        targetRooms: ['role:ACCOUNTANT', 'management', `patient:${invoice.patientId}`],
        payload: { invoiceId: invoice.id, paymentId: created.id, amountMinor: input.amountMinor, method: input.method },
      });

      return { payment: created, outboxEvent: evt };
    });

    if (outboxEvent) await this.outbox.publishImmediate(outboxEvent.id);
    return payment;
  }

  /**
   * Verified webhook endpoint for online payment gateways (never trust frontend-only status).
   */
  async handleWebhook(rawBody: string, signature: string, payload: { invoiceId: string; amountMinor: number; gatewayRef: string; idempotencyKey: string }) {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET;
    if(!secret||current().id!=='legacy')throw new UnauthorizedException('Payment integration unavailable');
    if (!signature || !hmacVerify(rawBody, signature, secret)) {
      throw new UnauthorizedException('Invalid payment webhook signature');
    }
    return this.recordPayment({
      invoiceId: payload.invoiceId,
      amountMinor: payload.amountMinor,
      method: PaymentMethod.ONLINE_GATEWAY,
      idempotencyKey: payload.idempotencyKey,
      gatewayRef: payload.gatewayRef,
    });
  }

  async refundPayment(paymentId: string, amountMinor: number, reason: string, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21003)`;
      const pay = await tx.payment.findUnique({ where: { id: paymentId }, include: { refunds: true, invoice: true } });
      if (!pay) throw new NotFoundException('Payment not found');
      const refundedSoFar = pay.refunds.reduce((s, r) => s + r.amountMinor, 0);
      if (amountMinor <= 0 || refundedSoFar + amountMinor > pay.amountMinor) {
        throw new BadRequestException('Invalid refund amount');
      }

      const refund = await tx.refund.create({
        data: { paymentId, amountMinor, reason, approvedById: actor.userId },
      });

      const newPaid = Math.max(0, pay.invoice.paidMinor - amountMinor);
      await tx.invoice.update({
        where: { id: pay.invoiceId },
        data: { paidMinor: newPaid, status: newPaid === 0 ? InvoiceStatus.REFUNDED : InvoiceStatus.PARTIAL },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.userId,
          actorRole: actor.role,
          action: 'PAYMENT_REFUNDED',
          entityType: 'Payment',
          entityId: paymentId,
          reason,
          metadata: { amountMinor },
        },
      });
      return refund;
    });
  }

  async getRevenueSummary() {
    const [items, totalCollected, totalExpenses, outstanding, refunds] = await Promise.all([
      this.prisma.invoiceItem.groupBy({
        by: ['departmentTag'],
        _sum: { totalMinor: true },
      }),
      this.prisma.payment.aggregate({ where: { status: 'SUCCEEDED' }, _sum: { amountMinor: true } }),
      this.prisma.expense.aggregate({ _sum: { amountMinor: true } }),
      this.prisma.invoice.aggregate({
        // Outstanding balances exclude fully refunded invoices.
        where: { status: { in: ['ISSUED', 'PARTIAL'] } },
        _sum: { totalMinor: true, paidMinor: true },
      }),
      this.prisma.refund.aggregate({_sum:{amountMinor:true}}),
    ]);

    return {
      totalCollectedMinor: (totalCollected._sum.amountMinor || 0) - (refunds._sum.amountMinor || 0),
      totalExpensesMinor: totalExpenses._sum.amountMinor || 0,
      outstandingMinor: (outstanding._sum.totalMinor || 0) - (outstanding._sum.paidMinor || 0),
      byDepartment: items.map((i) => ({ department: i.departmentTag, totalMinor: i._sum.totalMinor || 0 })),
    };
  }
}
