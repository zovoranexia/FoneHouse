import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DISCOUNT_TYPES, hasPermission, resolveLocalized, type Locale } from '@fonehaus/shared';
import { AuditService } from '../../audit/audit.service';
import { SLUG_RULE } from '../../catalog/categories/categories.dto';
import { PricingService } from '../../catalog/pricing.service';
import { ProductsPublicService } from '../../catalog/products/products-public.service';
import { Ctx, Permissions, Public, RequestLocale } from '../../common/decorators';
import { AssetUrl } from '../../common/dto/asset-url.decorator';
import { LocalizedField } from '../../common/dto/localized.decorator';
import type { RequestContext } from '../../common/types';
import { uniqueSlug } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';

// ─── DTOs ──────────────────────────────────────────────────────────────────

export class FlashSaleProductInput {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty({ enum: DISCOUNT_TYPES })
  @IsIn(DISCOUNT_TYPES as readonly string[])
  discountType!: (typeof DISCOUNT_TYPES)[number];

  @ApiProperty({ example: 30, description: 'Percent (0–100] or fixed USD amount off every variant price' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100_000)
  discountValue!: number;

  @ApiPropertyOptional({ nullable: true, description: 'Max units sold at the flash price' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  stockLimit?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  perCustomerLimit?: number | null;
}

export class CreateFlashSaleDto {
  @LocalizedField({ required: true, maxLength: 60 })
  title!: Record<string, string>;

  @LocalizedField({ maxLength: 120 })
  subtitle?: Record<string, string>;

  @LocalizedField({ maxLength: 40 })
  discountLabel?: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(SLUG_RULE)
  slug?: string;

  @ApiPropertyOptional({ default: '/deals' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Matches(/^(\/(?!\/)[^\s]*|https:\/\/[^\s]+)$/, { message: 'ctaUrl must be a site path or an https:// URL' })
  ctaUrl?: string;

  @AssetUrl()
  bannerImageUrl?: string;

  @ApiProperty({ description: 'ISO date-time' })
  @Type(() => Date)
  @IsDate()
  startsAt!: Date;

  @ApiProperty({ description: 'ISO date-time; the storefront countdown targets this moment' })
  @Type(() => Date)
  @IsDate()
  endsAt!: Date;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ type: [FlashSaleProductInput], description: 'Changing the product/discount list also requires flash_sales:create' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => FlashSaleProductInput)
  products?: FlashSaleProductInput[];
}

export class UpdateFlashSaleDto extends PartialType(CreateFlashSaleDto) {}

// ─── Service ───────────────────────────────────────────────────────────────

@Injectable()
export class FlashSalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly products: ProductsPublicService,
    private readonly audit: AuditService,
  ) {}

  /** The running sale that ends soonest, with its products (cards already carry the flash price). */
  async publicActive(locale: Locale) {
    const now = new Date();
    const sale = await this.prisma.flashSale.findFirst({
      where: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } },
      orderBy: { endsAt: 'asc' },
      include: { products: { orderBy: { sortOrder: 'asc' } } },
    });
    // serverTime lets the client correct for a wrong device clock when rendering the countdown.
    if (!sale) return { sale: null, serverTime: now.toISOString() };

    const cards = await this.products.cardsByIds(sale.products.map((p) => p.productId), locale);
    const limits = new Map(sale.products.map((p) => [p.productId, p]));
    return {
      serverTime: now.toISOString(),
      sale: {
        id: sale.id,
        slug: sale.slug,
        title: resolveLocalized(sale.title, locale),
        subtitle: resolveLocalized(sale.subtitle, locale),
        discountLabel: resolveLocalized(sale.discountLabel, locale),
        ctaUrl: sale.ctaUrl,
        bannerImageUrl: sale.bannerImageUrl,
        startsAt: sale.startsAt,
        endsAt: sale.endsAt,
        products: cards.map((c) => {
          const l = limits.get(c.id);
          return { ...c, flashStock: l?.stockLimit != null ? { limit: l.stockLimit, sold: l.soldCount } : null };
        }),
      },
    };
  }

  adminList() {
    return this.prisma.flashSale.findMany({ orderBy: { startsAt: 'desc' }, include: { _count: { select: { products: true } } } });
  }

  async adminGet(id: string) {
    const sale = await this.prisma.flashSale.findUnique({
      where: { id },
      include: { products: { orderBy: { sortOrder: 'asc' }, include: { product: { select: { id: true, slug: true, name: true, minPrice: true } } } } },
    });
    if (!sale) throw new NotFoundException('Flash sale not found');
    return sale;
  }

  async create(dto: CreateFlashSaleDto, ctx: RequestContext) {
    this.assertWindow(dto.startsAt, dto.endsAt);
    if (dto.products) await this.assertProducts(dto.products);
    const slug = dto.slug ?? (await uniqueSlug(dto.title.en!, async (s) => !!(await this.prisma.flashSale.findUnique({ where: { slug: s }, select: { id: true } }))));

    const sale = await this.prisma.flashSale.create({
      data: {
        slug,
        title: dto.title,
        subtitle: dto.subtitle,
        discountLabel: dto.discountLabel,
        ctaUrl: dto.ctaUrl ?? '/deals',
        bannerImageUrl: dto.bannerImageUrl,
        startsAt: dto.startsAt,
        endsAt: dto.endsAt,
        isActive: dto.isActive ?? true,
        products: { create: (dto.products ?? []).map((p, i) => ({ ...p, sortOrder: i })) },
      },
    });
    await this.pricing.invalidate();
    await this.audit.record(ctx, { action: 'flash_sale.create', entityType: 'FlashSale', entityId: sale.id, summary: `Created flash sale ${slug}`, after: { startsAt: dto.startsAt, endsAt: dto.endsAt, products: dto.products?.length ?? 0 } });
    return this.adminGet(sale.id);
  }

