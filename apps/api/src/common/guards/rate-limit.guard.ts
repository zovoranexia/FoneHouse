import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { RedisService } from '../../redis/redis.service';
import { RATE_LIMIT_KEY, type RateLimitOptions } from '../decorators';

const DEFAULT_LIMIT: RateLimitOptions = { limit: 300, windowSeconds: 60 };

/**
 * Redis-backed fixed-window rate limiter, applied globally. Override per route with @RateLimit().
 * Fails open (with a log line) if Redis is unavailable so an outage never takes the shop offline.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const override = this.reflector.getAllAndOverride<RateLimitOptions | false | undefined>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (override === false) return true;
    const options = override ?? DEFAULT_LIMIT;

    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();

    const route = `${context.getClass().name}.${context.getHandler().name}`;
    let subject = req.ip ?? 'unknown';
    if (options.bodyKey) {
      const raw = (req.body as Record<string, unknown> | undefined)?.[options.bodyKey];
      if (typeof raw === 'string') subject += `|${raw.trim().toLowerCase().slice(0, 120)}`;
    }
    // Only routes with an explicit override get their own bucket; everything else shares the global one per IP.
    const bucket = override ? route : 'global';

    try {
      // One account cannot be hammered from many addresses either: a looser bucket keyed by the e-mail alone.
      if (options.bodyKey && subject.includes('|')) {
        const perAccount = await this.redis.hit(`rl:${bucket}:acct:${subject.slice(subject.indexOf('|') + 1)}`, options.windowSeconds);
        if (perAccount.count > options.limit * 3) {
          res.setHeader('Retry-After', perAccount.ttl);
          throw new HttpException({ statusCode: HttpStatus.TOO_MANY_REQUESTS, message: 'Too many requests. Please slow down and try again shortly.', error: 'Too Many Requests' }, HttpStatus.TOO_MANY_REQUESTS);
        }
      }
      const { count, ttl } = await this.redis.hit(`rl:${bucket}:${subject}`, options.windowSeconds);
      res.setHeader('X-RateLimit-Limit', options.limit);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, options.limit - count));
      if (count > options.limit) {
        res.setHeader('Retry-After', ttl);
        throw new HttpException(
          { statusCode: HttpStatus.TOO_MANY_REQUESTS, message: 'Too many requests. Please slow down and try again shortly.', error: 'Too Many Requests' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(`Rate limiter unavailable, allowing request: ${(error as Error).message}`);
    }
    return true;
  }
}
