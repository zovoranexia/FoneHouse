import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { Locale } from '@fonehaus/shared';
import { Ctx, CurrentUser, Permissions, Public, RateLimit, RequestLocale } from '../../common/decorators';
import type { Principal, RequestContext } from '../../common/types';
import { DocumentsService } from './documents.service';
import { OrderLifecycleService } from './order-lifecycle.service';
import { OrderViewService, DETAIL_INCLUDE } from './order-view.service';
import {
  AdminOrderListQuery,
  CancelOrderDto,
  CashPaymentDto,
  CustomerOrderListQuery,
  FulfillmentDto,
  InternalNoteDto,
  PaymentProofBody,
  RejectPaymentDto,
  StaffCancelDto,
  TrackOrderDto,
} from './orders.dto';
import { OrdersService } from './orders.service';
import { PrismaService } from '../../prisma/prisma.service';

// ─── public: tracking, receipts, documents ──────────────────────────────────

@ApiTags('Storefront · Orders')
@Controller('orders')
export class PublicOrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** POST (not GET) so the e-mail/phone never appears in URLs, logs or browser history. */
  @Public()
  @RateLimit({ limit: 15, windowSeconds: 60, bodyKey: 'orderNumber' })
  @HttpCode(200)
  @Post('track')
  track(@Body() dto: TrackOrderDto, @CurrentUser() user: Principal | undefined, @RequestLocale() locale: Locale) {
    return this.orders.track(dto.orderNumber, dto.contact, user, locale);
  }

  @Public()
  @RateLimit({ limit: 10, windowSeconds: 60 })
  @HttpCode(200)
  @Post(':orderNumber/payment-proof')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'reference'],
      properties: { file: { type: 'string', format: 'binary' }, reference: { type: 'string' }, payerName: { type: 'string' }, contact: { type: 'string' } },
    },
  })
  submitProof(
    @Param('orderNumber') orderNumber: string,
    @Body() body: PaymentProofBody,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: Principal | undefined,
    @RequestLocale() locale: Locale,
  ) {
    return this.orders.submitProof(orderNumber, body, file, user, locale);
  }
}

@ApiTags('Storefront · Orders')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  /** Printable slip / receipt, opened from a signed link returned by the order endpoints. */
  @Public()
  @RateLimit({ limit: 30, windowSeconds: 60 })
  @Get(':token')
  async open(@Param('token') token: string, @Res() res: Response): Promise<void> {
    const html = await this.documents.renderByToken(token);
    res
      .status(200)
      .set({
        'Content-Type': 'text/html; charset=utf-8',
        // The page is fully escaped static HTML; allow only its own inline styles and the print button.
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      })
      .send(html);
  }
}

// ─── signed-in customer ─────────────────────────────────────────────────────

@ApiTags('Account · Orders')
@ApiBearerAuth()
@Controller('account/orders')
export class AccountOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Query() query: CustomerOrderListQuery, @CurrentUser() user: Principal, @RequestLocale() locale: Locale) {
    return this.orders.accountList(user.id, query, locale);
  }

  @Get(':orderNumber')
  get(@Param('orderNumber') orderNumber: string, @CurrentUser() user: Principal, @RequestLocale() locale: Locale) {
    return this.orders.track(orderNumber, undefined, user, locale);
  }

  @HttpCode(200)
  @Post(':orderNumber/cancel')
  cancel(@Param('orderNumber') orderNumber: string, @Body() dto: CancelOrderDto, @CurrentUser() user: Principal, @RequestLocale() locale: Locale) {
    return this.orders.accountCancel(orderNumber, user, dto.reason, locale);
  }
}

// ─── backoffice ─────────────────────────────────────────────────────────────

