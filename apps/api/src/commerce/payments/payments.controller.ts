import { Body, Controller, Get, Headers, NotFoundException, HttpCode, Param, ParseEnumPipe, Post, Put, Req, type RawBodyRequest } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { PaymentMethod } from '@prisma/client';
import { Ctx, CurrentUser, Permissions, Public, RateLimit, SkipRateLimit } from '../../common/decorators';
import type { Principal, RequestContext } from '../../common/types';
import { PaymentConfigService } from './payment-config.service';
import { UpdatePaymentMethodDto } from './payment-methods.dto';
import { PaymentsService } from './payments.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class PayPalCreateDto {
  @ApiProperty({ example: 'VNV-261124-7K2QX' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(/^VNV-\d{6}-[A-Z0-9]{5}$/)
  orderNumber!: string;

  @ApiPropertyOptional({ description: 'E-mail or phone used at checkout (not needed for the signed-in owner)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(254)
  contact?: string;
}

class PayPalCaptureDto extends PayPalCreateDto {
  @ApiProperty({ description: 'The PayPal order id returned by /payments/paypal/create and approved by the customer' })
  @IsString()
  @MinLength(5)
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9-]+$/)
  paypalOrderId!: string;
}

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Public()
  @RateLimit({ limit: 20, windowSeconds: 60, bodyKey: 'orderNumber' })
  @HttpCode(200)
  @Post('paypal/create')
  paypalCreate(@Body() dto: PayPalCreateDto, @CurrentUser() user: Principal | undefined) {
    return this.payments.paypalCreate(dto.orderNumber, dto.contact, user);
  }

  @Public()
  @RateLimit({ limit: 20, windowSeconds: 60, bodyKey: 'orderNumber' })
  @HttpCode(200)
  @Post('paypal/capture')
  paypalCapture(@Body() dto: PayPalCaptureDto, @CurrentUser() user: Principal | undefined) {
    return this.payments.paypalCapture(dto.orderNumber, dto.contact, user, dto.paypalOrderId);
  }

  /** PayPal calls this; authenticity is verified with PayPal's signature-verification API, not with a login. */
  @Public()
  @SkipRateLimit()
  @HttpCode(200)
  @Post('webhooks/paypal')
  paypalWebhook(@Headers() headers: Record<string, string | string[] | undefined>, @Req() req: RawBodyRequest<Request>) {
    return this.payments.paypalWebhook(headers, req.rawBody);
  }

  /** Signed callback for T-Pay / Mosan API mode — see PaymentsService.walletWebhook for the contract. */
  @Public()
  @SkipRateLimit()
  @HttpCode(200)
  @Post('webhooks/:provider')
  wallet(@Param('provider') provider: string, @Headers() headers: Record<string, string | string[] | undefined>, @Req() req: RawBodyRequest<Request>) {
    const method = provider.toUpperCase();
    if (method !== 'TPAY' && method !== 'MOSAN') throw new NotFoundException('Unknown provider');
    return this.payments.walletWebhook(method, headers, req.rawBody);
  }
}

@ApiTags('Admin · Payment methods')
@ApiBearerAuth()
@Controller('admin/payment-methods')
export class AdminPaymentMethodsController {
  constructor(private readonly config: PaymentConfigService) {}

  @Get()
  @Permissions('settings:manage_payments')
  list() {
    return this.config.adminList();
  }

  @Put(':method')
  @Permissions('settings:manage_payments')
  update(@Param('method', new ParseEnumPipe(PaymentMethod)) method: PaymentMethod, @Body() dto: UpdatePaymentMethodDto, @Ctx() ctx: RequestContext) {
    return this.config.update(method, dto, ctx);
  }
}
