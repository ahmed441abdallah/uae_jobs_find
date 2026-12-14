import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { BotModule } from '../bot/bot.module';
import { UsersModule } from '../users/users.module';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [AlertsModule, UsersModule, BotModule],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
