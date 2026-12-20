import { ExecutionContext, ForbiddenException, ConflictException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { BillingService } from './billing/billing.service';
import { InpatientService } from './inpatient/inpatient.service';
import { PharmacyService } from './pharmacy/pharmacy.service';
import { PatientsService } from './patients/patients.service';
import { PublicService } from './public/public.service';
import { formatINR, rupeesToPaise, paiseToRupees, PERMISSIONS } from '@niramaya/shared';

function mockContext(user: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => () => {},
    getClass: () => class {},
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('RBAC, Financial Math, Concurrency & Privacy Guards', () => {
  it('computes money strictly in integer paise without floating-point drift', () => {
    expect(rupeesToPaise(800)).toBe(80000);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(paiseToRupees(165000)).toBe(1650);
    expect(formatINR(165000)).toContain('1,650.00');
  });

  it('enforces backend PermissionsGuard on protected endpoints', () => {
    const reflector = { getAllAndOverride: () => [PERMISSIONS.BILLING_REFUND] } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(() =>
      guard.canActivate(mockContext({ role: 'PATIENT', permissions: ['notifications:own'] })),
    ).toThrow(ForbiddenException);

    expect(
      guard.canActivate(mockContext({ role: 'ACCOUNTANT', permissions: [PERMISSIONS.BILLING_REFUND] })),
    ).toBe(true);

    expect(
      guard.canActivate(mockContext({ role: 'CHIEF_DOCTOR_OWNER', permissions: [] })),
    ).toBe(true);
  });

  it('prevents horizontal privilege escalation in Patient 360', async () => {
    const service = new PatientsService({} as any, {} as any);
    await expect(
      service.getPatient360('patient-other', {
        userId: 'u1',
        email: null,
        phone: '999',
        fullName: 'Patient A',
        role: 'PATIENT',
        permissions: [],
        patientId: 'patient-self',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents double bed allocation when bed is no longer AVAILABLE', async () => {
    const mockTx = {
      bed: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const prisma = { $transaction: (fn: any) => fn(mockTx) };
    const service = new InpatientService(prisma as any, {} as any);

    await expect(
      service.admitPatient(
        { patientId: 'p1', doctorId: 'd1', bedId: 'b1', reason: 'Observation' },
        { userId: 'u1', email: null, phone: '1', fullName: 'Dr', role: 'DOCTOR', permissions: [] },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents duplicate pharmacy dispensing', async () => {
    const mockTx = {
      pharmacyOrder: { findUnique: jest.fn().mockResolvedValue({ id: 'ord1', status: 'DISPENSED' }) },
    };
    const prisma = { $transaction: (fn: any) => fn(mockTx) };
    const service = new PharmacyService(prisma as any, {} as any);

    await expect(
      service.dispenseOrder(
        'ord1',
        [{ batchId: 'b1', quantity: 2 }],
        { userId: 'u1', email: null, phone: '1', fullName: 'Pharm', role: 'PHARMACIST', permissions: [] },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('returns existing payment on duplicate idempotencyKey without charging twice', async () => {
    const existingPay = { id: 'pay-existing', invoiceId: 'inv-1', method: 'UPI', gatewayRef: null, idempotencyKey: 'idem-123', amountMinor: 80000 };
    const prisma = {
      payment: { findUnique: jest.fn().mockResolvedValue(existingPay) },
      $transaction: jest.fn(),
    };
    const service = new BillingService(prisma as any, {} as any);
    const result = await service.recordPayment({
      invoiceId: 'inv-1',
      amountMinor: 80000,
      method: 'UPI',
      idempotencyKey: 'idem-123',
    });
    expect(result).toBe(existingPay);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('never leaks patient names or diagnoses in public waiting-room queue snapshot', async () => {
    const prisma = {
      queueToken: {
        findMany: jest.fn().mockResolvedValue([
          {
            tokenCode: 'CAR-001',
            doctorId: 'd1',
            status: 'WAITING',
            priority: 'NORMAL',
            estimatedWaitMinutes: 12,
            doctor: {
              roomNumber: 'OPD-101',
              onBreak: false,
              employee: { user: { fullName: 'Dr. Kulkarni' } },
              department: { name: 'Cardiology', nameHi: 'हृदय रोग', code: 'CAR' },
            },
          },
        ]),
      },
    };
    const service = new PublicService(prisma as any, {} as any);
    const res = await service.getPublicQueue();
    const serialized = JSON.stringify(res);
    expect(res.items[0].tokenCode).toBe('CAR-001');
    expect(serialized).not.toContain('patientName');
    expect(serialized).not.toContain('diagnosis');
    expect(res.disclaimer.toLowerCase()).toContain('estimate');
  });
});
