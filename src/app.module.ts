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
 * Main application: Telegram bot + REST admin/health API.
 *
 * The BullMQ processor + scheduler (QueueModule) run in this process
 * by default, so a single process does everything — this is what the
 * Docker Compose `app` service and the single-service free-tier
 * deployment (src/main-combined.ts) rely on. Set
 * RUN_WORKER_IN_PROCESS=false for an API-only process next to a
 * separate worker (src/worker.ts).
 */
const runWorkerInProcess = process.env.RUN_WORKER_IN_PROCESS !== 'false';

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
    ...(runWorkerInProcess ? [QueueModule] : []),
    AdminModule,
    HealthModule,
  ],
})
export class AppModule {}
