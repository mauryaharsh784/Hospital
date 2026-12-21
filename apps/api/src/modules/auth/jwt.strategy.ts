import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { RoleName } from '@niramaya/shared';

import {current} from '../../database/workspaces';
interface JwtPayload { hospital?:string;
  sub: string; ver?:number; sid?:string;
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
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if((payload.hospital??'legacy')!==current().id) throw new UnauthorizedException();
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
        employee: { include: { doctor: true } },
        patient: true,
      },
    });
    if (!user || !user.isActive || user.authVersion!==(payload.ver??0) || user.role.code!==payload.role ||
      (payload.sid&&!await this.prisma.refreshToken.count({where:{deviceInfo:payload.sid,userId:user.id,revokedAt:null,expiresAt:{gt:new Date()}}}))) {
      throw new UnauthorizedException('Account inactive or not found');
    }

    return {
      userId: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role.code as RoleName,
      permissions: user.role.permissions.map((rp) => rp.permission.key).filter(k=>!user.deniedPermissions.includes(k)),
      employeeId: user.employee?.id ?? null,
      doctorId: user.employee?.doctor?.id ?? null,
      patientId: user.patient?.id ?? null,
      departmentId: user.employee?.departmentId ?? null,
    };
  }
}
