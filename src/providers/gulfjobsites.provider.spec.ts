import { ConfigService } from '@nestjs/config';
import { EmploymentType, JobCategory, JobSourceName } from '@prisma/client';
import configuration, {
  AppConfig,
  GULFJOBSITES_DEFAULT_BASE_URL,
} from '../config/configuration';
import {
  GulfJobSitesProvider,
  gulfJobSitesPostedParam,
  normalizeGulfJobSitesJob,
} from './gulfjobsites.provider';
import { ProviderQuery } from './job-provider.interface';

/**
 * GulfJobSites provider tests. HTTP is mocked (getWithRetry is stubbed):
 * no live calls are made.
 */

function makeProvider(configured = true): GulfJobSitesProvider {
  const configService = {
    get: (key: string) =>
      key === 'providers.gulfjobsites'
        ? {
            baseUrl: GULFJOBSITES_DEFAULT_BASE_URL,
            apiKey: '',
            enabled: configured,
            configured,
          }
        : { timeoutMs: 1000, maxRetries: 0, minIntervalMs: 0 },
  } as unknown as ConfigService<AppConfig, true>;
  return new GulfJobSitesProvider(configService);
}

type GetStub = jest.Mock<
  Promise<{ jobs: unknown[]; more: boolean }>,
  [string, Record<string, string | number>]
>;

function stubHttp(
  provider: GulfJobSitesProvider,
  impl: (...args: never[]) => Promise<unknown>,
): GetStub {
  const mock = impl as unknown as GetStub;
  (provider as unknown as { getWithRetry: GetStub }).getWithRetry = mock;
  return mock;
}

function query(category: JobCategory, postedWithinDays = 7): ProviderQuery {
  return { category, keywords: [], locations: [], postedWithinDays };
}

const sampleJob = {
  id: 12345,
  title: 'Sales Executive',
  employer: 'Acme Trading LLC',
  location: 'Dubai',
  emirate: 'Dubai',
  work_type: 'Full-time',
  functions: ['Sales & Business Development'],
  nationals_only: false,
  posted: '2026-12-11',
  summary: '<p>Great <b>role</b> — must never be stored.</p>',
  url: 'https://gulfjobsites.com/uae/jobs/12345?utm_source=api&utm_medium=referral',
  employer_url: 'https://gulfjobsites.com/uae/employers/acme',
};

describe('GulfJobSitesProvider', () => {
  it('is configured without any API key, and reports disabled config', () => {
    expect(makeProvider(true).isConfigured()).toBe(true);
    expect(makeProvider(false).isConfigured()).toBe(false);
    expect(makeProvider(true).name).toBe(JobSourceName.GULFJOBSITES);
    expect(makeProvider(true).displayName).toBe('GulfJobSites');
  });

  it('maps TECH to software-engineering + information-technology', async () => {
    const provider = makeProvider();
    const get = stubHttp(
      provider,
      jest.fn(async () => ({ jobs: [], more: false })),
    );
    await provider.fetchJobs(query(JobCategory.TECH));
    const functions = get.mock.calls.map(([, params]) => params.function);
    expect(functions).toEqual([
      'software-engineering',
      'information-technology',
    ]);
    expect(get.mock.calls[0][0]).toBe('/jobs.json');
  });

  it('maps SALES and CUSTOMER_SERVICE to their functions', async () => {
    const provider = makeProvider();
    const get = stubHttp(
      provider,
      jest.fn(async () => ({ jobs: [], more: false })),
    );
    await provider.fetchJobs(query(JobCategory.SALES));
    await provider.fetchJobs(query(JobCategory.CUSTOMER_SERVICE));
    expect(get.mock.calls.map(([, p]) => p.function)).toEqual([
      'sales-business-development',
      'customer-service',
    ]);
    // No keyword query for these categories.
    expect(get.mock.calls.every(([, p]) => p.q === undefined)).toBe(true);
  });

  it('narrows CALL_CENTER with a call-center keyword query', async () => {
    const provider = makeProvider();
    const get = stubHttp(
      provider,
      jest.fn(async () => ({ jobs: [], more: false })),
    );
    await provider.fetchJobs(query(JobCategory.CALL_CENTER));
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0][1]).toMatchObject({
      function: 'customer-service',
      q: 'call center',
    });
  });

  it('maps postedWithinDays to the posted parameter', async () => {
    expect(gulfJobSitesPostedParam(1)).toBe('24h');
    expect(gulfJobSitesPostedParam(3)).toBe('7d');
    expect(gulfJobSitesPostedParam(7)).toBe('7d');
    expect(gulfJobSitesPostedParam(30)).toBe('30d');

    const provider = makeProvider();
    const get = stubHttp(
      provider,
      jest.fn(async () => ({ jobs: [], more: false })),
    );
    await provider.fetchJobs(query(JobCategory.SALES, 1));
    expect(get.mock.calls[0][1].posted).toBe('24h');
  });

  it('paginates while `more`, caps at page 5, and dedupes by source id', async () => {
    const provider = makeProvider();
    const get = stubHttp(
      provider,
      jest.fn(async (_path: string, params: Record<string, string | number>) => ({
        jobs: [
          { ...sampleJob, id: Number(params.page) },
          // Same job repeated on every page/function: must collapse.
          { ...sampleJob, id: 999 },
        ],
        more: true, // never ends: the page cap must stop it
      })),
    );
    const jobs = await provider.fetchJobs(query(JobCategory.TECH));
    // 2 functions x 5 pages, no more.
    expect(get).toHaveBeenCalledTimes(10);
    expect(get.mock.calls.map(([, p]) => p.page)).toEqual([
      1, 2, 3, 4, 5, 1, 2, 3, 4, 5,
    ]);
    // ids 1..5 plus the repeated 999, each exactly once.
    expect(jobs.map((j) => j.sourceJobId).sort()).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '999',
    ]);
  });

  it('stops paginating when `more` is false', async () => {
    const provider = makeProvider();
    const get = stubHttp(
      provider,
      jest.fn(async () => ({ jobs: [sampleJob], more: false })),
    );
    const jobs = await provider.fetchJobs(query(JobCategory.SALES));
    expect(get).toHaveBeenCalledTimes(1);
    expect(jobs).toHaveLength(1);
  });
});

