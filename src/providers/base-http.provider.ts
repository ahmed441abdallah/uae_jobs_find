import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError, AxiosInstance } from 'axios';
import { AppConfig, ProviderConfig } from '../config/configuration';
import { JobProvider, ProviderQuery } from './job-provider.interface';
import { NormalizedJob } from '../common/normalized-job.interface';
import { JobSourceName } from '@prisma/client';

/**
 * Shared HTTP plumbing for provider adapters:
 * - bearer/API-key auth header,
 * - request timeout,
 * - retry with exponential backoff on 429/5xx/network errors,
 * - a minimum interval between requests (provider rate limiting).
 */
export abstract class BaseHttpProvider implements JobProvider {
  abstract readonly name: JobSourceName;
  abstract readonly displayName: string;

  protected readonly logger: Logger;
  protected readonly http: AxiosInstance;
  protected readonly providerConfig: ProviderConfig;
  private readonly maxRetries: number;
  private readonly minIntervalMs: number;
  private lastRequestAt = 0;

  protected constructor(
    configService: ConfigService<AppConfig, true>,
    configKey: 'linkedin' | 'indeed' | 'naukrigulf' | 'gulfjobsites',
    loggerName: string,
  ) {
    this.logger = new Logger(loggerName);
    this.providerConfig = configService.get(`providers.${configKey}`, {
      infer: true,
    }) as ProviderConfig;
    const httpConfig = configService.get('providerHttp', { infer: true });
    this.maxRetries = httpConfig.maxRetries;
    this.minIntervalMs = httpConfig.minIntervalMs;

    this.http = axios.create({
      baseURL: this.providerConfig.baseUrl || undefined,
      timeout: httpConfig.timeoutMs,
      headers: {
        Accept: 'application/json',
        ...(this.providerConfig.apiKey
          ? { Authorization: `Bearer ${this.providerConfig.apiKey}` }
          : {}),
      },
    });
  }

  isConfigured(): boolean {
    return this.providerConfig.configured;
  }

  abstract fetchJobs(query: ProviderQuery): Promise<NormalizedJob[]>;

  /** GET with throttling + retry/backoff. Throws after retries exhaust. */
  protected async getWithRetry<T>(
    path: string,
    params: Record<string, string | number>,
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      await this.throttle();
      try {
        const response = await this.http.get<T>(path, { params });
        return response.data;
      } catch (error) {
        lastError = error;
        if (!this.isRetryable(error) || attempt === this.maxRetries) break;
        const backoffMs = Math.min(1000 * 2 ** attempt, 15000);
        this.logger.warn(
          `${this.displayName} request failed (attempt ${attempt + 1}/${
            this.maxRetries + 1
          }), retrying in ${backoffMs}ms: ${this.errorMessage(error)}`,
        );
        await sleep(backoffMs);
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error(`${this.displayName} request failed`);
  }

  private async throttle(): Promise<void> {
    const now = Date.now();
    const wait = this.lastRequestAt + this.minIntervalMs - now;
    if (wait > 0) await sleep(wait);
    this.lastRequestAt = Date.now();
  }

  private isRetryable(error: unknown): boolean {
    if (axios.isAxiosError(error)) {
      const status = (error as AxiosError).response?.status;
      if (status === undefined) return true; // network/timeout
      return status === 429 || status >= 500;
    }
    return false;
  }

  protected errorMessage(error: unknown): string {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      return status ? `HTTP ${status} ${error.message}` : error.message;
    }
    return error instanceof Error ? error.message : String(error);
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Parse a salary string like "AED 6,000 - 8,000 per month" or "AED 7000"
 * into monthly min/max. Returns nulls when nothing parseable is present.
 */
export function parseSalary(text: string | null | undefined): {
  salaryMin: number | null;
  salaryMax: number | null;
} {
  if (!text) return { salaryMin: null, salaryMax: null };
  const numbers = text
    .replace(/,/g, '')
    .match(/\d+(?:\.\d+)?/g)
    ?.map(Number)
    .filter((n) => n >= 500 && n <= 200000);
  if (!numbers || numbers.length === 0) {
    return { salaryMin: null, salaryMax: null };
  }
  return {
    salaryMin: Math.min(...numbers),
    salaryMax: Math.max(...numbers),
  };
}
