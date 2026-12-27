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

/** One key, or several separated by commas while a rotation completes; each at least `min` long. */
const ring = (min: number) =>
  z
    .string()
    .transform((value) => value.split(',').map((k) => k.trim()))
    .refine((keys) => keys.length > 0 && keys.every((k) => k.length >= min), {
      message: `each key must be at least ${min} characters`,
    });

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

const EnvSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    MARKET_DEFAULT: z.enum(['IN', 'AE']).default('IN'),
    DATABASE_URL: url(['postgres', 'postgresql']),
    DATABASE_URL_TEST: url(['postgres', 'postgresql']).optional(),
    REDIS_URL: url(['redis', 'rediss']),
    /** Redis key prefix for BullMQ, so several API instances can share one Redis without sharing queues. */
    QUEUE_PREFIX: z
      .string()
      .regex(/^[a-z0-9_-]{1,40}$/)
      .default('bull'),
    OPENSEARCH_URL: url(['http', 'https']).default('http://localhost:9200'),
    /** Index names start with this, so several environments can share one cluster. */
    OPENSEARCH_INDEX_PREFIX: z
      .string()
      .regex(/^[a-z][a-z0-9_]{0,30}$/)
      .default('kapda'),
    CORS_ORIGINS: csv('http://localhost:3000,http://localhost:3100'),
    // Observability (T6.6a): both optional; nothing is sent anywhere until they are set.
    SENTRY_DSN: url(['https', 'http']).optional(),
    OTEL_EXPORTER_OTLP_ENDPOINT: url(['https', 'http']).optional(),
    // Catalogue sync (T6.4): the India stack is the `source`, the UAE stack the `target`.
    CATALOGUE_SYNC_ROLE: z.enum(['off', 'source', 'target']).default('off'),
    CATALOGUE_SYNC_SECRET: z.string().min(32).optional(),
    CATALOGUE_SYNC_TARGET_URL: url(['http', 'https']).optional(),
    CATALOGUE_SYNC_MEDIA_ORIGIN: url(['http', 'https']).optional(),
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
    /** Behind CloudFront/ALB set to the number of trusted proxy hops; 0 ignores X-Forwarded-For. */
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    /** Server secret mixed into the OTP hash. */
    OTP_SECRET: z.string().min(16),
    /**
     * Signs access tokens (HS256). Rotated every 90 days: set `new,old` for a day, then `new`
     * (docs/08). The same shape applies to the refresh and TOTP keys below.
     */
    JWT_SECRET: ring(32),
    /** Keys the hash of stored refresh tokens, so a database copy alone cannot be replayed. */
    JWT_REFRESH_SECRET: ring(32),
    /** Encrypts staff TOTP secrets at rest (AES-256-GCM). */
    TOTP_SECRET_KEY: ring(32),
    /** Abuse limits per minute (docs/07 7.4): orders per shopper, search requests per client address. */
    RATE_LIMIT_CHECKOUT_PER_MINUTE: z.coerce.number().int().min(1).default(10),
    RATE_LIMIT_SEARCH_PER_MINUTE: z.coerce.number().int().min(1).default(120),
    /** Where this API is reachable by clients; used in local media URLs. */
    PUBLIC_API_URL: url(['http', 'https']).default('http://localhost:4000'),
    /** local keeps media in a folder served by the API; s3 uses S3 and CloudFront (required in production). */
    MEDIA_STORAGE: z.enum(['local', 's3']).default('local'),
    MEDIA_LOCAL_DIR: z.string().min(1).default('.media'),
    S3_BUCKET_MEDIA: z.string().min(1).optional(),
    S3_BUCKET_PRIVATE: z.string().min(1).optional(),
    CDN_URL: url(['https', 'http']).optional(),
    AWS_REGION: z.string().min(1).default('ap-south-1'),
    OTP_REQUESTS_PER_HOUR: z.coerce.number().int().min(1).default(5),
    /** fake records messages (tests, local dev); live uses MSG91 for IN and the UAE gateway for AE. */
    SMS_MODE: z.enum(['fake', 'live']).default('fake'),
    MSG91_AUTH_KEY: z.string().min(1).optional(),
    MSG91_TEMPLATE_ID: z.string().min(1).optional(),
    MSG91_SENDER_ID: z.string().min(1).optional(),
    UAE_SMS_URL: url(['https']).optional(),
    UAE_SMS_API_KEY: z.string().min(1).optional(),
    UAE_SMS_SENDER_ID: z.string().min(1).optional(),
    /** Order updates (ORD-3). fake records; live uses MSG91 WhatsApp for IN and a UAE gateway for AE. */
    WHATSAPP_MODE: z.enum(['fake', 'live']).default('fake'),
    MSG91_WHATSAPP_NUMBER: z
      .string()
      .regex(/^[0-9]{8,15}$/)
      .optional(),
    MSG91_WHATSAPP_TEMPLATE: z.string().min(1).optional(),
    UAE_WHATSAPP_URL: url(['https']).optional(),
    UAE_WHATSAPP_API_KEY: z.string().min(1).optional(),
    /** Transactional email through a JSON API in the market's region. */
    EMAIL_MODE: z.enum(['fake', 'live']).default('fake'),
    EMAIL_API_URL: url(['https']).optional(),
    EMAIL_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM: z.string().min(3).optional(),
    /** Low-stock and out-of-stock alerts (STK-10) go here; unset keeps them in the console only. */
    STOCK_ALERT_EMAIL: z.string().email().optional(),
    /** `off` records pushes as skipped until the Expo adapter lands (T7.6). */
    PUSH_MODE: z.enum(['fake', 'off']).default('fake'),
    /** Public web origin for links in messages, e.g. https://kapda.in */
    WEB_URL: url(['http', 'https']).default('http://localhost:3000'),
    /** Staff console origin, sent in staff invites, e.g. https://admin.kapda.in */
    ADMIN_URL: url(['http', 'https']).default('http://localhost:3100'),
    /** fake answers serviceability from a rule (tests, local dev); live uses Shiprocket for IN and the UAE courier for AE. */
    COURIER_MODE: z.enum(['fake', 'live']).default('fake'),
    SHIPROCKET_EMAIL: z.string().min(1).optional(),
    SHIPROCKET_PASSWORD: z.string().min(1).optional(),
    SHIPROCKET_PICKUP_POSTCODE: z
      .string()
      .regex(/^[1-9][0-9]{5}$/)
      .optional(),
    SHIPROCKET_PICKUP_LOCATION: z.string().min(1).default('Primary'),
    SHIPROCKET_WEBHOOK_TOKEN: z.string().min(1).optional(),
    UAE_COURIER_URL: url(['https']).optional(),
    UAE_COURIER_API_KEY: z.string().min(1).optional(),
    UAE_COURIER_WEBHOOK_SECRET: z.string().min(1).optional(),
    /** fake never calls a gateway (tests, local dev); live uses Razorpay for IN and the UAE gateway for AE. */
    PAYMENT_MODE: z.enum(['fake', 'live']).default('fake'),
    RAZORPAY_KEY_ID: z.string().min(1).optional(),
    RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().min(1).optional(),
    UAE_GATEWAY_URL: url(['https']).optional(),
    UAE_GATEWAY_API_KEY: z.string().min(1).optional(),
    UAE_GATEWAY_WEBHOOK_SECRET: z.string().min(1).optional(),
  })
  .superRefine((e, ctx) => {
    if (e.NODE_ENV === 'production' && e.MEDIA_STORAGE !== 's3') {
      ctx.addIssue({
        code: 'custom',
        path: ['MEDIA_STORAGE'],
        message: 'must be s3 in production',
      });
    }
    if (e.MEDIA_STORAGE === 's3') {
      if (!e.S3_BUCKET_MEDIA)
        ctx.addIssue({
          code: 'custom',
          path: ['S3_BUCKET_MEDIA'],
          message: 'is required when MEDIA_STORAGE=s3',
        });
      if (!e.S3_BUCKET_PRIVATE)
        ctx.addIssue({
          code: 'custom',
          path: ['S3_BUCKET_PRIVATE'],
          message: 'is required when MEDIA_STORAGE=s3',
        });
      if (!e.CDN_URL)
        ctx.addIssue({
          code: 'custom',
          path: ['CDN_URL'],
          message: 'is required when MEDIA_STORAGE=s3',
        });
    }
    if (e.NODE_ENV === 'production' && e.SMS_MODE !== 'live') {
      ctx.addIssue({ code: 'custom', path: ['SMS_MODE'], message: 'must be live in production' });
    }
    if (e.SMS_MODE === 'live') {
      for (const key of [
        'MSG91_AUTH_KEY',
        'MSG91_TEMPLATE_ID',
        'MSG91_SENDER_ID',
        'UAE_SMS_URL',
        'UAE_SMS_API_KEY',
        'UAE_SMS_SENDER_ID',
      ] as const) {
        if (!e[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'is required when SMS_MODE=live' });
      }
    }
    if (e.NODE_ENV === 'production' && e.WHATSAPP_MODE !== 'live') {
      ctx.addIssue({
        code: 'custom',
        path: ['WHATSAPP_MODE'],
        message: 'must be live in production',
      });
    }
    if (e.WHATSAPP_MODE === 'live') {
      for (const key of [
        'MSG91_AUTH_KEY',
        'MSG91_WHATSAPP_NUMBER',
        'MSG91_WHATSAPP_TEMPLATE',
        'UAE_WHATSAPP_URL',
        'UAE_WHATSAPP_API_KEY',
      ] as const) {
        if (!e[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when WHATSAPP_MODE=live',
          });
      }
    }
    if (e.NODE_ENV === 'production' && e.EMAIL_MODE !== 'live') {
      ctx.addIssue({ code: 'custom', path: ['EMAIL_MODE'], message: 'must be live in production' });
    }
    if (e.EMAIL_MODE === 'live') {
      for (const key of ['EMAIL_API_URL', 'EMAIL_API_KEY', 'EMAIL_FROM'] as const) {
        if (!e[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when EMAIL_MODE=live',
          });
      }
    }
    if (e.NODE_ENV === 'production' && e.PUSH_MODE === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['PUSH_MODE'],
        message: 'must not be fake in production',
      });
    }
    if (e.NODE_ENV === 'production' && e.COURIER_MODE !== 'live') {
      ctx.addIssue({
        code: 'custom',
        path: ['COURIER_MODE'],
        message: 'must be live in production',
      });
    }
    if (e.COURIER_MODE === 'live') {
      for (const key of [
        'SHIPROCKET_EMAIL',
        'SHIPROCKET_PASSWORD',
        'SHIPROCKET_PICKUP_POSTCODE',
        'SHIPROCKET_WEBHOOK_TOKEN',
        'UAE_COURIER_URL',
        'UAE_COURIER_API_KEY',
        'UAE_COURIER_WEBHOOK_SECRET',
      ] as const) {
        if (!e[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when COURIER_MODE=live',
          });
      }
    }
    if (e.CATALOGUE_SYNC_ROLE !== 'off' && !e.CATALOGUE_SYNC_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['CATALOGUE_SYNC_SECRET'],
        message: 'is required when CATALOGUE_SYNC_ROLE is source or target',
      });
    }
    if (e.CATALOGUE_SYNC_ROLE === 'target' && !e.CATALOGUE_SYNC_MEDIA_ORIGIN) {
      ctx.addIssue({
        code: 'custom',
        path: ['CATALOGUE_SYNC_MEDIA_ORIGIN'],
        message: 'is required when CATALOGUE_SYNC_ROLE=target',
      });
    }
    if (e.CATALOGUE_SYNC_ROLE === 'source' && !e.CATALOGUE_SYNC_TARGET_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['CATALOGUE_SYNC_TARGET_URL'],
        message: 'is required when CATALOGUE_SYNC_ROLE=source',
      });
    }
    if (e.NODE_ENV === 'production' && e.PAYMENT_MODE !== 'live') {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_MODE'],
        message: 'must be live in production',
      });
    }
    if (e.PAYMENT_MODE === 'live') {
      for (const key of [
        'RAZORPAY_KEY_ID',
        'RAZORPAY_KEY_SECRET',
        'RAZORPAY_WEBHOOK_SECRET',
        'UAE_GATEWAY_URL',
        'UAE_GATEWAY_API_KEY',
        'UAE_GATEWAY_WEBHOOK_SECRET',
      ] as const) {
        if (!e[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when PAYMENT_MODE=live',
          });
      }
    }
  });

