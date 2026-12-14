import { JobCategory, JobSourceName } from '@prisma/client';
import { NormalizedJob } from '../common/normalized-job.interface';

export interface ProviderQuery {
  category: JobCategory;
  /** Role keywords for this category, e.g. ["Frontend Developer", ...]. */
  keywords: string[];
  /** UAE locations to search, including "Remote". */
  locations: string[];
  /** Only return jobs posted within this many days when supported. */
  postedWithinDays: number;
}

/**
 * Contract every job-source adapter implements.
 *
 * Adapters may ONLY talk to official APIs, authorized feeds, or compliant
 * third-party services configured via environment variables. No scraping,
 * no login/CAPTCHA bypass, no robots.txt violations.
 */
export interface JobProvider {
  readonly name: JobSourceName;
  readonly displayName: string;
  /** False when API base URL / key are not configured. */
  isConfigured(): boolean;
  /**
   * Fetch and normalize jobs for one category query.
   * Throws on transport/API errors; the caller records the failure and
   * marks the source temporarily unavailable.
   */
  fetchJobs(query: ProviderQuery): Promise<NormalizedJob[]>;
}

export const JOB_PROVIDERS = 'JOB_PROVIDERS';
