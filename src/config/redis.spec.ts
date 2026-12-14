import { buildRedisConnectionOptions, parseRedisUrl } from './redis';
import type { AppConfig } from './configuration';

describe('parseRedisUrl', () => {
  it('parses an Upstash-style rediss:// URL with TLS', () => {
    const options = parseRedisUrl(
      'rediss://default:s3cret@eu1-example-12345.upstash.io:6379',
    );
    expect(options).toEqual({
      host: 'eu1-example-12345.upstash.io',
      port: 6379,
      db: 0,
      username: 'default',
      password: 's3cret',
      tls: {},
    });
  });

  it('parses a plain redis:// URL without TLS and with a db index', () => {
    const options = parseRedisUrl('redis://:pass@localhost:6380/2');
    expect(options.host).toBe('localhost');
    expect(options.port).toBe(6380);
    expect(options.password).toBe('pass');
    expect(options.db).toBe(2);
    expect(options.tls).toBeUndefined();
    expect(options.username).toBeUndefined();
  });

  it('URL-decodes credentials', () => {
    const options = parseRedisUrl('rediss://default:p%40ss%3Aword@host:6379');
    expect(options.password).toBe('p@ss:word');
  });

  it('defaults the port to 6379 when omitted', () => {
    expect(parseRedisUrl('redis://localhost').port).toBe(6379);
  });

  it('rejects unsupported schemes', () => {
    expect(() => parseRedisUrl('https://example.com')).toThrow(
      /Unsupported REDIS_URL scheme/,
    );
  });
});

describe('buildRedisConnectionOptions', () => {
  const fallback: AppConfig['redis'] = {
    url: '',
    host: 'redis',
    port: 6379,
    password: undefined,
    db: 0,
  };

  it('falls back to host/port when REDIS_URL is empty', () => {
    const options = buildRedisConnectionOptions(fallback);
    expect(options.host).toBe('redis');
    expect(options.port).toBe(6379);
    expect(options.tls).toBeUndefined();
    // Required by BullMQ blocking commands.
    expect(options.maxRetriesPerRequest).toBeNull();
  });

  it('REDIS_URL takes precedence over host/port', () => {
    const options = buildRedisConnectionOptions({
      ...fallback,
      url: 'rediss://default:pw@upstash.example.io:6379',
    });
    expect(options.host).toBe('upstash.example.io');
    expect(options.password).toBe('pw');
    expect(options.tls).toEqual({});
    expect(options.maxRetriesPerRequest).toBeNull();
  });
});
