import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job as BullJob } from 'bullmq';
import { JobsService } from '../jobs/jobs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProvidersService } from '../providers/providers.service';
import { JOB_FETCH_QUEUE } from './queue.constants';

/**
 * One fetch cycle:
 * 1. pull normalized jobs from every configured provider
 *    (unconfigured/failed sources are marked unavailable, cycle continues);
 * 2. ingest with cross-source deduplication;
 * 3. expire stale listings;
 * 4. notify users about NEW jobs matching their alerts.
 */
@Processor(JOB_FETCH_QUEUE)
export class JobFetchProcessor extends WorkerHost {
  private readonly logger = new Logger(JobFetchProcessor.name);

  constructor(
    private readonly providersService: ProvidersService,
    private readonly jobsService: JobsService,
    private readonly notificationsService: NotificationsService,
  ) {
    super();
  }

  async process(job: BullJob): Promise<Record<string, unknown>> {
    const startedAt = Date.now();
    this.logger.log(`Fetch cycle started (job ${job.id})`);

    const { jobs, sources } = await this.providersService.fetchAllCategories(7);
    for (const source of sources) {
      this.logger.log(
        `Source ${source.displayName}: ${source.status}, ${source.jobsFound} jobs` +
          (source.error ? ` (${source.error})` : ''),
      );
    }

    const ingest = await this.jobsService.ingest(jobs);
    const expired = await this.jobsService.expireStaleJobs();
    const dispatch = await this.notificationsService.dispatchForNewJobs(
      ingest.inserted,
    );

    const summary = {
      durationMs: Date.now() - startedAt,
      sources: sources.map((s) => ({
        source: s.source,
        status: s.status,
        jobsFound: s.jobsFound,
      })),
      newJobs: ingest.inserted.length,
      refreshedJobs: ingest.updatedCount,
      expiredJobs: expired,
      notificationsSent: dispatch.notificationsSent,
    };
    this.logger.log(`Fetch cycle complete: ${JSON.stringify(summary)}`);
    return summary;
  }
}
