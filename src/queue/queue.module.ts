import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProvidersModule } from '../providers/providers.module';
import { AppConfig } from '../config/configuration';
import { buildRedisConnectionOptions } from '../config/redis';
import { JobFetchProcessor } from './job-fetch.processor';
import { JOB_FETCH_QUEUE } from './queue.constants';
import { SchedulerService } from './scheduler.service';

/**
 * BullMQ wiring shared by the API app (scheduler) and the worker
 * process (processor). Both register the same queue; only the worker
 * consumes it in the Docker deployment, but running a single process
 * also works because the processor is registered here.
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => {
        const redis = config.get('redis', { infer: true });
        return {
          // REDIS_URL (Upstash rediss://…) wins over host/port; see
          // src/config/redis.ts.
          connection: buildRedisConnectionOptions(redis),
        };
      },
    }),
    BullModule.registerQueue({ name: JOB_FETCH_QUEUE }),
    ProvidersModule,
    JobsModule,
    NotificationsModule,
  ],
  providers: [JobFetchProcessor, SchedulerService],
})
export class QueueModule {}
