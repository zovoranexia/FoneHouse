import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { MailService } from '../mail/mail.service';
import { AppConfig } from '../config/app-config';
import { AuditService } from '../audit/audit.service';
import { dummyHash, hashPassword, verifyPassword } from '../common/password';
import type { Principal, RequestContext } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import type { ChangePasswordDto, LoginDto, RegisterDto, UpdateProfileDto } from './auth.dto';
import { PrincipalService, toPrincipal } from './principal.service';

interface AccessClaims {
  sub: string;
  /** Session id = refresh-token family. Revoking the family kills the access token immediately. */
  sid: string;
  jti: string;
}

export interface Session {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: Principal;
}

/** A rotated refresh token presented again within this window is treated as a client race, not theft. */
const REUSE_GRACE_MS = 10_000;
const VERIFY_TTL_SECONDS = 48 * 3600;
const revokedSessionKey = (sid: string) => `rev:sid:${sid}`;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: AppConfig,
    private readonly jwt: JwtService,
    private readonly principals: PrincipalService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  // ─── Registration & login ────────────────────────────────────────────────

  /**
   * Creates a customer account. With e-mail verification on (the default) the account starts as PENDING_VERIFICATION, a
   * confirmation link is mailed and no session is issued; otherwise the customer is signed in straight away.
   */
  async register(dto: RegisterDto, ctx: RequestContext): Promise<Session | { pendingVerification: true; email: string }> {
    const exists = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true, status: true, deletedAt: true } });
    if (exists && !(exists.status === 'PENDING_VERIFICATION' && !exists.deletedAt)) throw new ConflictException('An account with this email already exists');

    const role = await this.prisma.role.findUnique({ where: { key: 'CUSTOMER' }, select: { id: true } });
    if (!role) throw new Error('CUSTOMER role is missing — run the database seed');

    const verify = this.config.requireEmailVerification;
    const fields = {
      passwordHash: await hashPassword(dto.password),
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      locale: dto.locale ?? 'en',
    };
    // Registering again with an address that never confirmed replaces the unconfirmed details (the real owner may be the one
    // retrying; whoever pre-registered it could not have signed in anyway) and sends a fresh link.
    const user = exists
      ? await this.prisma.user.update({ where: { id: exists.id }, data: { ...fields, failedLoginAttempts: 0, lockedUntil: null }, select: { id: true } })
      : await this.prisma.user.create({
          data: { email: dto.email, ...fields, roleId: role.id, status: verify ? 'PENDING_VERIFICATION' : 'ACTIVE' },
          select: { id: true },
        });
    if (verify) {
      await this.sendVerification(user.id, dto.email, dto.firstName, fields.locale);
      return { pendingVerification: true, email: dto.email };
    }
    const principal = await this.principalOrThrow(user.id);
    return this.issueSession(principal, randomUUID(), ctx);
  }

  async login(dto: LoginDto, ctx: RequestContext): Promise<Session> {
    const user = await this.prisma.user.findFirst({ where: { email: dto.email, deletedAt: null } });

    if (!user || !user.passwordHash) {
      await verifyPassword(await dummyHash(), dto.password); // equalise timing
      await this.audit.record(ctx, { action: 'auth.login_failed', entityType: 'User', summary: 'Unknown email', actorEmail: dto.email });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
      throw new HttpException(
        { statusCode: HttpStatus.TOO_MANY_REQUESTS, message: `Too many failed attempts. Try again in ${minutes} minute(s).`, error: 'Too Many Requests' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const ok = await verifyPassword(user.passwordHash, dto.password);
    if (!ok) {
      // Atomic increment: parallel guesses must not overwrite each other's count and dodge the lock-out.
      const { failedLoginAttempts: attempts } = await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: { increment: 1 } }, select: { failedLoginAttempts: true } });
      const lock = attempts >= this.config.login.maxAttempts;
      if (lock) {
        await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + this.config.login.lockSeconds * 1000) } });
      }
      await this.audit.record(
        { ...ctx, actor: null },
        { action: lock ? 'auth.locked_out' : 'auth.login_failed', entityType: 'User', entityId: user.id, summary: `Failed attempt ${attempts}`, actorEmail: user.email },
      );
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.status === 'SUSPENDED') throw new ForbiddenException('This account has been suspended. Please contact support.');
    if (user.status === 'PENDING_VERIFICATION') {
      // The password was right, so telling the caller why they cannot sign in leaks nothing an attacker could use.
      throw new ForbiddenException({ statusCode: 403, message: 'Please confirm your e-mail address first. We sent you a link when you registered.', error: 'Forbidden', code: 'EMAIL_NOT_VERIFIED' });
    }
    if (user.status !== 'ACTIVE') throw new ForbiddenException('This account is not active yet.');

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date(), lastLoginIp: ctx.ip },
    });

    const principal = await this.principalOrThrow(user.id);
    if (principal.isStaff) {
      await this.audit.record({ ...ctx, actor: principal }, { action: 'auth.login', entityType: 'User', entityId: user.id });
    }
    return this.issueSession(principal, randomUUID(), ctx);
  }

  // ─── Access tokens ───────────────────────────────────────────────────────

  /** Verify a bearer token and return the live principal. Throws 401 on any problem. */
  async authenticate(token: string): Promise<Principal> {
    let claims: AccessClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessClaims>(token, { secret: this.config.jwt.accessSecret, algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    try {
      if (await this.redis.client.exists(revokedSessionKey(claims.sid))) throw new UnauthorizedException('Session has ended');
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      // Redis down: fall through. Access tokens are short-lived, so exposure is bounded.
    }

    const principal = await this.principals.get(claims.sub);
    if (!principal) throw new UnauthorizedException('Account is not available');
    return principal;
  }

  private signAccessToken(principal: Principal, sid: string): Promise<string> {
    const claims: AccessClaims = { sub: principal.id, sid, jti: randomUUID() };
    return this.jwt.signAsync(claims, {
      secret: this.config.jwt.accessSecret,
      algorithm: 'HS256',
      expiresIn: this.config.jwt.accessTtl,
    });
  }

  // ─── Refresh tokens (rotation + reuse detection) ─────────────────────────

  private hashRefresh(token: string): string {
    return createHmac('sha256', this.config.jwt.refreshPepper).update(token).digest('hex');
  }

  private async issueSession(principal: Principal, familyId: string, ctx: RequestContext, replaces?: string): Promise<Session> {
    const refreshToken = randomBytes(48).toString('base64url');
    const refreshExpiresAt = new Date(Date.now() + this.config.jwt.refreshTtl * 1000);
    const row = await this.prisma.refreshToken.create({
      data: {
        userId: principal.id,
        familyId,
        tokenHash: this.hashRefresh(refreshToken),
        expiresAt: refreshExpiresAt,
        userAgent: ctx.userAgent,
        ipAddress: ctx.ip,
      },
      select: { id: true },
    });
    if (replaces) {
      await this.prisma.refreshToken.update({ where: { id: replaces }, data: { replacedById: row.id } }); // already revoked by refresh()
    }
    return {
      accessToken: await this.signAccessToken(principal, familyId),
      expiresIn: this.config.jwt.accessTtl,
      refreshToken,
      refreshExpiresAt,
      user: principal,
    };
  }

  async refresh(rawToken: string | undefined, ctx: RequestContext): Promise<Session> {
    if (!rawToken) throw new UnauthorizedException('No refresh token');
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.hashRefresh(rawToken) } });
    if (!stored) throw new UnauthorizedException('Invalid refresh token');

    if (stored.revokedAt) {
      const recentlyRotated = stored.replacedById && Date.now() - stored.revokedAt.getTime() < REUSE_GRACE_MS;
      if (!recentlyRotated) {
        // A rotated/revoked token came back much later: assume it was stolen and end the whole session.
        await this.revokeFamily(stored.familyId);
        await this.audit.record({ ...ctx, actor: null }, { action: 'auth.refresh_reuse_detected', entityType: 'User', entityId: stored.userId, summary: 'Revoked token reused; session family revoked' });
      }
      if (recentlyRotated) throw new UnauthorizedException({ statusCode: 401, message: 'Refresh token is no longer valid', error: 'Unauthorized', code: 'REFRESH_RACE' });
      throw new UnauthorizedException('Refresh token is no longer valid');
    }
    if (stored.expiresAt <= new Date()) throw new UnauthorizedException('Refresh token expired');

    const principal = await this.principals.get(stored.userId);
    if (!principal) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Account is not available');
    }
    // Claim the token atomically: of two concurrent refreshes with the same cookie only one may win, otherwise both would
    // mint a live descendant and reuse detection would be bypassed.
    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: stored.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (claimed.count !== 1) throw new UnauthorizedException({ statusCode: 401, message: 'Refresh token is no longer valid', error: 'Unauthorized', code: 'REFRESH_RACE' });
    return this.issueSession(principal, stored.familyId, ctx, stored.id);
  }

  /** End one session (logout). Safe to call with an unknown/expired token. */
  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.hashRefresh(rawToken) }, select: { familyId: true } });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  /** End every session of a user (password change, suspension, role change, "log out everywhere"). */
  async revokeAllSessions(userId: string): Promise<void> {
    const live = await this.prisma.refreshToken.findMany({
      where: { userId, revokedAt: null },
      select: { familyId: true },
      distinct: ['familyId'],
    });
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.markSessionsRevoked(live.map((t) => t.familyId));
    await this.principals.invalidateUser(userId);
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.markSessionsRevoked([familyId]);
  }

  /** Blacklist the session ids in Redis for as long as an access token could still be valid. */
  private async markSessionsRevoked(familyIds: string[]): Promise<void> {
    if (familyIds.length === 0) return;
    try {
      const pipeline = this.redis.client.pipeline();
      for (const id of familyIds) pipeline.set(revokedSessionKey(id), '1', 'EX', this.config.jwt.accessTtl + 60);
      await pipeline.exec();
    } catch {
      // Redis unavailable: the refresh token is already revoked in the DB; access token expires on its own.
    }
  }

  // ─── Profile & password ──────────────────────────────────────────────────

  async me(userId: string): Promise<Principal> {
    return this.principalOrThrow(userId);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<Principal> {
    await this.prisma.user.update({ where: { id: userId }, data: { firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone, locale: dto.locale } });
    await this.principals.invalidateUser(userId);
    return this.principalOrThrow(userId);
  }

  /** Changes the password, ends all other sessions and returns a fresh session for the caller. */
  async changePassword(userId: string, dto: ChangePasswordDto, ctx: RequestContext): Promise<Session> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
    if (!user.passwordHash || !(await verifyPassword(user.passwordHash, dto.currentPassword))) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    if (dto.currentPassword === dto.newPassword) throw new ConflictException('New password must be different from the current one');

    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(dto.newPassword), failedLoginAttempts: 0, lockedUntil: null } });
    await this.revokeAllSessions(userId);
    const principal = await this.principalOrThrow(userId);
    await this.audit.record(ctx, { action: 'auth.password_change', entityType: 'User', entityId: userId });
    return this.issueSession(principal, randomUUID(), ctx);
  }

  // ─── e-mail verification ─────────────────────────────────────────────────

  private verifyKey(token: string): string {
    return `emailverify:${createHash('sha256').update(token).digest('hex')}`;
  }

  private verifyLatestKey(userId: string): string {
    return `emailverify:latest:${userId}`;
  }

  /**
   * Mails a single-use confirmation link (valid 48 hours). Only the token's hash is stored, in Redis, and only the newest
   * link of an account works: asking for a new one (or re-registering the address) retires every older link.
   */
  private async sendVerification(userId: string, email: string, firstName: string, locale: string): Promise<void> {
    const token = randomBytes(32).toString('base64url');
    const key = this.verifyKey(token);
    await this.redis.client.set(key, userId, 'EX', VERIFY_TTL_SECONDS);
    await this.redis.client.set(this.verifyLatestKey(userId), key, 'EX', VERIFY_TTL_SECONDS);
    this.mail.queue(email, 'verifyEmail', locale, { name: firstName, verifyUrl: `${this.config.webUrl}/verify-email?token=${token}` });
  }

  /** Always succeeds from the caller's point of view; only unconfirmed accounts get a new link. */
  async resendVerification(email: string, ctx: RequestContext): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { email, deletedAt: null, status: 'PENDING_VERIFICATION' }, select: { id: true, email: true, firstName: true, locale: true } });
    if (!user) return;
    await this.sendVerification(user.id, user.email, user.firstName, user.locale);
    await this.audit.record({ ...ctx, actor: null }, { action: 'auth.verification_resent', entityType: 'User', entityId: user.id, actorEmail: user.email });
  }

  /**
   * Finish registration: the link proves the mailbox, the password proves the person who is clicking is the one who
   * registered. Without the second factor, anyone who registered someone else's address first could pick the password
   * of the account its real owner then confirms. Success signs the customer in.
   */
  async verifyEmail(token: string, password: string, ctx: RequestContext): Promise<Session> {
    const invalid = new BadRequestException('This confirmation link is invalid or has expired. Please request a new one.');
    const key = this.verifyKey(token);
    const userId = await this.redis.client.get(key);
    if (!userId) throw invalid;
    if ((await this.redis.client.get(this.verifyLatestKey(userId))) !== key) throw invalid; // an older link
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true, email: true, status: true, emailVerifiedAt: true, passwordHash: true } });
    if (!user) throw invalid;
    if (user.status === 'SUSPENDED') throw new ForbiddenException('This account has been suspended. Please contact support.');
    if (!user.passwordHash || !(await verifyPassword(user.passwordHash, password))) {
      // The link stays valid so the real owner can try again.
      throw new BadRequestException({ statusCode: 400, message: 'That is not the password you chose when you registered.', error: 'Bad Request', code: 'WRONG_PASSWORD' });
    }
    if ((await this.redis.client.del(key)) !== 1) throw invalid; // single use, even under concurrent clicks
    await this.redis.client.del(this.verifyLatestKey(userId));
    await this.prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: user.emailVerifiedAt ?? new Date(), failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date(), lastLoginIp: ctx.ip, ...(user.status === 'PENDING_VERIFICATION' ? { status: 'ACTIVE' } : {}) },
    });
    await this.principals.invalidateUser(user.id);
    await this.audit.record({ ...ctx, actor: null }, { action: 'auth.email_verified', entityType: 'User', entityId: user.id, actorEmail: user.email });
    return this.issueSession(await this.principalOrThrow(user.id), randomUUID(), ctx);
  }

  // ─── forgotten password ──────────────────────────────────────────────────

  private resetKey(token: string): string {
    return `pwreset:${createHash('sha256').update(token).digest('hex')}`;
  }

  /**
   * Always succeeds from the caller's point of view (no hint whether the address has an account).
   * The reset link carries a random single-use token; only its hash is kept, in Redis, for one hour.
   */
  async forgotPassword(email: string, ctx: RequestContext): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { email, deletedAt: null, status: 'ACTIVE' }, select: { id: true, email: true, firstName: true, locale: true } });
    if (!user) return;
    const token = randomBytes(32).toString('base64url');
    await this.redis.client.set(this.resetKey(token), user.id, 'EX', 3600);
    this.mail.queue(user.email, 'passwordReset', user.locale, { name: user.firstName, resetUrl: `${this.config.webUrl}/reset-password?token=${token}` });
    await this.audit.record({ ...ctx, actor: null }, { action: 'auth.password_reset_requested', entityType: 'User', entityId: user.id, actorEmail: user.email });
  }

  async resetPassword(token: string, newPassword: string, ctx: RequestContext): Promise<void> {
    const key = this.resetKey(token);
    const userId = await this.redis.client.getdel(key); // single use: gone as soon as it is read
    if (!userId) throw new BadRequestException('This reset link is invalid or has expired. Please request a new one.');
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true, email: true } });
    if (!user) throw new BadRequestException('This reset link is invalid or has expired. Please request a new one.');

    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword), failedLoginAttempts: 0, lockedUntil: null } });
    await this.revokeAllSessions(user.id);
    await this.audit.record({ ...ctx, actor: null }, { action: 'auth.password_reset', entityType: 'User', entityId: user.id, actorEmail: user.email });
  }

  private async principalOrThrow(userId: string): Promise<Principal> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: { role: { include: { permissions: { include: { permission: { select: { key: true } } } } } } },
    });
    if (!user) throw new UnauthorizedException('Account is not available');
    return toPrincipal(user);
  }
}
