import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

const INTERVAL_MS = 60 * 60_000; // hourly
const LOCK_KEY = 'jobs:auth-cleanup';
const DAY_MS = 86_400_000;

/** Expired refresh tokens are useless the moment they expire; keep them a day so "expired" and "unknown" can still be told apart in logs. */
const TOKEN_GRACE_MS = DAY_MS;
/** An account that never confirmed its e-mail address within this long is removed (the address becomes free to register again). */
const UNVERIFIED_MAX_AGE_MS = 30 * DAY_MS;

/**
 * Housekeeping for the auth tables, run hourly under a Redis lock so only one API instance does the work:
 *   1. delete refresh tokens that expired more than a day ago (the table would otherwise grow without bound);
 *   2. delete never-confirmed accounts older than 30 days that have no orders.
 */
@Injectable()
export class AuthMaintenanceService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AuthMaintenanceService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.DISABLE_JOBS === 'true') return; // the order-expiry job already logs this
    this.timer = setInterval(() => void this.run(), INTERVAL_MS);
    this.timer.unref();
    // First pass shortly after start-up so a freshly deployed instance does not wait an hour.
    setTimeout(() => void this.run(), 30_000).unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Returns what it removed (also used by tests). */
  async run(now = new Date()): Promise<{ refreshTokens: number; unverifiedAccounts: number } | null> {
    try {
      const lock = await this.redis.client.set(LOCK_KEY, String(process.pid), 'EX', 3300, 'NX');
      if (!lock) return null;
      return await this.purge(now);
    } catch (error) {
      this.logger.error(`Auth cleanup failed: ${(error as Error).message}`);
      return null;
    }
  }

  async purge(now = new Date()): Promise<{ refreshTokens: number; unverifiedAccounts: number }> {
    const tokens = await this.prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - TOKEN_GRACE_MS) } } });
    const accounts = await this.prisma.user.deleteMany({
      where: {
        status: 'PENDING_VERIFICATION',
        emailVerifiedAt: null,
        lastLoginAt: null,
        createdAt: { lt: new Date(now.getTime() - UNVERIFIED_MAX_AGE_MS) },
        orders: { none: {} },
        reviews: { none: {} },
      },
    });
    if (tokens.count || accounts.count) this.logger.log(`Auth cleanup: removed ${tokens.count} expired refresh token(s) and ${accounts.count} unconfirmed account(s)`);
    return { refreshTokens: tokens.count, unverifiedAccounts: accounts.count };
  }
}
