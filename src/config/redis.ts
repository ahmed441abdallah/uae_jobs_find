import type { RedisOptions } from 'ioredis';
import type { AppConfig } from './configuration';

/**
 * Build ioredis connection options for BullMQ.
 *
 * Precedence:
 * 1. REDIS_URL (e.g. `rediss://default:password@host.upstash.io:6379`
 *    from Upstash) — parsed into host/port/username/password/db, with
 *    TLS enabled when the scheme is `rediss://`.
 * 2. REDIS_HOST / REDIS_PORT / REDIS_PASSWORD / REDIS_DB (local Docker).
 */
export function buildRedisConnectionOptions(
  redis: AppConfig['redis'],
): RedisOptions {
  // BullMQ blocking commands require maxRetriesPerRequest: null.
  const base: RedisOptions = { maxRetriesPerRequest: null };

  if (redis.url) {
    return { ...base, ...parseRedisUrl(redis.url) };
  }

  return {
    ...base,
    host: redis.host,
    port: redis.port,
    password: redis.password,
    db: redis.db,
  };
}

/**
 * Parse a redis:// or rediss:// URL into ioredis options.
 * Throws on an unsupported scheme so misconfiguration fails fast
 * instead of silently connecting to the wrong place.
 */
export function parseRedisUrl(url: string): RedisOptions {
  const parsed = new URL(url);

  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error(
      `Unsupported REDIS_URL scheme "${parsed.protocol}" — expected redis:// or rediss://`,
    );
  }

  const dbFromPath = parsed.pathname.replace(/^\//, '');
  const db = dbFromPath ? parseInt(dbFromPath, 10) : 0;

  const options: RedisOptions = {
    host: parsed.hostname,
    port: parsed.port ? parseInt(parsed.port, 10) : 6379,
    db: Number.isNaN(db) ? 0 : db,
  };

  if (parsed.username) {
    options.username = decodeURIComponent(parsed.username);
  }
  if (parsed.password) {
    options.password = decodeURIComponent(parsed.password);
  }
  if (parsed.protocol === 'rediss:') {
    // TLS with the server's certificate verified against the system CA
    // bundle (Upstash and other managed Redis providers use public CAs).
    options.tls = {};
  }

  return options;
}
