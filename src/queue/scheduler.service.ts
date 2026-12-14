import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { AppConfig } from '../config/configuration';
import {
  JOB_FETCH_CRON,
  JOB_FETCH_JOB_NAME,
  JOB_FETCH_QUEUE,
} from './queue.constants';

/**
 * Registers the repeatable BullMQ job that triggers a fetch cycle
 * every 30 minutes (see JOB_FETCH_CRON).
 */
@Injectable()
export class SchedulerService implements OnModuleInit {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    @InjectQueue(JOB_FETCH_QUEUE) private readonly queue: Queue,
    private readonly configService: ConfigService<AppConfig, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    // Never let queueing failures (e.g. Redis briefly unreachable at boot)
    // crash startup: log and continue. The repeatable job is re-registered
    // on every restart, so a missed registration self-heals.
    try {
      await this.queue.add(
        JOB_FETCH_JOB_NAME,
        {},
        {
          repeat: { pattern: JOB_FETCH_CRON },
          jobId: 'fetch-jobs-repeatable',
          removeOnComplete: 50,
          removeOnFail: 50,
          attempts: 3,
          backoff: { type: 'exponential', delay: 30000 },
        },
      );
      this.logger.log(
        `Scheduled job fetch every 30 minutes (cron "${JOB_FETCH_CRON}")`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to schedule repeatable job fetch: ${
          error instanceof Error ? error.message : String(error)
        }. Continuing startup; scheduling will be retried on next restart.`,
      );
    }

    if (this.configService.get('fetchOnStartup', { infer: true })) {
      try {
        await this.queue.add(
          JOB_FETCH_JOB_NAME,
          { trigger: 'startup' },
          { removeOnComplete: 50, removeOnFail: 50 },
        );
        this.logger.log('Queued an immediate fetch cycle on startup');
      } catch (error) {
        this.logger.error(
          `Failed to queue startup fetch cycle: ${
            error instanceof Error ? error.message : String(error)
          }. Continuing startup.`,
        );
      }
    }
  }
}
