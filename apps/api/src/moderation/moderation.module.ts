import { Body, Controller, Get, Global, Module, Param, Post, Query, UseGuards } from '@nestjs/common';
import { FlagStatus } from '@prisma/client';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { JwtGuard, RoleGuard, AuthUser } from '../common/auth.guard';
import { CurrentUser } from '../common/common.module';
import { scoreToxicity } from '../common/toxicity';
import { ModerationService } from './moderation.service';

class FlagDto {
  @IsOptional() @IsString() postId?: string;
  @IsOptional() @IsString() commentId?: string;
  @IsString() @Length(3, 500) reason: string;
}
class ResolveDto { @IsIn(['APPROVED', 'REJECTED']) status: 'APPROVED' | 'REJECTED' }
class BanDto { @IsString() @Length(3, 300) reason: string }
class ScoreDto { @IsString() @Length(1, 10_000) text: string }

@Controller('moderation')
export class ModerationController {
  constructor(private mod: ModerationService) {}

  /** Any signed-in member can report content. */
  @Post('flag')
  @UseGuards(JwtGuard)
  flag(@CurrentUser() u: AuthUser, @Body() dto: FlagDto) { return this.mod.flag(u.sub, dto); }

  @Get('queue')
  @UseGuards(RoleGuard('MOD'))
  queue(@Query('status') status?: FlagStatus) {
    return this.mod.queue(status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status) ? status : 'PENDING');
  }

  @Get('stats')
  @UseGuards(RoleGuard('MOD'))
  stats() { return this.mod.stats(); }

  @Post('resolve/:id')
  @UseGuards(RoleGuard('MOD'))
  resolve(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ResolveDto) {
    return this.mod.resolve(id, dto.status, u.sub);
  }

  @Post('ban/:userId')
  @UseGuards(RoleGuard('MOD'))
  ban(@CurrentUser() u: AuthUser, @Param('userId') userId: string, @Body() dto: BanDto) {
    return this.mod.ban(u, userId, dto.reason);
  }

  @Post('unban/:userId')
  @UseGuards(RoleGuard('MOD'))
  unban(@Param('userId') userId: string) { return this.mod.unban(userId); }

  /** Dry-run the toxicity scorer — handy for tuning TOXICITY_THRESHOLD. */
  @Post('score')
  @UseGuards(RoleGuard('MOD'))
  score(@Body() dto: ScoreDto) { return { ...scoreToxicity(dto.text), threshold: this.mod.threshold }; }
}

@Global()
@Module({ providers: [ModerationService], controllers: [ModerationController], exports: [ModerationService] })
export class ModerationModule {}
