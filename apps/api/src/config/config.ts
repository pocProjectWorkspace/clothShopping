import { z } from 'zod';

/** Thrown at start-up when the environment is missing or invalid. Never includes values. */
export class ConfigError extends Error {
  constructor(public readonly issues: { key: string; message: string }[]) {
    super(
      `Invalid configuration. Fix these environment variables and restart:\n` +
        issues.map((i) => `  - ${i.key}: ${i.message}`).join('\n'),
    );
    this.name = 'ConfigError';
  }
}

const url = (protocols: string[]) =>
  z
    .string()
    .url()
    .refine((value) => protocols.some((p) => value.startsWith(`${p}://`)), {
      message: `must start with ${protocols.map((p) => `${p}://`).join(' or ')}`,
    });

/** Comma-separated list. The default sits before the transform so it is split too. */
const csv = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((s) =>
      s
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    );

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  MARKET_DEFAULT: z.enum(['IN', 'AE']).default('IN'),
  DATABASE_URL: url(['postgres', 'postgresql']),
  DATABASE_URL_TEST: url(['postgres', 'postgresql']).optional(),
  REDIS_URL: url(['redis', 'rediss']),
  OPENSEARCH_URL: url(['http', 'https']).optional(),
  CORS_ORIGINS: csv('http://localhost:3000'),
  /** host=MARKET pairs. A request from a listed host (or its subdomains) is pinned to that market. */
  MARKET_HOSTS: csv('kapda.in=IN,kapda.ae=AE').transform((pairs, ctx) => {
    const hosts: Record<string, 'IN' | 'AE'> = {};
    for (const pair of pairs) {
      const [host, code] = pair.split('=').map((v) => v.trim());
      if (!host || (code !== 'IN' && code !== 'AE')) {
        ctx.addIssue({ code: 'custom', message: `expected host=IN or host=AE, got "${pair}"` });
        continue;
      }
      hosts[host.toLowerCase()] = code;
    }
    return hosts;
  }),
});

export interface AppConfig {
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';
  marketDefault: 'IN' | 'AE';
  databaseUrl: string;
  databaseUrlTest: string | null;
  redisUrl: string;
  opensearchUrl: string | null;
  corsOrigins: string[];
  marketHosts: Record<string, 'IN' | 'AE'>;
}

export const APP_CONFIG = Symbol('AppConfig');

/** Parses the environment once. Throws ConfigError listing every problem. */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      key: String(issue.path[0] ?? '(root)'),
      message:
        issue.code === 'invalid_type' && issue.message.includes('undefined')
          ? 'is required'
          : issue.message,
    }));
    throw new ConfigError(issues);
  }
  const e = result.data;
  return {
    port: e.PORT,
    nodeEnv: e.NODE_ENV,
    logLevel: e.LOG_LEVEL,
    marketDefault: e.MARKET_DEFAULT,
    databaseUrl: e.DATABASE_URL,
    databaseUrlTest: e.DATABASE_URL_TEST ?? null,
    redisUrl: e.REDIS_URL,
    opensearchUrl: e.OPENSEARCH_URL ?? null,
    corsOrigins: e.CORS_ORIGINS,
    marketHosts: e.MARKET_HOSTS,
  };
}