export interface AppConfig {
  port: number;
  nodeEnv: 'development' | 'test' | 'production';
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';
  marketDefault: 'IN' | 'AE';
  databaseUrl: string;
  databaseUrlTest: string | null;
  redisUrl: string;
  queuePrefix: string;
  opensearchUrl: string;
  search: { indexPrefix: string };
  corsOrigins: string[];
  marketHosts: Record<string, 'IN' | 'AE'>;
  telemetry: { sentryDsn: string | null; otlpEndpoint: string | null };
  /** Catalogue sync between the stacks (T6.4). `off` on a single-market deployment and in tests. */
  catalogueSync: {
    role: 'off' | 'source' | 'target';
    secret: string | null;
    targetUrl: string | null;
    /** The only origin a target copies media objects from (the source market's CDN). */
    mediaOrigin: string | null;
  };
  trustProxy: number;
  otp: { secret: string; requestsPerHour: number };
  /** Current key first, then previous keys still accepted (see JWT_SECRET). */
  jwt: { secret: string[]; refreshSecret: string[] };
  totpSecretKey: string[];
  rateLimits: { checkoutPerMinute: number; searchPerMinute: number };
  publicApiUrl: string;
  media: {
    storage: 'local' | 's3';
    localDir: string;
    s3Bucket: string | null;
    /** Invoices, credit notes and labels; never served through the CDN. */
    s3PrivateBucket: string | null;
    cdnUrl: string | null;
    awsRegion: string;
  };
  sms: {
    mode: 'fake' | 'live';
    msg91: { authKey: string; templateId: string; senderId: string } | null;
    uae: { url: string; apiKey: string; senderId: string } | null;
  };
  notifications: {
    whatsapp: {
      mode: 'fake' | 'live';
      msg91: { authKey: string; number: string; template: string } | null;
      uae: { url: string; apiKey: string } | null;
    };
    email: { mode: 'fake' | 'live'; http: { url: string; apiKey: string; from: string } | null };
    push: { mode: 'fake' | 'off' };
    webUrl: string;
    adminUrl: string;
    /** Inbox for stock alerts, or null for console-only alerts. */
    stockAlertEmail: string | null;
  };
  courier: {
    mode: 'fake' | 'live';
    shiprocket: {
      email: string;
      password: string;
      pickupPostcode: string;
      pickupLocation: string;
      webhookToken: string;
    } | null;
    uae: { url: string; apiKey: string; webhookSecret: string } | null;
  };
  payments: {
    mode: 'fake' | 'live';
    razorpay: { keyId: string; keySecret: string; webhookSecret: string } | null;
    uae: { url: string; apiKey: string; webhookSecret: string } | null;
  };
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
    queuePrefix: e.QUEUE_PREFIX,
    opensearchUrl: e.OPENSEARCH_URL,
    search: { indexPrefix: e.OPENSEARCH_INDEX_PREFIX },
    corsOrigins: e.CORS_ORIGINS,
    marketHosts: e.MARKET_HOSTS,
    telemetry: {
      sentryDsn: e.SENTRY_DSN ?? null,
      otlpEndpoint: e.OTEL_EXPORTER_OTLP_ENDPOINT?.replace(/\/$/, '') ?? null,
    },
    catalogueSync: {
      role: e.CATALOGUE_SYNC_ROLE,
      secret: e.CATALOGUE_SYNC_SECRET ?? null,
      targetUrl: e.CATALOGUE_SYNC_TARGET_URL?.replace(/\/$/, '') ?? null,
      mediaOrigin: e.CATALOGUE_SYNC_MEDIA_ORIGIN
        ? new URL(e.CATALOGUE_SYNC_MEDIA_ORIGIN).origin
        : null,
    },
    trustProxy: e.TRUST_PROXY,
    otp: { secret: e.OTP_SECRET, requestsPerHour: e.OTP_REQUESTS_PER_HOUR },
    jwt: { secret: e.JWT_SECRET, refreshSecret: e.JWT_REFRESH_SECRET },
    totpSecretKey: e.TOTP_SECRET_KEY,
    rateLimits: {
      checkoutPerMinute: e.RATE_LIMIT_CHECKOUT_PER_MINUTE,
      searchPerMinute: e.RATE_LIMIT_SEARCH_PER_MINUTE,
    },
    publicApiUrl: e.PUBLIC_API_URL.replace(/\/$/, ''),
    media: {
      storage: e.MEDIA_STORAGE,
      localDir: e.MEDIA_LOCAL_DIR,
      s3Bucket: e.S3_BUCKET_MEDIA ?? null,
      s3PrivateBucket: e.S3_BUCKET_PRIVATE ?? null,
      cdnUrl: e.CDN_URL ?? null,
      awsRegion: e.AWS_REGION,
    },
    sms: {
      mode: e.SMS_MODE,
      msg91:
        e.MSG91_AUTH_KEY && e.MSG91_TEMPLATE_ID && e.MSG91_SENDER_ID
          ? {
              authKey: e.MSG91_AUTH_KEY,
              templateId: e.MSG91_TEMPLATE_ID,
              senderId: e.MSG91_SENDER_ID,
            }
          : null,
      uae:
        e.UAE_SMS_URL && e.UAE_SMS_API_KEY && e.UAE_SMS_SENDER_ID
          ? { url: e.UAE_SMS_URL, apiKey: e.UAE_SMS_API_KEY, senderId: e.UAE_SMS_SENDER_ID }
          : null,
    },
    notifications: {
      whatsapp: {
        mode: e.WHATSAPP_MODE,
        msg91:
          e.MSG91_AUTH_KEY && e.MSG91_WHATSAPP_NUMBER && e.MSG91_WHATSAPP_TEMPLATE
            ? {
                authKey: e.MSG91_AUTH_KEY,
                number: e.MSG91_WHATSAPP_NUMBER,
                template: e.MSG91_WHATSAPP_TEMPLATE,
              }
            : null,
        uae:
          e.UAE_WHATSAPP_URL && e.UAE_WHATSAPP_API_KEY
            ? { url: e.UAE_WHATSAPP_URL, apiKey: e.UAE_WHATSAPP_API_KEY }
            : null,
      },
      email: {
        mode: e.EMAIL_MODE,
        http:
          e.EMAIL_API_URL && e.EMAIL_API_KEY && e.EMAIL_FROM
            ? { url: e.EMAIL_API_URL, apiKey: e.EMAIL_API_KEY, from: e.EMAIL_FROM }
            : null,
      },
      push: { mode: e.PUSH_MODE },
      webUrl: e.WEB_URL.replace(/\/$/, ''),
      adminUrl: e.ADMIN_URL.replace(/\/$/, ''),
      stockAlertEmail: e.STOCK_ALERT_EMAIL ?? null,
    },
    courier: {
      mode: e.COURIER_MODE,
      shiprocket:
        e.SHIPROCKET_EMAIL &&
        e.SHIPROCKET_PASSWORD &&
        e.SHIPROCKET_PICKUP_POSTCODE &&
        e.SHIPROCKET_WEBHOOK_TOKEN
          ? {
              email: e.SHIPROCKET_EMAIL,
              password: e.SHIPROCKET_PASSWORD,
              pickupPostcode: e.SHIPROCKET_PICKUP_POSTCODE,
              pickupLocation: e.SHIPROCKET_PICKUP_LOCATION,
              webhookToken: e.SHIPROCKET_WEBHOOK_TOKEN,
            }
          : null,
      uae:
        e.UAE_COURIER_URL && e.UAE_COURIER_API_KEY && e.UAE_COURIER_WEBHOOK_SECRET
          ? {
              url: e.UAE_COURIER_URL,
              apiKey: e.UAE_COURIER_API_KEY,
              webhookSecret: e.UAE_COURIER_WEBHOOK_SECRET,
            }
          : null,
    },
    payments: {
      mode: e.PAYMENT_MODE,
      razorpay:
        e.PAYMENT_MODE === 'live'
          ? {
              keyId: e.RAZORPAY_KEY_ID!,
              keySecret: e.RAZORPAY_KEY_SECRET!,
              webhookSecret: e.RAZORPAY_WEBHOOK_SECRET!,
            }
          : null,
      uae:
        e.PAYMENT_MODE === 'live'
          ? {
              url: e.UAE_GATEWAY_URL!,
              apiKey: e.UAE_GATEWAY_API_KEY!,
              webhookSecret: e.UAE_GATEWAY_WEBHOOK_SECRET!,
            }
          : null,
    },
  };
}