describe('normalizeGulfJobSitesJob', () => {
  it('normalizes fields, preserves the url, and never stores the summary', () => {
    const job = normalizeGulfJobSitesJob(sampleJob, JobCategory.SALES);
    expect(job).toMatchObject({
      title: 'Sales Executive',
      company: 'Acme Trading LLC',
      category: JobCategory.SALES,
      city: 'Dubai',
      isRemote: false,
      employmentType: EmploymentType.FULL_TIME,
      salaryMin: null,
      salaryMax: null,
      salaryText: null,
      experienceLevel: null,
      description: null, // terms: search, don't copy
      applyUrl: sampleJob.url, // verbatim, utm attribution intact
      source: JobSourceName.GULFJOBSITES,
      sourceJobId: '12345',
      expiresAt: null,
    });
    expect(job?.postedAt.toISOString()).toBe('2026-12-11T00:00:00.000Z');
  });

  it('rejects entries missing title, employer, or url', () => {
    expect(
      normalizeGulfJobSitesJob({ ...sampleJob, title: '' }, JobCategory.SALES),
    ).toBeNull();
    expect(
      normalizeGulfJobSitesJob(
        { ...sampleJob, employer: undefined },
        JobCategory.SALES,
      ),
    ).toBeNull();
    expect(
      normalizeGulfJobSitesJob({ ...sampleJob, url: ' ' }, JobCategory.SALES),
    ).toBeNull();
  });

  it('uses "UAE" when the emirate is unknown instead of guessing a city', () => {
    const job = normalizeGulfJobSitesJob(
      { ...sampleJob, emirate: '', location: 'United Arab Emirates' },
      JobCategory.SALES,
    );
    expect(job?.city).toBe('UAE');
    expect(job?.isRemote).toBe(false);
  });

  it('derives the city from a compound location and handles empty work_type', () => {
    const job = normalizeGulfJobSitesJob(
      {
        ...sampleJob,
        emirate: '',
        location: 'Al Ain, Abu Dhabi',
        work_type: '',
      },
      JobCategory.SALES,
    );
    expect(job?.city).toBe('Abu Dhabi');
    expect(job?.employmentType).toBeNull();
  });

  it('treats "On-site" work_type as no employment type, not remote', () => {
    const job = normalizeGulfJobSitesJob(
      { ...sampleJob, work_type: 'On-site' },
      JobCategory.CUSTOMER_SERVICE,
    );
    expect(job?.employmentType).toBeNull();
    expect(job?.isRemote).toBe(false);
  });

  it('flags remote only when location or work_type says so', () => {
    const byLocation = normalizeGulfJobSitesJob(
      { ...sampleJob, emirate: '', location: 'Remote' },
      JobCategory.TECH,
    );
    expect(byLocation?.city).toBe('Remote');
    expect(byLocation?.isRemote).toBe(true);

    const byWorkType = normalizeGulfJobSitesJob(
      { ...sampleJob, work_type: 'Remote' },
      JobCategory.TECH,
    );
    expect(byWorkType?.city).toBe('Dubai');
    expect(byWorkType?.isRemote).toBe(true);
    expect(byWorkType?.employmentType).toBe(EmploymentType.REMOTE);
  });

  it('lets the title decide between customer service and call center', () => {
    const agent = normalizeGulfJobSitesJob(
      { ...sampleJob, title: 'Call Center Agent' },
      JobCategory.CUSTOMER_SERVICE,
    );
    expect(agent?.category).toBe(JobCategory.CALL_CENTER);
    expect(agent?.roleKeyword).toBe('Call Center Agent');

    const rep = normalizeGulfJobSitesJob(
      { ...sampleJob, title: 'Customer Service Representative' },
      JobCategory.CALL_CENTER,
    );
    expect(rep?.category).toBe(JobCategory.CUSTOMER_SERVICE);
  });

  it('keeps the function category for TECH even if the title matches elsewhere', () => {
    const job = normalizeGulfJobSitesJob(
      { ...sampleJob, title: 'IT Account Manager' },
      JobCategory.TECH,
    );
    expect(job?.category).toBe(JobCategory.TECH);
    expect(job?.roleKeyword).toBeNull();
  });
});

describe('gulfjobsites configuration', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('is enabled by default with the public API base URL, no key needed', () => {
    delete process.env.GULFJOBSITES_ENABLED;
    delete process.env.GULFJOBSITES_API_BASE_URL;
    const cfg = configuration().providers.gulfjobsites;
    expect(cfg.enabled).toBe(true);
    expect(cfg.configured).toBe(true);
    expect(cfg.baseUrl).toBe('https://gulfjobsites.com/uae/api');
    expect(cfg.apiKey).toBe('');
  });

  it('can be disabled and have its base URL overridden via env', () => {
    process.env.GULFJOBSITES_ENABLED = 'false';
    process.env.GULFJOBSITES_API_BASE_URL = 'https://example.test/api';
    const cfg = configuration().providers.gulfjobsites;
    expect(cfg.enabled).toBe(false);
    expect(cfg.configured).toBe(false);
    expect(cfg.baseUrl).toBe('https://example.test/api');
  });
});
