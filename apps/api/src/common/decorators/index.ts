import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { DEFAULT_LOCALE, isLocale, type Locale, type PermissionKey } from '@fonehaus/shared';
import type { Request } from 'express';
import type { Principal, RequestContext } from '../types';

export const IS_PUBLIC_KEY = 'isPublic';
export const PERMISSIONS_KEY = 'permissions';
export const RATE_LIMIT_KEY = 'rateLimit';

/** Route is reachable without a token (a valid token, if sent, is still honoured). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Require ALL listed permissions. Method-level metadata overrides class-level.
 * Routes with neither @Public nor @Permissions only require a signed-in user.
 */
export const Permissions = (...keys: PermissionKey[]) => SetMetadata(PERMISSIONS_KEY, keys);

export interface RateLimitOptions {
  /** Max requests per window. */
  limit: number;
  windowSeconds: number;
  /** Also key the counter on this body field (e.g. 'email' so one account cannot be brute-forced from many IPs). */
  bodyKey?: string;
}
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);
/** Opt a route out of rate limiting (health checks). */
export const SkipRateLimit = () => SetMetadata(RATE_LIMIT_KEY, false);

/** The signed-in user (undefined on @Public routes without a token). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal | undefined => {
  return ctx.switchToHttp().getRequest<Request>().principal;
});

/** Actor + IP + user agent for audit trails. */
export const Ctx = createParamDecorator((_: unknown, ctx: ExecutionContext): RequestContext => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return {
    actor: req.principal ?? null,
    ip: req.ip ?? null,
    userAgent: (req.headers['user-agent'] as string | undefined)?.slice(0, 300) ?? null,
  };
});

/** Requested content language: ?locale=tet, then X-Locale, then Accept-Language, default 'en'. */
export const RequestLocale = createParamDecorator((_: unknown, ctx: ExecutionContext): Locale => {
  const req = ctx.switchToHttp().getRequest<Request>();
  const fromQuery = typeof req.query.locale === 'string' ? req.query.locale : undefined;
  const fromHeader = req.headers['x-locale'] as string | undefined;
  const accept = (req.headers['accept-language'] as string | undefined)
    ?.split(',')
    .map((part) => part.split(';')[0]?.trim().toLowerCase().split('-')[0])
    .find((code) => code && isLocale(code));
  const candidate = fromQuery ?? fromHeader ?? accept;
  return candidate && isLocale(candidate) ? candidate : DEFAULT_LOCALE;
});
