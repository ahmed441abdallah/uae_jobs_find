import { Inject, Injectable, Logger } from '@nestjs/common';
import { JobCategory, SourceStatus } from '@prisma/client';
import { CATEGORY_KEYWORDS, UAE_CITIES } from '../common/constants';
import { NormalizedJob } from '../common/normalized-job.interface';
import { PrismaService } from '../prisma/prisma.service';
import { JOB_PROVIDERS, JobProvider } from './job-provider.interface';

export interface SourceFetchResult {
  source: string;
  displayName: string;
  status: SourceStatus;
  jobsFound: number;
  error?: string;
}

export interface FetchCycleResult {
  jobs: NormalizedJob[];
  sources: SourceFetchResult[];
}

/**
 * Orchestrates one fetch cycle across all providers and categories.
 * A provider that is not configured, or whose API fails, is marked
 * temporarily unavailable (job_sources + search_logs) and the cycle
 * continues with the remaining sources.
 */
@Injectable()
export class ProvidersService {
  private readonly logger = new Logger(ProvidersService.name);

  constructor(
    @Inject(JOB_PROVIDERS) private readonly providers: JobProvider[],
    private readonly prisma: PrismaService,
  ) {}

  async fetchAllCategories(postedWithinDays = 7): Promise<FetchCycleResult> {
    const allJobs: NormalizedJob[] = [];
    const sources: SourceFetchResult[] = [];

    for (const provider of this.providers) {
      const result = await this.fetchFromProvider(provider, postedWithinDays);
      sources.push(result.summary);
      allJobs.push(...result.jobs);
    }

    return { jobs: allJobs, sources };
  }

  private async fetchFromProvider(
    provider: JobProvider,
    postedWithinDays: number,
  ): Promise<{ jobs: NormalizedJob[]; summary: SourceFetchResult }> {
    const sourceRow = await this.prisma.jobSource.upsert({
      where: { name: provider.name },
      create: { name: provider.name, displayName: provider.displayName },
      update: { displayName: provider.displayName },
    });

    if (!provider.isConfigured()) {
      this.logger.warn(
        `${provider.displayName} is not configured (missing API base URL/key, or disabled); ` +
          'marking source temporarily unavailable and continuing.',
      );
      await this.prisma.jobSource.update({
        where: { id: sourceRow.id },
        data: {
          status: SourceStatus.NOT_CONFIGURED,
          lastCheckedAt: new Date(),
          lastError: 'Provider API not configured',
        },
      });
      await this.prisma.searchLog.create({
        data: {
          sourceId: sourceRow.id,
          sourceName: provider.name,
          status: 'SKIPPED_NOT_CONFIGURED',
          jobsFound: 0,
        },
      });
      return {
        jobs: [],
        summary: {
          source: provider.name,
          displayName: provider.displayName,
          status: SourceStatus.NOT_CONFIGURED,
          jobsFound: 0,
          error: 'Provider API not configured',
        },
      };
    }

    const jobs: NormalizedJob[] = [];
    let lastError: string | undefined;

    for (const category of Object.values(JobCategory)) {
      const startedAt = Date.now();
      try {
        const fetched = await provider.fetchJobs({
          category,
          keywords: CATEGORY_KEYWORDS[category],
          locations: [...UAE_CITIES],
          postedWithinDays,
        });
        jobs.push(...fetched);
        await this.prisma.searchLog.create({
          data: {
            sourceId: sourceRow.id,
            sourceName: provider.name,
            query: category,
            status: 'SUCCESS',
            jobsFound: fetched.length,
            durationMs: Date.now() - startedAt,
          },
        });
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `${provider.displayName} fetch failed for ${category}: ${lastError}`,
        );
        await this.prisma.searchLog.create({
          data: {
            sourceId: sourceRow.id,
            sourceName: provider.name,
            query: category,
            status: 'FAILED',
            jobsFound: 0,
            errorMessage: lastError,
            durationMs: Date.now() - startedAt,
          },
        });
      }
    }

    const succeeded = jobs.length > 0 || lastError === undefined;
    await this.prisma.jobSource.update({
      where: { id: sourceRow.id },
      data: {
        status: succeeded ? SourceStatus.AVAILABLE : SourceStatus.UNAVAILABLE,
        lastCheckedAt: new Date(),
        ...(succeeded ? { lastSuccessAt: new Date(), lastError: null } : {}),
        ...(lastError ? { lastError } : {}),
        totalJobsFetched: { increment: jobs.length },
      },
    });

    return {
      jobs,
      summary: {
        source: provider.name,
        displayName: provider.displayName,
        status: succeeded ? SourceStatus.AVAILABLE : SourceStatus.UNAVAILABLE,
        jobsFound: jobs.length,
        error: lastError,
      },
    };
  }
}
