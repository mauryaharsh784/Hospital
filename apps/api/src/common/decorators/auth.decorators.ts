import { ForbiddenException, SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import { PermissionKey, RoleName } from '@niramaya/shared';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const PERMISSIONS_KEY = 'requiredPermissions';
export const RequirePermissions = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export interface AuthenticatedUser {
  userId: string;
  email: string | null;
  phone: string;
  fullName: string;
  role: RoleName;
  permissions: string[];
  employeeId?: string | null;
  doctorId?: string | null;
  patientId?: string | null;
  departmentId?: string | null;
}

export function requireAnyPermission(user: AuthenticatedUser, ...keys: PermissionKey[]) {
  if (user.role !== 'CHIEF_DOCTOR_OWNER' && !keys.some(key => user.permissions.includes(key))) {
    throw new ForbiddenException('Insufficient permissions');
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
