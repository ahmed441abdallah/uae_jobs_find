import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobSourceName } from '@prisma/client';
import { AppConfig } from '../config/configuration';
import {
  classifyTitle,
  normalizeCity,
  parseEmploymentType,
  parseExperienceLevel,
} from '../common/constants';
import { NormalizedJob } from '../common/normalized-job.interface';
import { BaseHttpProvider, parseSalary } from './base-http.provider';
import { ProviderQuery } from './job-provider.interface';

/**
 * Indeed UAE adapter.
 *
 * Uses ONLY Indeed's official partner APIs (Publisher / Job Sync API) or
 * a compliant third-party service licensed to redistribute Indeed data.
 * Configure via INDEED_API_BASE_URL and INDEED_API_KEY. When
 * unconfigured, the source is reported as temporarily unavailable.
 *
 * Expected response shape from the configured endpoint:
 *   GET /jobs?q=...&l=United%20Arab%20Emirates&fromage=7
 *   -> { "results": [ { jobkey, jobtitle, company, city, remote,
 *        jobType, experience, salary, snippet, url, date, expires } ] }
 */
interface IndeedJobResult {
  jobkey?: string;
  jobtitle?: string;
  company?: string;
  city?: string;
  remote?: boolean;
  jobType?: string;
  experience?: string;
  salary?: string;
  snippet?: string;
  url?: string;
  date?: string;
  expires?: string;
}

@Injectable()
export class IndeedProvider extends BaseHttpProvider {
  readonly name = JobSourceName.INDEED;
  readonly displayName = 'Indeed';

  constructor(configService: ConfigService<AppConfig, true>) {
    super(configService, 'indeed', IndeedProvider.name);
  }

  async fetchJobs(query: ProviderQuery): Promise<NormalizedJob[]> {
    const data = await this.getWithRetry<{ results?: IndeedJobResult[] }>(
      '/jobs',
      {
        q: query.keywords.join(' OR '),
        l: 'United Arab Emirates',
        fromage: query.postedWithinDays,
      },
    );

    const jobs: NormalizedJob[] = [];
    for (const el of data.results ?? []) {
      const job = this.normalize(el, query);
      if (job) jobs.push(job);
    }
    this.logger.log(
      `Indeed: ${jobs.length} jobs for category ${query.category}`,
    );
    return jobs;
  }

  private normalize(
    el: IndeedJobResult,
    query: ProviderQuery,
  ): NormalizedJob | null {
    if (!el.jobtitle || !el.company || !el.url) return null;
    const classified = classifyTitle(el.jobtitle);
    const { city, isRemote } = normalizeCity(
      el.remote ? `Remote ${el.city ?? ''}` : el.city,
    );
    const { salaryMin, salaryMax } = parseSalary(el.salary);
    return {
      title: el.jobtitle.trim(),
      company: el.company.trim(),
      category: classified?.category ?? query.category,
      roleKeyword: classified?.roleKeyword ?? null,
      city,
      isRemote: isRemote || el.remote === true,
      experienceLevel: parseExperienceLevel(el.experience),
      experienceText: el.experience ?? null,
      employmentType: parseEmploymentType(el.jobType),
      salaryMin,
      salaryMax,
      salaryText: el.salary ?? null,
      description: el.snippet ?? null,
      applyUrl: el.url,
      source: JobSourceName.INDEED,
      sourceJobId: el.jobkey ?? null,
      postedAt: el.date ? new Date(el.date) : new Date(),
      expiresAt: el.expires ? new Date(el.expires) : null,
    };
  }
}
