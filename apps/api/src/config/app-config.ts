import path from 'node:path';

/** Parse "15m", "30d", "3600" (seconds) … into seconds. */
export function parseDuration(value: string, name: string): number {
  const match = /^(\d+)\s*(s|m|h|d)?$/.exec(value.trim());
  if (!match) throw new Error(`${name} must look like 15m, 12h, 30d or a number of seconds (got "${value}")`);
  const n = Number(match[1]);
  const unit = match[2] ?? 's';
  return n * { s: 1, m: 60, h: 3600, d: 86400 }[unit as 's' | 'm' | 'h' | 'd'];
}

export class AppConfig {
  readonly nodeEnv: string;
  readonly isProd: boolean;
  readonly port: number;
  readonly webUrl: string;
  readonly corsOrigins: string[];
  readonly cookieDomain?: string;
  readonly redisUrl: string;
  readonly enableSwagger: boolean;
  /** New customer accounts must confirm their e-mail address before they can sign in (default on). */
  readonly requireEmailVerification: boolean;
  readonly trustProxy: boolean;

  readonly jwt: { accessSecret: string; refreshPepper: string; accessTtl: number; refreshTtl: number };
  readonly login: { maxAttempts: number; lockSeconds: number };
  readonly upload: { dir: string; maxBytes: number; publicUrl: string };
  /** 32-byte AES key for payment-gateway credentials stored in the database; null when not configured. */
  readonly paymentSecretsKey: Buffer | null;
  readonly smtp: { host?: string; port: number; user?: string; password?: string; from: string };
  /** Environment fallbacks for PayPal (the Admin → Payments screen takes precedence). */
  readonly paypalEnv: { clientId?: string; clientSecret?: string; webhookId?: string };
  /** Development/testing only: point the PayPal client at a mock server. Ignored in production. */
  readonly paypalApiBaseOverride?: string;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const problems: string[] = [];
    const need = (key: string): string => {
      const v = env[key]?.trim();
      if (!v) problems.push(`${key} is required`);
      return v ?? '';
    };
    const int = (key: string, fallback: number, min = 0): number => {
      const raw = env[key]?.trim();
      if (!raw) return fallback;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < min) problems.push(`${key} must be an integer >= ${min}`);
      return n;
    };

    this.nodeEnv = env.NODE_ENV ?? 'development';
    this.isProd = this.nodeEnv === 'production';
    this.port = int('API_PORT', 4000, 1);
    this.webUrl = (env.WEB_URL?.trim() || 'http://localhost:3000').replace(/\/$/, '');
    if (this.isProd && !env.WEB_URL?.trim()) problems.push('WEB_URL is required in production (e-mail links such as password reset and e-mail confirmation are built from it)');
    this.corsOrigins = (env.CORS_ORIGINS?.trim() || this.webUrl)
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean);
    this.cookieDomain = env.COOKIE_DOMAIN?.trim() || undefined;
    this.redisUrl = need('REDIS_URL');
    need('DATABASE_URL'); // read by Prisma itself; checked here so the failure is early and readable
    this.requireEmailVerification = env.REQUIRE_EMAIL_VERIFICATION ? env.REQUIRE_EMAIL_VERIFICATION !== 'false' : true;
    this.enableSwagger = env.ENABLE_SWAGGER ? env.ENABLE_SWAGGER === 'true' : !this.isProd;
    this.trustProxy = env.TRUST_PROXY ? env.TRUST_PROXY === 'true' : this.isProd;

    const accessSecret = need('JWT_ACCESS_SECRET');
    const refreshPepper = need('JWT_REFRESH_SECRET');
    for (const [key, value] of [['JWT_ACCESS_SECRET', accessSecret], ['JWT_REFRESH_SECRET', refreshPepper]] as const) {
      if (value && value.length < 32) problems.push(`${key} must be at least 32 characters`);
      if (this.isProd && /change-me/i.test(value)) problems.push(`${key} still has the example value — generate a real secret`);
    }
    if (accessSecret && accessSecret === refreshPepper) problems.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ');

    let accessTtl = 900;
    let refreshTtl = 30 * 86400;
    try {
      accessTtl = parseDuration(env.JWT_ACCESS_TTL ?? '15m', 'JWT_ACCESS_TTL');
      refreshTtl = parseDuration(env.JWT_REFRESH_TTL ?? '30d', 'JWT_REFRESH_TTL');
    } catch (e) {
      problems.push((e as Error).message);
    }
    this.jwt = { accessSecret, refreshPepper, accessTtl, refreshTtl };

    this.login = {
      maxAttempts: int('LOGIN_MAX_ATTEMPTS', 5, 1),
      lockSeconds: int('LOGIN_LOCK_MINUTES', 15, 1) * 60,
    };

    const dir = path.resolve(env.UPLOAD_DIR?.trim() || './uploads');
    this.upload = {
      dir,
      maxBytes: int('UPLOAD_MAX_MB', 8, 1) * 1024 * 1024,
      publicUrl: (env.UPLOAD_PUBLIC_URL?.trim() || '/uploads').replace(/\/$/, ''),
    };

    const rawKey = env.PAYMENT_SECRETS_KEY?.trim();
    let paymentSecretsKey: Buffer | null = null;
    if (rawKey) {
      paymentSecretsKey = Buffer.from(rawKey, 'base64');
      if (paymentSecretsKey.length !== 32) problems.push('PAYMENT_SECRETS_KEY must be 32 random bytes, base64-encoded (openssl rand -base64 32)');
    } else if (this.isProd) {
      problems.push('PAYMENT_SECRETS_KEY is required in production (openssl rand -base64 32)');
    }
    this.paymentSecretsKey = paymentSecretsKey;

    this.smtp = {
      host: env.SMTP_HOST?.trim() || undefined,
      port: int('SMTP_PORT', 587, 1),
      user: env.SMTP_USER?.trim() || undefined,
      password: env.SMTP_PASSWORD || undefined,
      from: env.SMTP_FROM?.trim() || 'FoneHaus <no-reply@fonehaus.tl>',
    };
    this.paypalEnv = {
      clientId: env.PAYPAL_CLIENT_ID?.trim() || undefined,
      clientSecret: env.PAYPAL_CLIENT_SECRET?.trim() || undefined,
      webhookId: env.PAYPAL_WEBHOOK_ID?.trim() || undefined,
    };
    this.paypalApiBaseOverride = this.isProd ? undefined : env.PAYPAL_API_BASE_OVERRIDE?.trim() || undefined;

    if (problems.length > 0) {
      throw new Error(`Invalid environment configuration:\n  - ${problems.join('\n  - ')}`);
    }
  }
}
