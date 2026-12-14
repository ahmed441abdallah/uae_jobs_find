import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration, { validateConfig } from './config/configuration';
import { PrismaModule } from './prisma/prisma.module';
import { QueueModule } from './queue/queue.module';

/**
 * Worker-only module: BullMQ processor + scheduler, no HTTP server.
 * BotModule is pulled in transitively (NotificationsModule) purely as
 * the notification sender; BOT_LAUNCH_UPDATES=false stops it from
 * competing for Telegram updates with the app process.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateConfig,
    }),
    PrismaModule,
    QueueModule,
  ],
})
export class WorkerModule {}
