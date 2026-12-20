import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { RoleCode } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { generateOpaqueRef, sha256Hex } from '../../common/utils/crypto.util';
import { REALTIME_EVENTS, RoleName } from '@niramaya/shared';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly outbox: OutboxService,
  ) {}

  private async issueTokens(userId: string, role: RoleName, extra: { patientId?: string | null; departmentId?: string | null }) {
    const accessSecret = this.config.get<string>('JWT_ACCESS_SECRET') || 'dev-access-secret-change-me';
    const accessToken = await this.jwtService.signAsync(
      { sub: userId, role, patientId: extra.patientId, departmentId: extra.departmentId },
      { secret: accessSecret, expiresIn: '15m' },
    );

    const rawRefresh = crypto.randomBytes(40).toString('hex');
    const tokenHash = sha256Hex(rawRefresh);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await this.prisma.refreshToken.create({
      data: { userId, tokenHash, expiresAt },
    });

    return { accessToken, refreshToken: rawRefresh, expiresAt };
  }

  async login(identifier: string, password: string, ipAddress?: string) {
    const normalized = identifier.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: normalized }, { phone: identifier.trim() }],
      },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
        employee: { include: { doctor: true, department: true } },
        patient: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid credentials');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: user.id,
        actorRole: user.role.code,
        action: 'AUTH_LOGIN',
        entityType: 'User',
        entityId: user.id,
        ipAddress,
      },
    });

    const tokens = await this.issueTokens(user.id, user.role.code as RoleName, {
      patientId: user.patient?.id,
      departmentId: user.employee?.departmentId,
    });

    return {
      ...tokens,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        preferredLanguage: user.preferredLanguage,
        role: user.role.code,
        permissions: user.role.permissions.map((p) => p.permission.key),
        employeeId: user.employee?.id ?? null,
        doctorId: user.employee?.doctor?.id ?? null,
        departmentName: user.employee?.department?.name ?? null,
        patientId: user.patient?.id ?? null,
        patientMrn: user.patient?.mrn ?? null,
      },
    };
  }

  async registerPatient(input: {
    fullName: string;
    phone: string;
    email?: string;
    password: string;
    gender?: 'MALE' | 'FEMALE' | 'OTHER' | 'UNDISCLOSED';
    dateOfBirth?: string;
    preferredLanguage?: string;
  }) {
    if (!input.password || input.password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters');
    }

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          { phone: input.phone },
          ...(input.email ? [{ email: input.email.toLowerCase() }] : []),
        ],
      },
    });
    if (existing) {
      throw new ConflictException('Account with this phone or email already exists');
    }

    const patientRole = await this.prisma.role.findUnique({ where: { code: RoleCode.PATIENT } });
    if (!patientRole) throw new BadRequestException('System roles not seeded');

    const passwordHash = await bcrypt.hash(input.password, 10);

    const { user, patient, outboxEvent } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(21009)`;
      const count = await tx.patient.count();
      const mrn = `NCH-${new Date().getFullYear()}-${String(count + 1001).padStart(6, '0')}`;

      const createdUser = await tx.user.create({
        data: {
          fullName: input.fullName,
          phone: input.phone,
          email: input.email ? input.email.toLowerCase() : null,
          passwordHash,
          preferredLanguage: input.preferredLanguage || 'en',
          roleId: patientRole.id,
        },
      });

      const createdPatient = await tx.patient.create({
        data: {
          mrn,
          qrRefToken: generateOpaqueRef('QR'),
          userId: createdUser.id,
          fullName: input.fullName,
          phone: input.phone,
          email: input.email ? input.email.toLowerCase() : null,
          gender: input.gender || 'UNDISCLOSED',
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
        },
      });

      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.PATIENT_REGISTERED,
        targetRooms: ['clinical', 'role:RECEPTIONIST', 'management'],
        payload: { patientId: createdPatient.id, mrn, registeredAt: new Date().toISOString() },
      });

      return { user: createdUser, patient: createdPatient, outboxEvent: evt };
    });

    await this.outbox.publishImmediate(outboxEvent.id);

    const tokens = await this.issueTokens(user.id, 'PATIENT', { patientId: patient.id });

    return {
      ...tokens,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        preferredLanguage: user.preferredLanguage,
        role: 'PATIENT',
        permissions: ['notifications:own'],
        patientId: patient.id,
        patientMrn: patient.mrn,
      },
    };
  }

  async refresh(rawRefresh: string) {
    const hash = sha256Hex(rawRefresh);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hash },
      include: {
        user: { include: { role: true, employee: true, patient: true } },
      },
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date() || !stored.user.isActive) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Rotate refresh token
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });

    if (!claimed.count) throw new UnauthorizedException('Refresh token already used');
    return this.issueTokens(stored.user.id, stored.user.role.code as RoleName, {
      patientId: stored.user.patient?.id,
      departmentId: stored.user.employee?.departmentId,
    });
  }

  async logout(rawRefresh?: string) {
    if (!rawRefresh) return { ok: true };
    const hash = sha256Hex(rawRefresh);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
        employee: { include: { doctor: true, department: true, shift: true } },
        patient: true,
      },
    });
    if (!user) throw new UnauthorizedException();
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      preferredLanguage: user.preferredLanguage,
      role: user.role.code,
      permissions: user.role.permissions.map((p) => p.permission.key),
      employeeId: user.employee?.id ?? null,
      employeeCode: user.employee?.employeeCode ?? null,
      doctorId: user.employee?.doctor?.id ?? null,
      departmentName: user.employee?.department?.name ?? null,
      shift: user.employee?.shift ?? null,
      patientId: user.patient?.id ?? null,
      patientMrn: user.patient?.mrn ?? null,
      qrRefToken: user.patient?.qrRefToken ?? null,
    };
  }
}
