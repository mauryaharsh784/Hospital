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
import {current} from '../../database/workspaces';
import { RoleCode } from '@prisma/client';
import { SecurityService, audit } from './security.service';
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
    private readonly security: SecurityService,
  ) {}

  private async issueTokens(userId: string, role: RoleName, extra: { version:number; browser?:boolean; family?:string; remember?:boolean; patientId?: string | null; departmentId?: string | null }) {
    const accessSecret = this.config.getOrThrow<string>('JWT_ACCESS_SECRET');
    const browser=!!extra.browser;
    const sessionId=crypto.randomUUID();
    const family=extra.family||((extra.remember?'remember:':'browser:')+sessionId);
    const accessToken = await this.jwtService.signAsync(
      { hospital:current().id, sub: userId, role, ver:extra.version, sid:browser?family:undefined, patientId: extra.patientId, departmentId: extra.departmentId },
      { secret: accessSecret, expiresIn: '15m' },
    );

    const rawRefresh = crypto.randomBytes(40).toString('hex');
    const tokenHash = sha256Hex(rawRefresh);
    const expiresAt = new Date(Date.now() + (extra.remember?30:7) * 24 * 60 * 60 * 1000);

    await this.prisma.refreshToken.create({
      data: { id:sessionId,userId, tokenHash, expiresAt,authVersion:extra.version,deviceInfo:browser?family:null },
    });

    return { accessToken, refreshToken: rawRefresh, expiresAt };
  }

  async login(identifier: string, password: string, ipAddress?: string, browser=false,remember=false) {
    const normalized = identifier.trim().toLowerCase();
    const loginKey='LOGIN:'+sha256Hex(normalized);
    const previous=await this.prisma.authChallenge.findUnique({where:{key:loginKey}});
    if(previous&&previous.expiresAt>new Date()&&previous.attempts>=8)throw new UnauthorizedException('Invalid credentials');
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

    const dummy='$2a$12$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
    const ok = await bcrypt.compare(password,user?.passwordHash||dummy);
    // Match the cost of new registrations for existing bcrypt cost-10 credentials.
    if(user&&bcrypt.getRounds(user.passwordHash)===10){
      await bcrypt.compare(password,dummy.replace('$12$','$11$'));
      await bcrypt.compare(password,dummy.replace('$12$','$10$'));
    }
    if (!ok||!user||!user.isActive) {
      const failure={digest:'',expiresAt:new Date(Date.now()+600000),attempts:1};
      await this.prisma.authChallenge.upsert({where:{key:loginKey},create:{key:loginKey,...failure},
        update:previous&&previous.expiresAt<=new Date()?failure:{attempts:{increment:1}}});
      throw new UnauthorizedException('Invalid credentials');
    }

    if(previous)await this.prisma.authChallenge.update({where:{key:loginKey},data:{attempts:0,expiresAt:new Date(0)}});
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
      version:user.authVersion,browser,remember,patientId: user.patient?.id,
      departmentId: user.employee?.departmentId,
    });

    return {
      ...tokens,
      user: {
        hospital:current(),onboarding:user.role.code==='CHIEF_DOCTOR_OWNER'&&!!(await this.prisma.hospitalSetting.findUnique({where:{key:'onboarding'}}))?.value,
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        preferredLanguage: user.preferredLanguage,
        role: user.role.code,
        permissions: user.role.permissions.map((p) => p.permission.key).filter(k=>!user.deniedPermissions.includes(k)),
        employeeId: user.employee?.id ?? null,
        doctorId: user.employee?.doctor?.id ?? null,
        departmentName: user.employee?.department?.name ?? null,
        patientId: user.patient?.id ?? null,
        patientMrn: user.patient?.mrn ?? null,
      },
    };
  }

  async registerPatient(input: {
    identifier:string; code:string; browser?:boolean;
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

    if((input.email&&input.identifier!==input.email)||(!input.email&&input.identifier!==input.phone))throw new BadRequestException('Verify your registration contact.');
    await this.security.consume(input.identifier,'REGISTER',input.code);
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          { phone: input.phone },
          ...(input.email ? [{ email: input.email.toLowerCase() }] : []),
        ],
      },
    });
    if (existing) {
      throw new BadRequestException('Unable to verify these details. Try account recovery or contact reception.');
    }

    const reserved=await this.prisma.staffInvitation.count({where:{OR:[{phone:input.phone},...(input.email?[{email:input.email}]:[])],status:{in:['PENDING','INVITED']}}});
    if(reserved)throw new BadRequestException('Unable to verify these details. Try account recovery or contact reception.');
    const patientRole = await this.prisma.role.findUnique({ where: { code: RoleCode.PATIENT } });
    if (!patientRole) throw new BadRequestException('System roles not seeded');

    const passwordHash = await bcrypt.hash(input.password, 12);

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
          verifiedContact:input.identifier,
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

      await audit(tx,'PATIENT_VERIFIED',createdUser.id,createdUser.id);
      const evt = await this.outbox.enqueue(tx, {
        eventName: REALTIME_EVENTS.PATIENT_REGISTERED,
        targetRooms: ['clinical', 'role:RECEPTIONIST', 'management'],
        payload: { patientId: createdPatient.id, mrn, registeredAt: new Date().toISOString() },
      });

      return { user: createdUser, patient: createdPatient, outboxEvent: evt };
    });

    await this.outbox.publishImmediate(outboxEvent.id);

    const tokens = await this.issueTokens(user.id, 'PATIENT', { version:user.authVersion,browser:input.browser,patientId: patient.id });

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

    if (!stored || stored.revokedAt || stored.expiresAt < new Date() || stored.user.authVersion!==stored.authVersion || !stored.user.isActive) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Rotate refresh token
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });

    if (!claimed.count) throw new UnauthorizedException('Refresh token already used');
    const next=await this.issueTokens(stored.user.id, stored.user.role.code as RoleName, {
      version:stored.authVersion,browser:!!stored.deviceInfo,family:stored.deviceInfo||undefined,remember:!!stored.deviceInfo?.startsWith('remember:'),patientId: stored.user.patient?.id,
      departmentId: stored.user.employee?.departmentId,
    });
    return {...next,remember:!!stored.deviceInfo?.startsWith('remember:')};
  }

  async logout(rawRefresh?: string) {
    if (!rawRefresh) return { ok: true };
    const hash = sha256Hex(rawRefresh);
    const stored=await this.prisma.refreshToken.findUnique({where:{tokenHash:hash}});
    if(stored){
      const family=stored.deviceInfo;
      await this.prisma.refreshToken.updateMany({
        where:{userId:stored.userId,revokedAt:null,...(family?{deviceInfo:family}:{tokenHash:hash})},
        data:{revokedAt:new Date()}
      });
      if(family)this.security.endSession(family);
      await audit(this.prisma,'AUTH_LOGOUT',stored.userId,stored.userId);
    }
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
      hospital:current(),
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      preferredLanguage: user.preferredLanguage,
      role: user.role.code,
      permissions: user.role.permissions.map((p) => p.permission.key).filter(k=>!user.deniedPermissions.includes(k)),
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
