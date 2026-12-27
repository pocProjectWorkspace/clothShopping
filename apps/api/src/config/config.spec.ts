import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from './config';

const valid = {
  DATABASE_URL: 'postgres://kapda:kapda@localhost:5432/kapda',
  REDIS_URL: 'redis://localhost:6379',
  OTP_SECRET: 'a-test-secret-with-16-chars',
  JWT_SECRET: 'j'.repeat(32),
  JWT_REFRESH_SECRET: 'r'.repeat(32),
  TOTP_SECRET_KEY: 't'.repeat(32),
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
      opensearchUrl: 'http://localhost:9200',
      search: { indexPrefix: 'kapda' },
      corsOrigins: ['http://localhost:3000', 'http://localhost:3100'],
      marketHosts: { 'kapda.in': 'IN', 'kapda.ae': 'AE' },
    });
  });

  it('needs a shared secret for catalogue sync, and a target URL on the source', () => {
    expect(loadConfig(valid).catalogueSync).toEqual({
      role: 'off',
      secret: null,
      targetUrl: null,
      mediaOrigin: null,
    });
    expect(() => loadConfig({ ...valid, CATALOGUE_SYNC_ROLE: 'target' })).toThrow(
      /CATALOGUE_SYNC_SECRET/,
    );
    expect(() =>
      loadConfig({
        ...valid,
        CATALOGUE_SYNC_ROLE: 'target',
        CATALOGUE_SYNC_SECRET: 's'.repeat(32),
      }),
    ).toThrow(/CATALOGUE_SYNC_MEDIA_ORIGIN/);
    expect(
      loadConfig({
        ...valid,
        CATALOGUE_SYNC_ROLE: 'target',
        CATALOGUE_SYNC_SECRET: 's'.repeat(32),
        CATALOGUE_SYNC_MEDIA_ORIGIN: 'https://cdn.kapda.in/some/path',
      }).catalogueSync.mediaOrigin,
    ).toBe('https://cdn.kapda.in');
    expect(() =>
      loadConfig({
        ...valid,
        CATALOGUE_SYNC_ROLE: 'source',
        CATALOGUE_SYNC_SECRET: 's'.repeat(32),
      }),
    ).toThrow(/CATALOGUE_SYNC_TARGET_URL/);
    expect(
      loadConfig({
        ...valid,
        CATALOGUE_SYNC_ROLE: 'source',
        CATALOGUE_SYNC_SECRET: 's'.repeat(32),
        CATALOGUE_SYNC_TARGET_URL: 'https://api.kapda.ae/',
      }).catalogueSync,
    ).toEqual({
      role: 'source',
      secret: 's'.repeat(32),
      targetUrl: 'https://api.kapda.ae',
      mediaOrigin: null,
    });
  });

  it('refuses a fake payment gateway in production and demands the keys when live', () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', PAYMENT_MODE: 'fake' })).toThrow(
      /PAYMENT_MODE/,
    );
    expect(() => loadConfig({ ...valid, PAYMENT_MODE: 'live' })).toThrow(/RAZORPAY_KEY_ID/);
    expect(() => loadConfig({ ...valid, PAYMENT_MODE: 'live' })).toThrow(
      /UAE_GATEWAY_WEBHOOK_SECRET/,
    );
  });

  it('refuses a fake courier in production and demands the partner keys when live', () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', COURIER_MODE: 'fake' })).toThrow(
      /COURIER_MODE/,
    );
    expect(() => loadConfig({ ...valid, COURIER_MODE: 'live' })).toThrow(/SHIPROCKET_EMAIL/);
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', WHATSAPP_MODE: 'fake' })).toThrow(
      /WHATSAPP_MODE/,
    );
    expect(() => loadConfig({ ...valid, EMAIL_MODE: 'live' })).toThrow(/EMAIL_API_URL/);
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', PUSH_MODE: 'fake' })).toThrow(
      /PUSH_MODE/,
    );
  });

  it('keeps stock alerts in the console unless an inbox is given, and checks the address', () => {
    expect(loadConfig(valid).notifications.stockAlertEmail).toBeNull();
    expect(
      loadConfig({ ...valid, STOCK_ALERT_EMAIL: 'warehouse@example.com' }).notifications
        .stockAlertEmail,
    ).toBe('warehouse@example.com');
    expect(() => loadConfig({ ...valid, STOCK_ALERT_EMAIL: 'not-an-address' })).toThrow(
      /STOCK_ALERT_EMAIL/,
    );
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
      SMS_MODE: 'live',
      MSG91_AUTH_KEY: 'k',
      MSG91_TEMPLATE_ID: 't',
      MSG91_SENDER_ID: 'KAPDA',
      UAE_SMS_URL: 'https://sms.example.ae/send',
      UAE_SMS_API_KEY: 'k',
      UAE_SMS_SENDER_ID: 'KAPDA',
      WHATSAPP_MODE: 'live',
      MSG91_WHATSAPP_NUMBER: '919999999999',
      MSG91_WHATSAPP_TEMPLATE: 'order_update',
      UAE_WHATSAPP_URL: 'https://wa.example.ae/send',
      UAE_WHATSAPP_API_KEY: 'k',
      EMAIL_MODE: 'live',
      EMAIL_API_URL: 'https://mail.example.ae/send',
      EMAIL_API_KEY: 'k',
      EMAIL_FROM: 'kapda <orders@kapda.ae>',
      PUSH_MODE: 'off',
      WEB_URL: 'https://kapda.ae/',
      ADMIN_URL: 'https://admin.kapda.ae/',
      MEDIA_STORAGE: 's3',
      S3_BUCKET_MEDIA: 'b',
      S3_BUCKET_PRIVATE: 'p',
      CDN_URL: 'https://cdn.kapda.ae',
      COURIER_MODE: 'live',
      SHIPROCKET_EMAIL: 'ops@kapda.in',
      SHIPROCKET_PASSWORD: 'p',
      SHIPROCKET_PICKUP_POSTCODE: '110001',
      SHIPROCKET_WEBHOOK_TOKEN: 'wt',
      UAE_COURIER_URL: 'https://courier.example.ae',
      UAE_COURIER_API_KEY: 'k',
      UAE_COURIER_WEBHOOK_SECRET: 'ws',
      PAYMENT_MODE: 'live',
      RAZORPAY_KEY_ID: 'rzp_live_x',
      RAZORPAY_KEY_SECRET: 's',
      RAZORPAY_WEBHOOK_SECRET: 'w',
      UAE_GATEWAY_URL: 'https://pay.example.ae',
      UAE_GATEWAY_API_KEY: 'g',
      UAE_GATEWAY_WEBHOOK_SECRET: 'gw',
    });
    expect(config.courier).toEqual({
      mode: 'live',
      shiprocket: {
        email: 'ops@kapda.in',
        password: 'p',
        pickupPostcode: '110001',
        pickupLocation: 'Primary',
        webhookToken: 'wt',
      },
      uae: { url: 'https://courier.example.ae', apiKey: 'k', webhookSecret: 'ws' },
    });
    expect(config.notifications).toEqual({
      whatsapp: {
        mode: 'live',
        msg91: { authKey: 'k', number: '919999999999', template: 'order_update' },
        uae: { url: 'https://wa.example.ae/send', apiKey: 'k' },
      },
      email: {
        mode: 'live',
        http: { url: 'https://mail.example.ae/send', apiKey: 'k', from: 'kapda <orders@kapda.ae>' },
      },
      push: { mode: 'off' },
      webUrl: 'https://kapda.ae',
      adminUrl: 'https://admin.kapda.ae',
      stockAlertEmail: null,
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

  it('requires S3 and a CDN in production, and both settings whenever MEDIA_STORAGE=s3', () => {
    expect(() => loadConfig({ ...valid, MEDIA_STORAGE: 's3' })).toThrow(
      /S3_BUCKET_MEDIA[\s\S]*CDN_URL/,
    );
    const s3 = loadConfig({
      ...valid,
      MEDIA_STORAGE: 's3',
      S3_BUCKET_MEDIA: 'kapda-media-in',
      S3_BUCKET_PRIVATE: 'kapda-private-in',
      CDN_URL: 'https://cdn.kapda.in',
    });
    expect(s3.media).toMatchObject({
      storage: 's3',
      s3Bucket: 'kapda-media-in',
      s3PrivateBucket: 'kapda-private-in',
      cdnUrl: 'https://cdn.kapda.in',
    });
    expect(loadConfig(valid).media.storage).toBe('local');
  });

  it('refuses fake SMS in production and requires every gateway key when live', () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', SMS_MODE: 'fake' })).toThrow(
      /SMS_MODE/,
    );
    expect(() => loadConfig({ ...valid, SMS_MODE: 'live' })).toThrow(
      /MSG91_AUTH_KEY[\s\S]*UAE_SMS_URL/,
    );
    const live = loadConfig({
      ...valid,
      SMS_MODE: 'live',
      MSG91_AUTH_KEY: 'k',
      MSG91_TEMPLATE_ID: 't',
      MSG91_SENDER_ID: 'KAPDA',
      UAE_SMS_URL: 'https://sms.example.ae/send',
      UAE_SMS_API_KEY: 'k',
      UAE_SMS_SENDER_ID: 'KAPDA',
    });
    expect(live.sms.msg91?.senderId).toBe('KAPDA');
    expect(live.sms.uae?.url).toBe('https://sms.example.ae/send');
  });
});
