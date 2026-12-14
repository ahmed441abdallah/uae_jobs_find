import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobCategory, JobSourceName } from '@prisma/client';
import { AppConfig } from '../config/configuration';
import {
  classifyTitle,
  normalizeCity,
  parseEmploymentType,
  UAE_CITIES,
} from '../common/constants';
import { NormalizedJob } from '../common/normalized-job.interface';
import { BaseHttpProvider } from './base-http.provider';
import { ProviderQuery } from './job-provider.interface';

/**
 * GulfJobSites adapter — https://gulfjobsites.com/uae/api/
 *
 * Free, read-only JSON API: no account and no API key required, so this
 * source is configured out of the box (default base URL below). It can be
 * disabled with GULFJOBSITES_ENABLED=false, and the base URL can be
 * overridden with GULFJOBSITES_API_BASE_URL.
 *
 * Their terms (checked 2026-12-14) shape this adapter:
 * - "Search, don't copy": do not copy/store/republish the job list in
 *   bulk, do not resell, do not train AI on it. We therefore store only
 *   the minimal fields needed to show a job card, never the summary /
 *   description, and JobsService purges GulfJobSites rows 14 days after
 *   their posted date (see expireStaleJobs).
 * - Every job must link its original `url` (kept verbatim as applyUrl,
 *   including their utm attribution; every bot job card has an
 *   "Apply Now" button and a details link pointing at it).
 * - Max 600 requests/hour/address; the API may stop without notice.
 *   One 30-minute fetch cycle makes at most 25 requests here
 *   (TECH 2 functions + SALES/CUSTOMER_SERVICE/CALL_CENTER 1 each,
 *   up to 5 pages of 10 per function, stopping early when `more` is
 *   false) — i.e. <= 50/hour, far under the limit, on top of the shared
 *   throttle/retry in BaseHttpProvider.
 *
 * Endpoint: GET /jobs.json?function=...&posted=7d&page=1
 *   -> { jobs: [{ id, title, employer, location, emirate, work_type,
 *        functions, nationals_only, posted, summary, url,
 *        employer_url }], page, more, about_total, ... }
 */

interface GulfJobSitesJob {
  id?: number | string;
  title?: string;
  employer?: string;
  location?: string;
  emirate?: string;
  work_type?: string; // e.g. "Full-time", "On-site", "" (often empty)
  functions?: string[];
  nationals_only?: boolean;
  posted?: string; // "YYYY-MM-DD"
  summary?: string; // deliberately never stored (terms, may contain HTML)
  url?: string;
  employer_url?: string;
}

interface GulfJobSitesResponse {
  jobs?: GulfJobSitesJob[];
  page?: number;
  more?: boolean;
  about_total?: number;
}

export interface GulfJobSitesFunctionQuery {
  /** Value for the API's `function` parameter. */
  fn: string;
  /** Optional keyword query (`q`, <= 100 chars). */
  q?: string;
}

/** Bot category -> GulfJobSites function filter(s). */
export const GULFJOBSITES_CATEGORY_QUERIES: Record<
  JobCategory,
  GulfJobSitesFunctionQuery[]
> = {
  [JobCategory.TECH]: [
    { fn: 'software-engineering' },
    { fn: 'information-technology' },
  ],
  [JobCategory.SALES]: [{ fn: 'sales-business-development' }],
  [JobCategory.CUSTOMER_SERVICE]: [{ fn: 'customer-service' }],
  // No dedicated call-center function exists; narrow the customer-service
  // function with a keyword query so this is not a duplicate fetch.
  [JobCategory.CALL_CENTER]: [{ fn: 'customer-service', q: 'call center' }],
};

/** The API serves pages 1-5, 10 jobs per page. */
export const GULFJOBSITES_MAX_PAGES = 5;

/** Map the bot's posted-within window to the API's `posted` parameter. */
export function gulfJobSitesPostedParam(postedWithinDays: number): string {
  if (postedWithinDays <= 1) return '24h';
  if (postedWithinDays <= 7) return '7d';
  return '30d';
}

@Injectable()
export class GulfJobSitesProvider extends BaseHttpProvider {
  readonly name = JobSourceName.GULFJOBSITES;
  readonly displayName = 'GulfJobSites';

  constructor(configService: ConfigService<AppConfig, true>) {
    super(configService, 'gulfjobsites', GulfJobSitesProvider.name);
  }

