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
 * LinkedIn Jobs adapter.
 *
 * Uses ONLY LinkedIn's official partner APIs (LinkedIn Talent Solutions /
 * Job Posting API) or a compliant third-party service that exposes the
 * same data under license. Configure via LINKEDIN_API_BASE_URL and
 * LINKEDIN_API_KEY. When unconfigured, the source is reported as
 * temporarily unavailable and the bot continues with other sources.
 *
 * Expected response shape from the configured endpoint:
 *   GET /jobs/search?keywords=...&location=United%20Arab%20Emirates&postedWithinDays=7
 *   -> { "elements": [ { id, title, companyName, location, workplaceType,
 *        employmentType, experienceLevel, salary, description,
 *        applyUrl, postedAt, expiresAt } ] }
 */
interface LinkedInJobElement {
  id?: string;
  title?: string;
  companyName?: string;
  location?: string;
  workplaceType?: string; // On-site | Hybrid | Remote
  employmentType?: string;
  experienceLevel?: string;
  salary?: string;
  description?: string;
  applyUrl?: string;
  postedAt?: string;
  expiresAt?: string;
}

@Injectable()
export class LinkedInProvider extends BaseHttpProvider {
  readonly name = JobSourceName.LINKEDIN;
  readonly displayName = 'LinkedIn';

  constructor(configService: ConfigService<AppConfig, true>) {
    super(configService, 'linkedin', LinkedInProvider.name);
  }

  async fetchJobs(query: ProviderQuery): Promise<NormalizedJob[]> {
    const data = await this.getWithRetry<{ elements?: LinkedInJobElement[] }>(
      '/jobs/search',
      {
        keywords: query.keywords.join(' OR '),
        location: 'United Arab Emirates',
        postedWithinDays: query.postedWithinDays,
      },
    );

    const jobs: NormalizedJob[] = [];
    for (const el of data.elements ?? []) {
      const job = this.normalize(el, query);
      if (job) jobs.push(job);
    }
    this.logger.log(
      `LinkedIn: ${jobs.length} jobs for category ${query.category}`,
    );
    return jobs;
  }

  private normalize(
    el: LinkedInJobElement,
    query: ProviderQuery,
  ): NormalizedJob | null {
    if (!el.title || !el.companyName || !el.applyUrl) return null;
    const classified = classifyTitle(el.title);
    const category = classified?.category ?? query.category;
    const { city, isRemote } = normalizeCity(
      el.workplaceType === 'Remote' ? `Remote ${el.location ?? ''}` : el.location,
    );
    const { salaryMin, salaryMax } = parseSalary(el.salary);
    return {
      title: el.title.trim(),
      company: el.companyName.trim(),
      category,
      roleKeyword: classified?.roleKeyword ?? null,
      city,
      isRemote: isRemote || el.workplaceType === 'Remote',
      experienceLevel: parseExperienceLevel(el.experienceLevel),
      experienceText: el.experienceLevel ?? null,
      employmentType:
        parseEmploymentType(el.employmentType) ??
        (el.workplaceType === 'Remote' ? parseEmploymentType('Remote') : null),
      salaryMin,
      salaryMax,
      salaryText: el.salary ?? null,
      description: el.description ?? null,
      applyUrl: el.applyUrl,
      source: JobSourceName.LINKEDIN,
      sourceJobId: el.id ?? null,
      postedAt: el.postedAt ? new Date(el.postedAt) : new Date(),
      expiresAt: el.expiresAt ? new Date(el.expiresAt) : null,
    };
  }
}
