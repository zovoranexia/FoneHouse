import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import type { Request, Response } from 'express';
import type { Locale } from '@fonehaus/shared';
import { CurrentUser, Public, RateLimit, RequestLocale } from '../../common/decorators';
import type { Principal } from '../../common/types';
import { AppConfig } from '../../config/app-config';
import { CartService, MAX_LINE_QTY, type CartRef } from './cart.service';

export const CART_COOKIE = 'fonehaus_cart';

class AddItemDto {
  @ApiProperty()
  @IsUUID()
  variantId!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_LINE_QTY, default: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_LINE_QTY)
  quantity!: number;
}

class SetQuantityDto {
  @ApiProperty({ minimum: 0, maximum: MAX_LINE_QTY, description: '0 removes the line' })
  @IsInt()
  @Min(0)
  @Max(MAX_LINE_QTY)
  quantity!: number;
}

class CouponDto {
  @ApiProperty({ example: 'WELCOME10' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Z0-9_-]+$/)
  code!: string;
}

/**
 * Shopping cart. Signed-in customers have one cart tied to their account; guests get an HttpOnly cookie
 * (`fonehaus_cart`) the first time they add something, and that cart is merged into their account when they sign in.
 */
@ApiTags('Storefront · Cart')
@Controller('cart')
export class CartController {
  constructor(
    private readonly cart: CartService,
    private readonly config: AppConfig,
  ) {}

  private async ref(req: Request, res: Response, principal: Principal | undefined, create: boolean): Promise<CartRef> {
    const ref = await this.cart.resolve(principal, req.cookies?.[CART_COOKIE] as string | undefined, create);
    if (ref.newGuestToken) {
      res.cookie(CART_COOKIE, ref.newGuestToken, { httpOnly: true, secure: this.config.isProd, sameSite: 'lax', path: '/api', domain: this.config.cookieDomain, maxAge: 30 * 86_400_000 });
    } else if (ref.clearGuestCookie) {
      res.clearCookie(CART_COOKIE, { path: '/api', domain: this.config.cookieDomain });
    }
    return ref;
  }

  @Public()
  @Get()
  async get(@Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user: Principal | undefined, @RequestLocale() locale: Locale) {
    const { cartId } = await this.ref(req, res, user, false);
    return this.cart.view(cartId, locale, user);
  }

  @Public()
  @RateLimit({ limit: 120, windowSeconds: 60 })
  @Post('items')
  async add(@Body() dto: AddItemDto, @Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user: Principal | undefined, @RequestLocale() locale: Locale) {
    const { cartId } = await this.ref(req, res, user, true);
    await this.cart.addItem(cartId!, dto.variantId, dto.quantity);
    return this.cart.view(cartId, locale, user);
  }

  @Public()
  @Patch('items/:variantId')
  async setQuantity(@Param('variantId', ParseUUIDPipe) variantId: string, @Body() dto: SetQuantityDto, @Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user: Principal | undefined, @RequestLocale() locale: Locale) {
    const { cartId } = await this.ref(req, res, user, false);
    if (cartId) await this.cart.setQuantity(cartId, variantId, dto.quantity);
    return this.cart.view(cartId, locale, user);
  }

  @Public()
  @Delete('items/:variantId')
  async remove(@Param('variantId', ParseUUIDPipe) variantId: string, @Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user: Principal | undefined, @RequestLocale() locale: Locale) {
    const { cartId } = await this.ref(req, res, user, false);
    if (cartId) await this.cart.removeItem(cartId, variantId);
    return this.cart.view(cartId, locale, user);
  }

  @Public()
  @HttpCode(204)
  @Delete()
  async clear(@Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user: Principal | undefined): Promise<void> {
    const { cartId } = await this.ref(req, res, user, false);
    if (cartId) await this.cart.clear(cartId);
  }

  @Public()
  @RateLimit({ limit: 20, windowSeconds: 60 })
  @Post('coupon')
  async applyCoupon(@Body() dto: CouponDto, @Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user: Principal | undefined, @RequestLocale() locale: Locale) {
    const { cartId } = await this.ref(req, res, user, false);
    if (!cartId) throw new BadRequestException('Your cart is empty');
    await this.cart.applyCoupon(cartId, dto.code, user);
    return this.cart.view(cartId, locale, user);
  }

  @Public()
  @Delete('coupon')
  async removeCoupon(@Req() req: Request, @Res({ passthrough: true }) res: Response, @CurrentUser() user: Principal | undefined, @RequestLocale() locale: Locale) {
    const { cartId } = await this.ref(req, res, user, false);
    if (cartId) await this.cart.removeCoupon(cartId);
    return this.cart.view(cartId, locale, user);
  }
}
