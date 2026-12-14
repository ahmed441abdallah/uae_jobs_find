/**
 * Typed configuration loaded from environment variables.
 * Secrets are only ever read from the environment — never hard-coded.
 */
export interface ProviderConfig {
  baseUrl: string;
  apiKey: string;
  /** True only when both base URL and API key are present. */
  configured: boolean;
}

/**
 * GulfJobSites needs no API key (free read-only JSON API), so unlike the
 * partner providers it is configured out of the box: `configured` is true
 * unless explicitly disabled with GULFJOBSITES_ENABLED=false.
 */
export interface GulfJobSitesConfig extends ProviderConfig {
  enabled: boolean;
}

export const GULFJOBSITES_DEFAULT_BASE_URL =
  'https://gulfjobsites.com/uae/api';

export interface AppConfig {
  nodeEnv: string;
  port: number;
  telegram: {
    botToken: string;
    mode: 'polling' | 'webhook';
    webhookDomain: string;
    webhookPath: string;
    webhookSecret: string;
  };
  databaseUrl: string;
  redis: {
    /**
     * Full connection URL (e.g. rediss://default:password@host:6379 from
     * Upstash). When set it takes precedence over host/port/password/db.
     */
    url: string;
    host: string;
    port: number;
    password: string | undefined;
    db: number;
  };
  /**
   * When true (default), the HTTP app process also runs the BullMQ
   * processor + scheduler, so a single process does everything
   * (required on single-service free tiers such as Render). Set to
   * false only for an API-only process next to a separate worker.
   */
  runWorkerInProcess: boolean;
  adminApiKey: string;
  providers: {
    linkedin: ProviderConfig;
    indeed: ProviderConfig;
    naukrigulf: ProviderConfig;
    gulfjobsites: GulfJobSitesConfig;
  };
  providerHttp: {
    timeoutMs: number;
    maxRetries: number;
    minIntervalMs: number;
  };
  fetchOnStartup: boolean;
  jobsPageSize: number;
}

function provider(baseUrl: string | undefined, apiKey: string | undefined): ProviderConfig {
  const url = (baseUrl ?? '').trim();
  const key = (apiKey ?? '').trim();
  return { baseUrl: url, apiKey: key, configured: url.length > 0 && key.length > 0 };
}

function gulfJobSites(): GulfJobSitesConfig {
  const enabled =
    process.env.GULFJOBSITES_ENABLED !== 'false' &&
    process.env.GULFJOBSITES_ENABLED !== '0';
  const baseUrl =
    (process.env.GULFJOBSITES_API_BASE_URL ?? '').trim() ||
    GULFJOBSITES_DEFAULT_BASE_URL;
  return { baseUrl, apiKey: '', enabled, configured: enabled };
}

export default (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
    mode: process.env.TELEGRAM_MODE === 'webhook' ? 'webhook' : 'polling',
    webhookDomain: process.env.TELEGRAM_WEBHOOK_DOMAIN ?? '',
    webhookPath: process.env.TELEGRAM_WEBHOOK_PATH ?? '/telegram/webhook',
    webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET ?? '',
  },
  databaseUrl: process.env.DATABASE_URL ?? '',
  redis: {
    url: (process.env.REDIS_URL ?? '').trim(),
    host: process.env.REDIS_HOST ?? 'localhost',
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB ?? '0', 10),
  },
  runWorkerInProcess: process.env.RUN_WORKER_IN_PROCESS !== 'false',
  adminApiKey: process.env.ADMIN_API_KEY ?? '',
  providers: {
    linkedin: provider(process.env.LINKEDIN_API_BASE_URL, process.env.LINKEDIN_API_KEY),
    indeed: provider(process.env.INDEED_API_BASE_URL, process.env.INDEED_API_KEY),
    naukrigulf: provider(
      process.env.NAUKRIGULF_API_BASE_URL,
      process.env.NAUKRIGULF_API_KEY,
    ),
    gulfjobsites: gulfJobSites(),
  },
  providerHttp: {
    timeoutMs: parseInt(process.env.PROVIDER_TIMEOUT_MS ?? '15000', 10),
    maxRetries: parseInt(process.env.PROVIDER_MAX_RETRIES ?? '3', 10),
    minIntervalMs: parseInt(process.env.PROVIDER_MIN_INTERVAL_MS ?? '1000', 10),
  },
  fetchOnStartup: (process.env.FETCH_ON_STARTUP ?? 'true') === 'true',
  jobsPageSize: parseInt(process.env.JOBS_PAGE_SIZE ?? '5', 10),
});

/**
 * Fail fast on missing critical configuration. Provider credentials are
 * deliberately NOT required: an unconfigured provider is a supported
 * runtime state (source marked temporarily unavailable).
 */
export function validateConfig(config: Record<string, unknown>): Record<string, unknown> {
  const missing: string[] = [];
  if (!process.env.TELEGRAM_BOT_TOKEN) missing.push('TELEGRAM_BOT_TOKEN');
  if (!process.env.DATABASE_URL) missing.push('DATABASE_URL');
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        'Copy .env.example to .env and fill them in.',
    );
  }
  if (
    process.env.TELEGRAM_MODE === 'webhook' &&
    !process.env.TELEGRAM_WEBHOOK_DOMAIN
  ) {
    throw new Error('TELEGRAM_WEBHOOK_DOMAIN is required when TELEGRAM_MODE=webhook');
  }
  return config;
}
