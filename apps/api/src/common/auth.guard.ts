import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException, mixin, Type } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuthUser { sub: string; role: Role; username: string }

function extractToken(req: any): string | undefined {
  const h: string | undefined = req.headers?.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : undefined;
}

/** Requires a valid JWT. Role and ban status are re-read from the DB so bans/promotions apply immediately. */
@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private jwt: JwtService, private prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = extractToken(req);
    if (!token) throw new UnauthorizedException('Missing bearer token');
    let payload: AuthUser;
    try { payload = await this.jwt.verifyAsync<AuthUser>(token); }
    catch { throw new UnauthorizedException('Invalid or expired token'); }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub }, select: { role: true, bannedAt: true, username: true },
    });
    if (!user) throw new UnauthorizedException('User no longer exists');
    if (user.bannedAt) throw new ForbiddenException('Your account has been suspended');
    req.user = { sub: payload.sub, role: user.role, username: user.username } satisfies AuthUser;
    return true;
  }
}

/** Attaches `req.user` when a valid token is present, but never blocks (used for "did I vote?" style reads). */
@Injectable()
export class OptionalJwtGuard implements CanActivate {
  constructor(private jwt: JwtService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = extractToken(req);
    if (token) { try { req.user = await this.jwt.verifyAsync(token); } catch { /* anonymous */ } }
    return true;
  }
}

export const ROLE_RANK: Record<Role, number> = { MEMBER: 0, MOD: 1, ADMIN: 2 };

/** `@UseGuards(RoleGuard('MOD'))` — JWT + minimum role (ADMIN > MOD > MEMBER). */
export function RoleGuard(min: keyof typeof Role): Type<CanActivate> {
  @Injectable()
  class RoleGuardMixin implements CanActivate {
    constructor(private inner: JwtGuard) {}
    async canActivate(ctx: ExecutionContext) {
      await this.inner.canActivate(ctx);
      const user: AuthUser = ctx.switchToHttp().getRequest().user;
      if (ROLE_RANK[user.role] < ROLE_RANK[min]) throw new ForbiddenException(`Requires ${min} role`);
      return true;
    }
  }
  return mixin(RoleGuardMixin);
}
