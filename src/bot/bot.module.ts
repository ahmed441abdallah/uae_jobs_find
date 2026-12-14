import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { JobsModule } from '../jobs/jobs.module';
import { NOTIFICATION_SENDER } from '../notifications/notification-sender.interface';
import { UsersModule } from '../users/users.module';
import { BotController } from './bot.controller';
import { BotService } from './bot.service';

@Module({
  imports: [UsersModule, JobsModule, AlertsModule],
  controllers: [BotController],
  providers: [
    BotService,
    { provide: NOTIFICATION_SENDER, useExisting: BotService },
  ],
  exports: [BotService, NOTIFICATION_SENDER],
})
export class BotModule {}
