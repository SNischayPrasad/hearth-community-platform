import { createParamDecorator, ExecutionContext, Global, Module } from '@nestjs/common';
import { JwtGuard, OptionalJwtGuard } from './auth.guard';
import type { AuthUser } from './auth.guard';

@Global()
@Module({ providers: [JwtGuard, OptionalJwtGuard], exports: [JwtGuard, OptionalJwtGuard] })
export class CommonModule {}

/** `@CurrentUser() user: AuthUser` — the decoded JWT attached by the guards. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser | undefined =>
  ctx.switchToHttp().getRequest().user);
