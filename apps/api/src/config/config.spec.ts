import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from './config';

const valid = {
  DATABASE_URL: 'postgres://kapda:kapda@localhost:5432/kapda',
  REDIS_URL: 'redis://localhost:6379',
};

describe('loadConfig', () => {
  it('fails to start with a clear message when DATABASE_URL is missing', () => {
    expect(() => loadConfig({ REDIS_URL: valid.REDIS_URL })).toThrow(ConfigError);
    expect(() => loadConfig({ REDIS_URL: valid.REDIS_URL })).toThrow(/DATABASE_URL/);
  });

  it('lists every problem, not just the first', () => {
    try {
      loadConfig({ PORT: 'abc' });
      throw new Error('should have thrown');
    } catch (err) {
      const message = (err as Error).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).toContain('REDIS_URL');
      expect(message).toContain('PORT');
    }
  });

  it('applies defaults for optional values', () => {
    const config = loadConfig(valid);
    expect(config).toMatchObject({
      port: 4000,
      nodeEnv: 'development',
      logLevel: 'info',
      marketDefault: 'IN',
      databaseUrl: valid.DATABASE_URL,
      redisUrl: valid.REDIS_URL,
      opensearchUrl: null,
      corsOrigins: ['http://localhost:3000'],
      marketHosts: { 'kapda.in': 'IN', 'kapda.ae': 'AE' },
    });
  });

  it('parses MARKET_HOSTS and rejects a bad pair', () => {
    expect(loadConfig({ ...valid, MARKET_HOSTS: 'Shop.Example.in=IN' }).marketHosts).toEqual({
      'shop.example.in': 'IN',
    });
    expect(() => loadConfig({ ...valid, MARKET_HOSTS: 'kapda.us=US' })).toThrow(/MARKET_HOSTS/);
  });

  it('parses and validates provided values', () => {
    const config = loadConfig({
      ...valid,
      PORT: '4100',
      NODE_ENV: 'production',
      LOG_LEVEL: 'warn',
      MARKET_DEFAULT: 'AE',
      OPENSEARCH_URL: 'http://localhost:9200',
      CORS_ORIGINS: 'https://kapda.ae, https://www.kapda.ae',
    });
    expect(config.port).toBe(4100);
    expect(config.nodeEnv).toBe('production');
    expect(config.logLevel).toBe('warn');
    expect(config.marketDefault).toBe('AE');
    expect(config.opensearchUrl).toBe('http://localhost:9200');
    expect(config.corsOrigins).toEqual(['https://kapda.ae', 'https://www.kapda.ae']);
  });

  it('rejects an unknown market or a malformed URL', () => {
    expect(() => loadConfig({ ...valid, MARKET_DEFAULT: 'US' })).toThrow(/MARKET_DEFAULT/);
    expect(() => loadConfig({ ...valid, DATABASE_URL: 'not-a-url' })).toThrow(/DATABASE_URL/);
  });

  it('never includes secret values in the error message', () => {
    try {
      loadConfig({ DATABASE_URL: 'postgres://user:s3cret@host/db', REDIS_URL: 'nope' });
      throw new Error('should have thrown');
    } catch (err) {
      expect((err as Error).message).not.toContain('s3cret');
    }
  });
});
