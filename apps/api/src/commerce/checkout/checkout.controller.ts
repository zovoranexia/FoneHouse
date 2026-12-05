import { Body, Controller, Get, Headers, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { Locale } from '@fonehaus/shared';
import { CurrentUser, Ctx, Public, RateLimit, RequestLocale } from '../../common/decorators';
import type { Principal, RequestContext } from '../../common/types';
import { AppConfig } from '../../config/app-config';
import { CART_COOKIE } from '../cart/cart.controller';
import { CartService } from '../cart/cart.service';
import { CheckoutDto, QuoteDto } from './checkout.dto';
import { CheckoutService } from './checkout.service';

@ApiTags('Storefront · Checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly cart: CartService,
    private readonly config: AppConfig,
  ) {}

  private async cartId(req: Request, res: Response, principal: Principal | undefined): Promise<string | null> {
    const ref = await this.cart.resolve(principal, req.cookies?.[CART_COOKIE] as string | undefined, false);
    if (ref.clearGuestCookie) res.clearCookie(CART_COOKIE, { path: '/api', domain: this.config.cookieDomain });
    return ref.cartId;
  }

  @Public()
  @Get('options')
  options(@RequestLocale() locale: Locale) {
    return this.checkout.options(locale);
  }

  @Public()
  @RateLimit({ limit: 60, windowSeconds: 60 })
  @HttpCode(200)
  @Post('quote')
  async quote(@Body() dto: QuoteDto, @Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user: Principal | undefined) {
    return this.checkout.quote(await this.cartId(req, res, user), dto, user);
  }

  @Public()
  @RateLimit({ limit: 10, windowSeconds: 60 })
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Any unique string per checkout attempt; a retry with the same key returns the original order' })
  @Post()
  async place(
    @Body() dto: CheckoutDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @CurrentUser() user: Principal | undefined,
    @RequestLocale() locale: Locale,
    @Ctx() ctx: RequestContext,
  ) {
    const key = idempotencyKey && /^[\w.:-]{8,100}$/.test(idempotencyKey) ? idempotencyKey : undefined;
    return this.checkout.place(dto, user, await this.cartId(req, res, user), locale, ctx, key);
  }
}