  async fetchJobs(query: ProviderQuery): Promise<NormalizedJob[]> {
    const posted = gulfJobSitesPostedParam(query.postedWithinDays);
    const bySourceId = new Map<string, NormalizedJob>();

    for (const { fn, q } of GULFJOBSITES_CATEGORY_QUERIES[query.category]) {
      for (let page = 1; page <= GULFJOBSITES_MAX_PAGES; page++) {
        const data = await this.getWithRetry<GulfJobSitesResponse>(
          '/jobs.json',
          {
            function: fn,
            posted,
            page,
            ...(q ? { q } : {}),
          },
        );
        for (const el of data.jobs ?? []) {
          const job = normalizeGulfJobSitesJob(el, query.category);
          if (!job) continue;
          // Dedupe across pages and across functions (e.g. a job filed
          // under both software-engineering and information-technology).
          const key = job.sourceJobId ?? job.applyUrl;
          if (!bySourceId.has(key)) bySourceId.set(key, job);
        }
        if (!data.more) break;
      }
    }

    const jobs = [...bySourceId.values()];
    this.logger.log(
      `GulfJobSites: ${jobs.length} jobs for category ${query.category}`,
    );
    return jobs;
  }
}

/**
 * Normalize one API job. Exported for unit tests.
 * Returns null for entries missing the essentials (title/employer/url).
 */
export function normalizeGulfJobSitesJob(
  el: GulfJobSitesJob,
  queryCategory: JobCategory,
): NormalizedJob | null {
  if (!el.title?.trim() || !el.employer?.trim() || !el.url?.trim()) {
    return null;
  }

  // The function filter is a strong category signal, so it wins — except
  // between CUSTOMER_SERVICE and CALL_CENTER, which share one function:
  // there the title decides (e.g. "Call Center Agent" fetched under
  // customer-service belongs in CALL_CENTER, and vice versa).
  const classified = classifyTitle(el.title);
  let category = queryCategory;
  if (
    classified &&
    (queryCategory === JobCategory.CUSTOMER_SERVICE ||
      queryCategory === JobCategory.CALL_CENTER) &&
    (classified.category === JobCategory.CUSTOMER_SERVICE ||
      classified.category === JobCategory.CALL_CENTER)
  ) {
    category = classified.category;
  }

  const { city, isRemote } = gulfJobSitesCity(el);

  return {
    title: el.title.trim(),
    company: el.employer.trim(),
    category,
    roleKeyword:
      classified && classified.category === category
        ? classified.roleKeyword
        : null,
    city,
    isRemote,
    // The API publishes no experience or salary fields.
    experienceLevel: null,
    experienceText: null,
    // "Full-time" -> FULL_TIME, "Remote" -> REMOTE; "On-site"/"" -> null.
    employmentType: parseEmploymentType(el.work_type),
    salaryMin: null,
    salaryMax: null,
    salaryText: null,
    // Terms: search, don't copy — never store their summary/description.
    description: null,
    // Kept verbatim: carries GulfJobSites' utm attribution.
    applyUrl: el.url.trim(),
    source: JobSourceName.GULFJOBSITES,
    sourceJobId: el.id === undefined || el.id === null ? null : String(el.id),
    postedAt: parsePostedDate(el.posted),
    expiresAt: null,
  };
}

function gulfJobSitesCity(el: GulfJobSitesJob): {
  city: string;
  isRemote: boolean;
} {
  const emirate = (el.emirate ?? '').replace(/-/g, ' ').trim();
  const location = (el.location ?? '').replace(/-/g, ' ').trim();
  const remoteHint =
    /remote/i.test(location) || /remote/i.test(el.work_type ?? '');

  const raw = emirate || location;
  const mentionsKnownCity = UAE_CITIES.some(
    (city) => city !== 'Remote' && raw.toLowerCase().includes(city.toLowerCase()),
  );
  if (!mentionsKnownCity && !/remote/i.test(raw)) {
    // Emirate empty and location is just "United Arab Emirates" (or
    // empty): the emirate is genuinely unknown, so say "UAE" instead of
    // normalizeCity's Dubai default. Such jobs match "All UAE" searches.
    return { city: 'UAE', isRemote: remoteHint };
  }
  const { city, isRemote } = normalizeCity(raw);
  return { city, isRemote: isRemote || remoteHint };
}

function parsePostedDate(posted: string | undefined): Date {
  if (posted) {
    const date = new Date(`${posted.trim()}T00:00:00.000Z`);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return new Date();
}