@ApiTags('Admin · Orders')
@ApiBearerAuth()
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly view: OrderViewService,
    private readonly prisma: PrismaService,
  ) {}

  private async detail(id: string) {
    return this.view.admin(await this.prisma.order.findUniqueOrThrow({ where: { id }, include: DETAIL_INCLUDE }));
  }

  @Get()
  @Permissions('orders:read')
  list(@Query() query: AdminOrderListQuery) {
    return this.orders.adminList(query);
  }

  @HttpCode(200)
  @Post('maintenance/expire')
  @Permissions('orders:cancel')
  expireNow(@Ctx() ctx: RequestContext) {
    return this.orders.expireNow(ctx);
  }

  @Get(':id')
  @Permissions('orders:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.adminGet(id);
  }

  @Get(':id/documents')
  @Permissions('orders:read')
  documents(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.adminDocuments(id);
  }

  @Patch(':id')
  @Permissions('orders:update_status')
  note(@Param('id', ParseUUIDPipe) id: string, @Body() dto: InternalNoteDto, @Ctx() ctx: RequestContext) {
    return this.orders.setInternalNote(id, dto.internalNote ?? null, ctx);
  }

  @Get(':id/payments/:paymentId/proof')
  @Permissions('orders:view_payment_proof')
  async proof(@Param('id', ParseUUIDPipe) id: string, @Param('paymentId', ParseUUIDPipe) paymentId: string, @Ctx() ctx: RequestContext, @Res() res: Response): Promise<void> {
    const { buffer, mimeType, fileName } = await this.orders.readProof(id, paymentId, ctx);
    res
      .status(200)
      .set({
        'Content-Type': mimeType,
        'Content-Length': String(buffer.length),
        'Content-Disposition': `inline; filename="${fileName.replace(/[^\w.\- ]+/g, '_')}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      })
      .end(buffer);
  }

  @HttpCode(200)
  @Post(':id/payments/:paymentId/approve')
  @Permissions('orders:approve_payment')
  async approve(@Param('id', ParseUUIDPipe) id: string, @Param('paymentId', ParseUUIDPipe) paymentId: string, @CurrentUser() user: Principal, @Ctx() ctx: RequestContext) {
    await this.lifecycle.approvePayment(id, paymentId, { type: 'STAFF', id: user.id }, ctx);
    return this.detail(id);
  }

  @HttpCode(200)
  @Post(':id/payments/:paymentId/reject')
  @Permissions('orders:reject_payment')
  async reject(@Param('id', ParseUUIDPipe) id: string, @Param('paymentId', ParseUUIDPipe) paymentId: string, @Body() dto: RejectPaymentDto, @CurrentUser() user: Principal, @Ctx() ctx: RequestContext) {
    await this.lifecycle.rejectPayment(id, paymentId, dto.reason, { type: 'STAFF', id: user.id }, ctx);
    return this.detail(id);
  }

  @HttpCode(200)
  @Post(':id/cash-payment')
  @Permissions('orders:mark_cash_paid')
  async cash(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CashPaymentDto, @CurrentUser() user: Principal, @Ctx() ctx: RequestContext) {
    await this.lifecycle.markCashPaid(id, dto, { type: 'STAFF', id: user.id }, ctx);
    return this.detail(id);
  }

  @HttpCode(200)
  @Post(':id/fulfillment')
  @Permissions('orders:update_fulfillment')
  async fulfil(@Param('id', ParseUUIDPipe) id: string, @Body() dto: FulfillmentDto, @CurrentUser() user: Principal, @Ctx() ctx: RequestContext) {
    await this.lifecycle.fulfil(id, dto.status, dto, { type: 'STAFF', id: user.id }, ctx);
    return this.detail(id);
  }

  @HttpCode(200)
  @Post(':id/cancel')
  @Permissions('orders:cancel')
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffCancelDto, @CurrentUser() user: Principal, @Ctx() ctx: RequestContext) {
    await this.lifecycle.cancel(id, dto.reason, { type: 'STAFF', id: user.id }, ctx);
    return this.detail(id);
  }
}
