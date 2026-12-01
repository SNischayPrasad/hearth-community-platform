import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { IsArray, IsBoolean, IsOptional, IsString, IsUrl } from 'class-validator';
import { JwtGuard, RoleGuard, AuthUser } from '../common/auth.guard';
import { CurrentUser } from '../common/common.module';
import { NotifyService } from './notify.service';
import { WebhooksService } from './webhooks.service';

class SeenDto { @IsOptional() @IsArray() @IsString({ each: true }) ids?: string[] }
class WebhookDto {
  @IsUrl({ require_tld: false }) url: string;
  @IsArray() @IsString({ each: true }) events: string[];
}
class ToggleDto { @IsBoolean() active: boolean }

@Controller('notify')
@UseGuards(JwtGuard)
export class NotifyController {
  constructor(private notify: NotifyService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query('cursor') cursor?: string) {
    return this.notify.list(u.sub, 30, cursor);
  }

  @Get('unread-count')
  async unread(@CurrentUser() u: AuthUser) {
    return { count: await this.notify.unreadCount(u.sub) };
  }

  @Post('seen')
  seen(@CurrentUser() u: AuthUser, @Body() dto: SeenDto) {
    return this.notify.markSeen(u.sub, dto.ids);
  }
}

@Controller('webhooks')
@UseGuards(RoleGuard('ADMIN'))
export class WebhooksController {
  constructor(private hooks: WebhooksService) {}

  @Get() list() { return this.hooks.list(); }

  /** Register a URL to receive signed POSTs for the given events. */
  @Post() register(@Body() dto: WebhookDto) { return this.hooks.register(dto.url, dto.events); }

  @Patch(':id') toggle(@Param('id') id: string, @Body() dto: ToggleDto) { return this.hooks.toggle(id, dto.active); }

  @Delete(':id') remove(@Param('id') id: string) { return this.hooks.remove(id); }
}
