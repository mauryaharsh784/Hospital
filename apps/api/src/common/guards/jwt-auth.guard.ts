import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import { current } from "../../database/workspaces";
import { ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthGuard } from "@nestjs/passport";
import { IS_PUBLIC_KEY } from "../decorators/auth.decorators";

@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") implements CanActivate {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    if (current().expires) {
      const path = req.route.path as string;
      const syntheticId = /^c[a-z0-9]{24}$/.test(req.params.id);
      const oneField = Object.keys(req.body || {}).length === 1;
      const allowed =
        (syntheticId &&
          oneField &&
          ((req.method === "PATCH" &&
            path.endsWith("/queue/tokens/:id/status") &&
            ["CALLED", "MISSED", "WAITING"].includes(req.body.status)) ||
            (req.method === "POST" &&
              path.endsWith("/queue/appointments/:id/check-in") &&
              ["NORMAL", "EMERGENCY"].includes(req.body.priority)))) ||
        ["/auth/refresh", "/auth/logout"].some((s) => path.endsWith(s)) ||
        (req.method === "PATCH" &&
          path.endsWith("/queue/doctors/:id/break") &&
          /^c[a-z0-9]+$/.test(req.params.id) &&
          typeof req.body?.onBreak === "boolean" &&
          Object.keys(req.body).length === 1);
      if (req.method !== "GET" && !allowed)
        throw new ForbiddenException(
          "Demo mode protects patient data. Use only synthetic queue and doctor break controls.",
        );
    }
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }

  handleRequest<TUser>(err: unknown, user: TUser): TUser {
    if (err || !user) {
      throw new UnauthorizedException("Authentication required");
    }
    return user;
  }
}
