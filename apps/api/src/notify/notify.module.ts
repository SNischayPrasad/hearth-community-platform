import { Global, Module } from '@nestjs/common';
import { NotifyService } from './notify.service';
import { RealtimeClient } from './realtime.client';
import { WebhooksService } from './webhooks.service';
import { NotifyController, WebhooksController } from './notify.controller';

@Global()
@Module({
  providers: [NotifyService, RealtimeClient, WebhooksService],
  controllers: [NotifyController, WebhooksController],
  exports: [NotifyService, RealtimeClient, WebhooksService],
})
export class NotifyModule {}
