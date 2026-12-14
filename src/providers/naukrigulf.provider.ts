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
 * NaukriGulf adapter.
 *
 * Uses ONLY NaukriGulf's official partner/feed access or a compliant
 * third-party service licensed to redistribute NaukriGulf data.
 * Configure via NAUKRIGULF_API_BASE_URL and NAUKRIGULF_API_KEY. When
 * unconfigured, the source is reported as temporarily unavailable.
 *
 * Expected response shape from the configured endpoint:
 *   GET /jobs?keywords=...&location=UAE&freshnessDays=7
 *   -> { "jobs": [ { jobId, title, companyName, location, workMode,
 *        employmentType, experience, salary, description, applyUrl,
 *        postedDate, expiryDate } ] }
 */
interface NaukriGulfJob {
  jobId?: string;
  title?: string;
  companyName?: string;
  location?: string;
  workMode?: string; // On-site | Hybrid | Remote
  employmentType?: string;
  experience?: string; // e.g. "2-4 years"
  salary?: string; // e.g. "AED 6,000 - 8,000"
  description?: string;
  applyUrl?: string;
  postedDate?: string;
  expiryDate?: string;
}

@Injectable()
export class NaukriGulfProvider extends BaseHttpProvider {
  readonly name = JobSourceName.NAUKRIGULF;
  readonly displayName = 'NaukriGulf';

  constructor(configService: ConfigService<AppConfig, true>) {
    super(configService, 'naukrigulf', NaukriGulfProvider.name);
  }

  async fetchJobs(query: ProviderQuery): Promise<NormalizedJob[]> {
    const data = await this.getWithRetry<{ jobs?: NaukriGulfJob[] }>('/jobs', {
      keywords: query.keywords.join(','),
      location: 'UAE',
      freshnessDays: query.postedWithinDays,
    });

    const jobs: NormalizedJob[] = [];
    for (const el of data.jobs ?? []) {
      const job = this.normalize(el, query);
      if (job) jobs.push(job);
    }
    this.logger.log(
      `NaukriGulf: ${jobs.length} jobs for category ${query.category}`,
    );
    return jobs;
  }

  private normalize(
    el: NaukriGulfJob,
    query: ProviderQuery,
  ): NormalizedJob | null {
    if (!el.title || !el.companyName || !el.applyUrl) return null;
    const classified = classifyTitle(el.title);
    const { city, isRemote } = normalizeCity(
      el.workMode === 'Remote' ? `Remote ${el.location ?? ''}` : el.location,
    );
    const { salaryMin, salaryMax } = parseSalary(el.salary);
    return {
      title: el.title.trim(),
      company: el.companyName.trim(),
      category: classified?.category ?? query.category,
      roleKeyword: classified?.roleKeyword ?? null,
      city,
      isRemote: isRemote || el.workMode === 'Remote',
      experienceLevel: parseExperienceLevel(el.experience),
      experienceText: el.experience ?? null,
      employmentType: parseEmploymentType(el.employmentType),
      salaryMin,
      salaryMax,
      salaryText: el.salary ?? null,
      description: el.description ?? null,
      applyUrl: el.applyUrl,
      source: JobSourceName.NAUKRIGULF,
      sourceJobId: el.jobId ?? null,
      postedAt: el.postedDate ? new Date(el.postedDate) : new Date(),
      expiresAt: el.expiryDate ? new Date(el.expiryDate) : null,
    };
  }
}
