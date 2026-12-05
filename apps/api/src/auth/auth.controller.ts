import { Body, Controller, ForbiddenException, Get, HttpCode, HttpException, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AppConfig } from '../config/app-config';
import { CurrentUser, Ctx, Public, RateLimit } from '../common/decorators';
import type { Principal, RequestContext } from '../common/types';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto, UpdateProfileDto, VerifyEmailDto } from './auth.dto';
import { AuthService, type Session } from './auth.service';

export const REFRESH_COOKIE = 'fonehaus_rt';
const COOKIE_PATH = '/api/auth';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: AppConfig,
  ) {}

  @Public()
  @RateLimit({ limit: 5, windowSeconds: 3600 })
  @Post('register')
  @ApiOperation({ summary: 'Create a customer account. 201 + session, or 202 when the e-mail address must be confirmed first' })
  async register(@Body() dto: RegisterDto, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.register(dto, ctx);
    if ('pendingVerification' in result) {
      res.status(202);
      return { pendingVerification: true, email: result.email };
    }
    return this.respond(res, result);
  }

  @Public()
  @HttpCode(200)
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  @Post('verify-email')
  @ApiOperation({ summary: 'Confirm an e-mail address: token from the e-mailed link (single use) + the password chosen at registration. Signs the customer in' })
  async verifyEmail(@Body() dto: VerifyEmailDto, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.verifyEmail(dto.token, dto.password, ctx));
  }

  @Public()
  @HttpCode(202)
  @RateLimit({ limit: 3, windowSeconds: 3600, bodyKey: 'email' })
  @Post('resend-verification')
  @ApiOperation({ summary: 'Mail a new confirmation link (always answers 202, whether or not the address needs one)' })
  async resendVerification(@Body() dto: ForgotPasswordDto, @Ctx() ctx: RequestContext) {
    await this.auth.resendVerification(dto.email, ctx);
    return { message: 'If that address is waiting for confirmation, a new link is on its way.' };
  }

  @Public()
  @HttpCode(200)
  @RateLimit({ limit: 10, windowSeconds: 60, bodyKey: 'email' })
  @Post('login')
  @ApiOperation({ summary: 'Sign in. Returns an access token; the refresh token is set as an HttpOnly cookie' })
  async login(@Body() dto: LoginDto, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.login(dto, ctx));
  }

  @Public()
  @HttpCode(202)
  @RateLimit({ limit: 5, windowSeconds: 3600, bodyKey: 'email' })
  @Post('forgot-password')
  @ApiOperation({ summary: 'E-mail a password-reset link (always answers 202, whether or not the address has an account)' })
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Ctx() ctx: RequestContext) {
    await this.auth.forgotPassword(dto.email, ctx);
    return { message: 'If an account exists for that address, a reset link is on its way.' };
  }

  @Public()
  @HttpCode(204)
  @RateLimit({ limit: 10, windowSeconds: 3600 })
  @Post('reset-password')
  @ApiOperation({ summary: 'Set a new password using the token from the e-mailed link (single use, ends all sessions)' })
  async resetPassword(@Body() dto: ResetPasswordDto, @Ctx() ctx: RequestContext): Promise<void> {
    await this.auth.resetPassword(dto.token, dto.newPassword, ctx);
  }

  @Public()
  @HttpCode(200)
  @RateLimit({ limit: 30, windowSeconds: 60 })
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate the refresh-token cookie and get a new access token' })
  async refresh(@Req() req: Request, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    this.assertTrustedOrigin(req);
    try {
      return this.respond(res, await this.auth.refresh(req.cookies?.[REFRESH_COOKIE] as string | undefined, ctx));
    } catch (error) {
      // Losing a race against a sibling tab that just rotated the token must not delete the cookie that tab received.
      const code = error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;
      if (code !== 'REFRESH_RACE') this.clearCookie(res);
      throw error;
    }
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  @ApiOperation({ summary: 'End the current session' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    this.assertTrustedOrigin(req);
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE] as string | undefined);
    this.clearCookie(res);
  }

  @ApiBearerAuth()
  @HttpCode(204)
  @Post('logout-all')
  @ApiOperation({ summary: 'End every session of the signed-in user' })
  async logoutAll(@CurrentUser() user: Principal, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.revokeAllSessions(user.id);
    this.clearCookie(res);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Current user with role and permissions' })
  me(@CurrentUser() user: Principal): Promise<Principal> {
    return this.auth.me(user.id);
  }

  @ApiBearerAuth()
  @Patch('me')
  @ApiOperation({ summary: 'Update own name, phone or language' })
  updateProfile(@CurrentUser() user: Principal, @Body() dto: UpdateProfileDto): Promise<Principal> {
    return this.auth.updateProfile(user.id, dto);
  }

  @ApiBearerAuth()
  @HttpCode(200)
  @RateLimit({ limit: 5, windowSeconds: 600 })
  @Post('change-password')
  @ApiOperation({ summary: 'Change password. Ends all other sessions and returns a fresh one' })
  async changePassword(@CurrentUser() user: Principal, @Body() dto: ChangePasswordDto, @Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.changePassword(user.id, dto, ctx));
  }

  // ─── helpers ─────────────────────────────────────────────────────────────

  private respond(res: Response, session: Session) {
    res.cookie(REFRESH_COOKIE, session.refreshToken, {
      httpOnly: true,
      secure: this.config.isProd,
      sameSite: 'lax',
      path: COOKIE_PATH,
      domain: this.config.cookieDomain,
      expires: session.refreshExpiresAt,
    });
    return { accessToken: session.accessToken, tokenType: 'Bearer', expiresIn: session.expiresIn, user: session.user };
  }

  private clearCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH, domain: this.config.cookieDomain });
  }

  /**
   * Cookie-authenticated endpoints are CSRF-sensitive. Browsers always send Origin on cross-site POSTs,
   * so reject any that is not one of our own front-ends (server-to-server calls send none).
   */
  private assertTrustedOrigin(req: Request): void {
    const origin = req.headers.origin;
    if (origin && !this.config.corsOrigins.includes(origin.replace(/\/$/, ''))) {
      throw new ForbiddenException('Untrusted origin');
    }
  }
}
