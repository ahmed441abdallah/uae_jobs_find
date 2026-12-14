import { Injectable, Logger } from '@nestjs/common';
import { Job, JobCategory, JobSourceName } from '@prisma/client';
import { byFreshness } from '../common/matching';
import { jobFingerprint } from '../common/fingerprint';
import { NormalizedJob } from '../common/normalized-job.interface';
import { PrismaService } from '../prisma/prisma.service';

export interface IngestResult {
  inserted: Job[];
  updatedCount: number;
  skippedExpired: number;
}

export interface JobSearchFilters {
  category?: JobCategory;
  city?: string; // undefined = all UAE
  keywords?: string[];
  experienceLevel?: Job['experienceLevel'];
  employmentType?: Job['employmentType'];
  minSalary?: number;
  maxSalary?: number;
  postedWithinDays?: number;
}

export interface PaginatedJobs {
  jobs: Job[];
  page: number;
  pageSize: number;
  total: number;
  hasNext: boolean;
}

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Persist normalized jobs with cross-source deduplication.
   * The fingerprint unique constraint makes the same vacancy from
   * LinkedIn/Indeed/NaukriGulf collapse into one row; re-seen jobs are
   * refreshed (lastSeenAt, salary, expiry) instead of duplicated.
   * Returns only the genuinely NEW jobs (for notifications).
   */
  async ingest(normalized: NormalizedJob[]): Promise<IngestResult> {
    const inserted: Job[] = [];
    let updatedCount = 0;
    let skippedExpired = 0;
    const now = new Date();

    // Dedupe within the batch itself first (same job from two sources).
    const byFingerprint = new Map<string, NormalizedJob>();
    for (const job of normalized) {
      const fp = jobFingerprint(job);
      if (!byFingerprint.has(fp)) byFingerprint.set(fp, job);
    }

    for (const [fingerprint, job] of byFingerprint) {
      if (job.expiresAt && job.expiresAt.getTime() <= now.getTime()) {
        skippedExpired++;
        continue;
      }
      const existing = await this.prisma.job.findUnique({
        where: { fingerprint },
        select: { id: true },
      });

      if (existing) {
        await this.prisma.job.update({
          where: { fingerprint },
          data: {
            lastSeenAt: now,
            isActive: true,
            salaryMin: job.salaryMin ?? undefined,
            salaryMax: job.salaryMax ?? undefined,
            salaryText: job.salaryText ?? undefined,
            expiresAt: job.expiresAt ?? undefined,
            description: job.description ?? undefined,
          },
        });
        updatedCount++;
      } else {
        const created = await this.prisma.job.create({
          data: {
            fingerprint,
            title: job.title,
            company: job.company,
            category: job.category,
            roleKeyword: job.roleKeyword,
            city: job.city,
            isRemote: job.isRemote,
            experienceLevel: job.experienceLevel,
            experienceText: job.experienceText,
            employmentType: job.employmentType,
            salaryMin: job.salaryMin,
            salaryMax: job.salaryMax,
            salaryText: job.salaryText,
            description: job.description,
            applyUrl: job.applyUrl,
            source: job.source,
            sourceJobId: job.sourceJobId,
            postedAt: job.postedAt,
            expiresAt: job.expiresAt,
            isActive: true,
            firstSeenAt: now,
            lastSeenAt: now,
          },
        });
        inserted.push(created);
      }
    }

    this.logger.log(
      `Ingest complete: ${inserted.length} new, ${updatedCount} refreshed, ` +
        `${skippedExpired} skipped (expired), ` +
        `${normalized.length - byFingerprint.size} in-batch duplicates removed`,
    );
    return { inserted, updatedCount, skippedExpired };
  }

  /**
   * Search active, non-expired jobs with filters and pagination.
   * Results are prioritized: last 24h first, then 3 days, then 7 days.
   */
  async search(
    filters: JobSearchFilters,
    page = 1,
    pageSize = 5,
  ): Promise<PaginatedJobs> {
    const now = new Date();
    const postedWithinDays = filters.postedWithinDays ?? 7;
    const since = new Date(now.getTime() - postedWithinDays * 86400000);

    const where = {
      isActive: true,
      postedAt: { gte: since },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.city
        ? filters.city.toLowerCase() === 'remote'
          ? { isRemote: true }
          : { city: { equals: filters.city, mode: 'insensitive' as const } }
        : {}),
      ...(filters.experienceLevel
        ? {
            OR: [
              { experienceLevel: filters.experienceLevel },
              { experienceLevel: null },
            ],
          }
        : {}),
      ...(filters.employmentType
        ? {
            OR: [
              { employmentType: filters.employmentType },
              { employmentType: null },
            ],
          }
        : {}),
      ...(filters.keywords && filters.keywords.length > 0
        ? {
            AND: [
              {
                OR: filters.keywords.map((k) => ({
                  title: { contains: k, mode: 'insensitive' as const },
                })),
              },
            ],
          }
        : {}),
    };

    // Fetch a bounded candidate set, apply salary-overlap + freshness
    // ordering in memory (salary overlap is awkward to express in SQL
    // with nullable bounds), then paginate.
    const candidates = await this.prisma.job.findMany({
      where,
      orderBy: { postedAt: 'desc' },
      take: 500,
    });

    const salaryFiltered = candidates.filter((job) => {
      if (filters.minSalary === undefined && filters.maxSalary === undefined) {
        return true;
      }
      if (job.salaryMin === null && job.salaryMax === null) return true;
      const jobMin = job.salaryMin ?? job.salaryMax ?? 0;
      const jobMax = job.salaryMax ?? job.salaryMin ?? Number.MAX_SAFE_INTEGER;
      const wantMin = filters.minSalary ?? 0;
      const wantMax = filters.maxSalary ?? Number.MAX_SAFE_INTEGER;
      return jobMax >= wantMin && jobMin <= wantMax;
    });

    const sorted = salaryFiltered.sort((a, b) => byFreshness(a, b, now));
    const total = sorted.length;
    const start = (page - 1) * pageSize;
    const jobs = sorted.slice(start, start + pageSize);

    return { jobs, page, pageSize, total, hasNext: start + pageSize < total };
  }

  async findById(id: string): Promise<Job | null> {
    return this.prisma.job.findUnique({ where: { id } });
  }

  /**
   * Mark jobs past their expiry (or unseen for 14 days) inactive.
   *
   * GulfJobSites rows are additionally PURGED (deleted) 14 days after
   * their posted date: their terms say "search, don't copy", so we do
   * not retain their listings beyond a short working window. They fall
   * outside the 7-day fetch window by then, so deduplication is not
   * harmed. Deleting cascades to saved_jobs / sent_notifications rows
   * for those jobs. Other sources keep the mark-inactive behaviour.
   */
  async expireStaleJobs(): Promise<number> {
    const now = new Date();
    const unseenCutoff = new Date(now.getTime() - 14 * 86400000);
    const result = await this.prisma.job.updateMany({
      where: {
        isActive: true,
        OR: [{ expiresAt: { lte: now } }, { lastSeenAt: { lt: unseenCutoff } }],
      },
      data: { isActive: false },
    });
    if (result.count > 0) {
      this.logger.log(`Marked ${result.count} stale/expired jobs inactive`);
    }

    const purged = await this.prisma.job.deleteMany({
      where: {
        source: JobSourceName.GULFJOBSITES,
        postedAt: { lt: unseenCutoff },
      },
    });
    if (purged.count > 0) {
      this.logger.log(
        `Purged ${purged.count} GulfJobSites jobs posted over 14 days ago ` +
          '(source terms: search, don\'t copy)',
      );
    }
    return result.count + purged.count;
  }
}
