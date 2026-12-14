import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminModule } from './admin/admin.module';
import { AlertsModule } from './alerts/alerts.module';
import { BotModule } from './bot/bot.module';
import configuration, { validateConfig } from './config/configuration';
import { HealthModule } from './health/health.module';
import { JobsModule } from './jobs/jobs.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProvidersModule } from './providers/providers.module';
import { QueueModule } from './queue/queue.module';
import { UsersModule } from './users/users.module';

/**
 * Main application: Telegram bot + REST admin/health API + scheduler.
 * The BullMQ processor is registered here too, so a single process can
 * run everything; in Docker the worker runs as its own service.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateConfig,
    }),
    PrismaModule,
    ProvidersModule,
    JobsModule,
    UsersModule,
    AlertsModule,
    BotModule,
    QueueModule,
    AdminModule,
    HealthModule,
  ],
})
export class AppModule {}