  async update(id: string, dto: UpdateFlashSaleDto, ctx: RequestContext) {
    const before = await this.adminGet(id);
    this.assertWindow(dto.startsAt ?? before.startsAt, dto.endsAt ?? before.endsAt);

    // Content editors may change banner text/images; changing what is discounted (and by how much) is a manager action.
    if (dto.products && !(ctx.actor && hasPermission(ctx.actor.permissions, 'flash_sales:create'))) {
      throw new ForbiddenException('Changing the discounted products requires the flash_sales:create permission');
    }
    if (dto.products) await this.assertProducts(dto.products);
    if (dto.slug && dto.slug !== before.slug && (await this.prisma.flashSale.findUnique({ where: { slug: dto.slug }, select: { id: true } }))) {
      throw new BadRequestException(`The slug "${dto.slug}" is already used`);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.flashSale.update({
        where: { id },
        data: {
          slug: dto.slug,
          title: dto.title,
          subtitle: dto.subtitle,
          discountLabel: dto.discountLabel,
          ctaUrl: dto.ctaUrl,
          bannerImageUrl: dto.bannerImageUrl,
          startsAt: dto.startsAt,
          endsAt: dto.endsAt,
          isActive: dto.isActive,
        },
      });
      if (dto.products) {
        // Replace the list but keep soldCount for products that stay, so limits are not reset by an edit.
        const wanted = new Set(dto.products.map((p) => p.productId));
        await tx.flashSaleProduct.deleteMany({ where: { flashSaleId: id, productId: { notIn: [...wanted] } } });
        for (const [i, p] of dto.products.entries()) {
          const data = { discountType: p.discountType, discountValue: p.discountValue, stockLimit: p.stockLimit ?? null, perCustomerLimit: p.perCustomerLimit ?? null, sortOrder: i };
          await tx.flashSaleProduct.upsert({ where: { flashSaleId_productId: { flashSaleId: id, productId: p.productId } }, create: { flashSaleId: id, productId: p.productId, ...data }, update: data });
        }
      }
    });
    await this.pricing.invalidate();

    const after = await this.adminGet(id);
    await this.audit.record(ctx, {
      action: 'flash_sale.update',
      entityType: 'FlashSale',
      entityId: id,
      summary: `Updated flash sale ${after.slug}`,
      before: { isActive: before.isActive, startsAt: before.startsAt, endsAt: before.endsAt, products: before.products.map((p) => ({ productId: p.productId, type: p.discountType, value: Number(p.discountValue) })) },
      after: { isActive: after.isActive, startsAt: after.startsAt, endsAt: after.endsAt, products: after.products.map((p) => ({ productId: p.productId, type: p.discountType, value: Number(p.discountValue) })) },
    });
    return after;
  }

  async remove(id: string, ctx: RequestContext): Promise<void> {
    const sale = await this.adminGet(id);
    await this.prisma.flashSale.delete({ where: { id } });
    await this.pricing.invalidate();
    await this.audit.record(ctx, { action: 'flash_sale.delete', entityType: 'FlashSale', entityId: id, summary: `Deleted flash sale ${sale.slug}` });
  }

  private assertWindow(start: Date, end: Date): void {
    if (end <= start) throw new BadRequestException('endsAt must be after startsAt');
  }

  private async assertProducts(items: FlashSaleProductInput[]): Promise<void> {
    const ids = items.map((i) => i.productId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('A product can only appear once in a flash sale');
    for (const i of items) {
      if (i.discountType === 'PERCENTAGE' && i.discountValue > 100) throw new BadRequestException('A percentage discount cannot exceed 100');
    }
    const found = await this.prisma.product.count({ where: { id: { in: ids }, deletedAt: null } });
    if (found !== ids.length) throw new BadRequestException('One or more products do not exist');
  }
}

// ─── Controllers ───────────────────────────────────────────────────────────

@ApiTags('Storefront · Flash sale')
@Controller('flash-sales')
export class PublicFlashSalesController {
  constructor(private readonly sales: FlashSalesService) {}

  @Public()
  @Get('active')
  active(@RequestLocale() locale: Locale) {
    return this.sales.publicActive(locale);
  }
}

@ApiTags('Admin · Flash sales')
@ApiBearerAuth()
@Controller('admin/flash-sales')
export class AdminFlashSalesController {
  constructor(private readonly sales: FlashSalesService) {}

  @Get()
  @Permissions('flash_sales:read')
  list() {
    return this.sales.adminList();
  }

  @Get(':id')
  @Permissions('flash_sales:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.sales.adminGet(id);
  }

  @Post()
  @Permissions('flash_sales:create')
  create(@Body() dto: CreateFlashSaleDto, @Ctx() ctx: RequestContext) {
    return this.sales.create(dto, ctx);
  }

  @Patch(':id')
  @Permissions('flash_sales:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFlashSaleDto, @Ctx() ctx: RequestContext) {
    return this.sales.update(id, dto, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('flash_sales:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.sales.remove(id, ctx);
  }
}
