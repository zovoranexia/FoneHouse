import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { RedisService } from '../../redis/redis.service';
import { OrderLifecycleService } from './order-lifecycle.service';

const INTERVAL_MS = 60_000;
const LOCK_KEY = 'jobs:order-expiry';

/**
 * Background sweep: every minute, cancel unpaid orders whose payment window has passed and give their stock back.
 * A Redis lock makes sure only one API instance runs the sweep at a time when the API is scaled out.
 * (Orders in PAYMENT_UNDER_REVIEW never expire — a human is looking at them.)
 */
@Injectable()
export class OrderExpiryService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OrderExpiryService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly lifecycle: OrderLifecycleService,
    private readonly redis: RedisService,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.DISABLE_JOBS === 'true') {
      this.logger.warn('Background jobs disabled (DISABLE_JOBS=true)');
      return;
    }
    this.timer = setInterval(() => void this.sweep(), INTERVAL_MS);
    this.timer.unref(); // never keeps the process alive on its own
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(): Promise<number> {
    try {
      const lock = await this.redis.client.set(LOCK_KEY, String(process.pid), 'EX', 55, 'NX');
      if (!lock) return 0; // another instance has it
      const cancelled = await this.lifecycle.expireUnpaid();
      if (cancelled > 0) this.logger.log(`Expired ${cancelled} unpaid order(s) and released their stock`);
      return cancelled;
    } catch (error) {
      this.logger.error(`Order expiry sweep failed: ${(error as Error).message}`);
      return 0;
    }
  }
}
