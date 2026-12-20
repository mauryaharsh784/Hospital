import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { RoleName } from '@niramaya/shared';

interface JwtPayload {
  sub: string;
  role: RoleName;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_ACCESS_SECRET') || 'dev-access-secret-change-me',
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
        employee: { include: { doctor: true } },
        patient: true,
      },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account inactive or not found');
    }

    return {
      userId: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role.code as RoleName,
      permissions: user.role.permissions.map((rp) => rp.permission.key),
      employeeId: user.employee?.id ?? null,
      doctorId: user.employee?.doctor?.id ?? null,
      patientId: user.patient?.id ?? null,
      departmentId: user.employee?.departmentId ?? null,
    };
  }
}
