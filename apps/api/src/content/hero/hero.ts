import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { resolveLocalized, type HeroDiscountBadge, type HeroFeature, type Locale } from '@fonehaus/shared';
import { AuditService } from '../../audit/audit.service';
import { Ctx, Permissions, Public, RequestLocale } from '../../common/decorators';
import { AssetUrl } from '../../common/dto/asset-url.decorator';
import { LocalizedField } from '../../common/dto/localized.decorator';
import type { RequestContext } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { Prisma } from '@prisma/client';

const CACHE_KEY = 'content:hero-slides';

// ─── DTOs ──────────────────────────────────────────────────────────────────

class HeroFeatureInput {
  @ApiProperty({ example: 'battery', description: 'Icon key (anc, battery, bluetooth, gps, …) mapped to a Lucide icon on the storefront' })
  @IsString()
  @Matches(/^[a-z0-9-]{2,30}$/)
  icon!: string;

  @LocalizedField({ required: true, maxLength: 24 })
  label!: Record<string, string>;

  @LocalizedField({ maxLength: 40 })
  caption?: Record<string, string>;
}

class HeroBadgeInput {
  @ApiProperty({ example: '-30%' })
  @IsString()
  @MaxLength(12)
  value!: string;

  @LocalizedField({ required: true, maxLength: 20 })
  label!: Record<string, string>;

  @LocalizedField({ maxLength: 24 })
  caption?: Record<string, string>;
}

export class CreateHeroSlideDto {
  @LocalizedField({ maxLength: 40 })
  eyebrow?: Record<string, string>;

  @LocalizedField({ required: true, maxLength: 80 })
  headline!: Record<string, string>;

  @LocalizedField({ maxLength: 240 })
  description?: Record<string, string>;

  @ApiPropertyOptional({ type: [HeroFeatureInput], description: 'Up to 3 highlight specs' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => HeroFeatureInput)
  features?: HeroFeatureInput[];

  @LocalizedField({ maxLength: 30 })
  ctaLabel?: Record<string, string>;

  @ApiPropertyOptional({ description: 'Defaults to the linked product page' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Matches(/^(\/(?!\/)[^\s]*|https:\/\/[^\s]+)$/, { message: 'ctaUrl must be a site path (/store) or an https:// URL' })
  ctaUrl?: string;

  @ApiPropertyOptional({ type: HeroBadgeInput, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => HeroBadgeInput)
  discountBadge?: HeroBadgeInput | null;

  @LocalizedField({ maxLength: 40 })
  accentTagline?: Record<string, string>;

  @AssetUrl(true)
  imageUrl!: string;

  @AssetUrl()
  imageDarkUrl?: string;

  @AssetUrl()
  imageMobileUrl?: string;

  @LocalizedField({ maxLength: 160 })
  imageAlt?: Record<string, string>;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  productId?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  sortOrder?: number;

  @ApiPropertyOptional({ nullable: true, description: 'Show from this moment (ISO date); empty = immediately' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startsAt?: Date | null;

  @ApiPropertyOptional({ nullable: true, description: 'Hide after this moment; empty = no end' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endsAt?: Date | null;
}

export class UpdateHeroSlideDto extends PartialType(CreateHeroSlideDto) {}

class ReorderDto {
  @ApiProperty({ type: [String], description: 'Slide ids in the desired display order' })
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  ids!: string[];
}

class ToggleDto {
  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;
}

// ─── Service ───────────────────────────────────────────────────────────────

@Injectable()
export class HeroService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  /** Slides that are active and inside their schedule window, localized for the storefront. */
  async publicList(locale: Locale) {
    const rows = await this.redis.remember(CACHE_KEY, 60, async () => {
      const now = new Date();
      const slides = await this.prisma.heroSlide.findMany({
        where: { isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: { product: { select: { slug: true, status: true, deletedAt: true } } },
      });
      // Re-checked at read time below too, because the cached list can outlive a schedule boundary by up to 60s.
      return slides.map((s) => ({ ...s, product: s.product && s.product.status === 'ACTIVE' && !s.product.deletedAt ? { slug: s.product.slug } : null }));
    });

    const now = Date.now();
    return rows
      .filter((s) => (!s.startsAt || new Date(s.startsAt).getTime() <= now) && (!s.endsAt || new Date(s.endsAt).getTime() > now))
      .map((s) => {
        const features = (Array.isArray(s.features) ? (s.features as unknown as HeroFeature[]) : []).map((f) => ({
          icon: f.icon,
          label: resolveLocalized(f.label, locale),
          caption: resolveLocalized(f.caption, locale),
        }));
        const badge = s.discountBadge as unknown as HeroDiscountBadge | null;
        return {
          id: s.id,
          eyebrow: resolveLocalized(s.eyebrow, locale),
          headlineLines: resolveLocalized(s.headline, locale).split('\n').map((l) => l.trim()).filter(Boolean),
          description: resolveLocalized(s.description, locale),
          features,
          cta: { label: resolveLocalized(s.ctaLabel, locale), url: s.ctaUrl ?? (s.product ? `/product/${s.product.slug}` : '/store') },
          discountBadge: badge ? { value: badge.value, label: resolveLocalized(badge.label, locale), caption: resolveLocalized(badge.caption, locale) } : null,
          accentTagline: resolveLocalized(s.accentTagline, locale),
          image: { url: s.imageUrl, darkUrl: s.imageDarkUrl, mobileUrl: s.imageMobileUrl, alt: resolveLocalized(s.imageAlt, locale) },
        };
      });
  }

  adminList() {
    return this.prisma.heroSlide.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }

  async adminGet(id: string) {
    const row = await this.prisma.heroSlide.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Hero slide not found');
    return row;
  }

  async create(dto: CreateHeroSlideDto, ctx: RequestContext) {
    this.validate(dto);
    if (dto.productId) await this.assertProduct(dto.productId);
    const last = await this.prisma.heroSlide.aggregate({ _max: { sortOrder: true } });
    const slide = await this.prisma.heroSlide.create({ data: this.data(dto, dto.sortOrder ?? (last._max.sortOrder ?? -1) + 1) as Prisma.HeroSlideUncheckedCreateInput });
    await this.changed(ctx, 'hero_slide.create', slide.id, `Created hero slide "${dto.headline.en?.replace('\n', ' ')}"`, undefined, { isActive: slide.isActive });
    return slide;
  }

  async update(id: string, dto: UpdateHeroSlideDto, ctx: RequestContext) {
    const before = await this.adminGet(id);
    this.validate({ startsAt: dto.startsAt === undefined ? before.startsAt : dto.startsAt, endsAt: dto.endsAt === undefined ? before.endsAt : dto.endsAt, features: dto.features });
    if (dto.productId) await this.assertProduct(dto.productId);
    const slide = await this.prisma.heroSlide.update({ where: { id }, data: this.data(dto) });
    await this.changed(ctx, 'hero_slide.update', id, `Updated hero slide ${id}`, { isActive: before.isActive, sortOrder: before.sortOrder }, { isActive: slide.isActive, sortOrder: slide.sortOrder });
    return slide;
  }

  async setActive(id: string, isActive: boolean, ctx: RequestContext) {
    const before = await this.adminGet(id);
    const slide = await this.prisma.heroSlide.update({ where: { id }, data: { isActive } });
    await this.changed(ctx, isActive ? 'hero_slide.activate' : 'hero_slide.deactivate', id, `${isActive ? 'Activated' : 'Deactivated'} hero slide ${id}`, { isActive: before.isActive }, { isActive });
    return slide;
  }

  async reorder(ids: string[], ctx: RequestContext) {
    const existing = await this.prisma.heroSlide.findMany({ select: { id: true } });
    const known = new Set(existing.map((s) => s.id));
    if (new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) throw new BadRequestException('ids must be unique, existing slide ids');
    await this.prisma.$transaction(ids.map((id, index) => this.prisma.heroSlide.update({ where: { id }, data: { sortOrder: index } })));
    await this.changed(ctx, 'hero_slide.reorder', null, 'Reordered hero slides', undefined, { order: ids });
    return this.adminList();
  }

  async remove(id: string, ctx: RequestContext): Promise<void> {
    const slide = await this.adminGet(id);
    await this.prisma.heroSlide.delete({ where: { id } });
    await this.changed(ctx, 'hero_slide.delete', id, `Deleted hero slide ${id}`, { headline: slide.headline }, undefined);
  }

  private async changed(ctx: RequestContext, action: string, id: string | null, summary: string, before?: unknown, after?: unknown) {
    await this.redis.del(CACHE_KEY).catch(() => undefined);
    await this.audit.record(ctx, { action, entityType: 'HeroSlide', entityId: id, summary, before, after });
  }

  private validate(dto: { startsAt?: Date | null; endsAt?: Date | null; features?: unknown[] }) {
    if (dto.startsAt && dto.endsAt && dto.endsAt <= dto.startsAt) throw new BadRequestException('endsAt must be after startsAt');
    if (dto.features && dto.features.length > 3) throw new BadRequestException('A slide can show at most 3 features');
  }

  private async assertProduct(productId: string) {
    const p = await this.prisma.product.findFirst({ where: { id: productId, deletedAt: null }, select: { id: true } });
    if (!p) throw new BadRequestException('Linked product does not exist');
  }

  private data(dto: UpdateHeroSlideDto, sortOrder?: number) {
    return {
      eyebrow: dto.eyebrow,
      headline: dto.headline,
      description: dto.description,
      features: dto.features as unknown as Prisma.InputJsonValue,
      ctaLabel: dto.ctaLabel,
      ctaUrl: dto.ctaUrl,
      discountBadge: dto.discountBadge === null ? Prisma.JsonNull : (dto.discountBadge as unknown as Prisma.InputJsonValue),
      accentTagline: dto.accentTagline,
      imageUrl: dto.imageUrl,
      imageDarkUrl: dto.imageDarkUrl,
      imageMobileUrl: dto.imageMobileUrl,
      imageAlt: dto.imageAlt,
      productId: dto.productId,
      isActive: dto.isActive,
      sortOrder: sortOrder ?? dto.sortOrder,
      startsAt: dto.startsAt,
      endsAt: dto.endsAt,
    };
  }
}

// ─── Controllers ───────────────────────────────────────────────────────────

@ApiTags('Storefront · Hero slider')
@Controller('hero-slides')
export class PublicHeroController {
  constructor(private readonly hero: HeroService) {}

  @Public()
  @Get()
  list(@RequestLocale() locale: Locale) {
    return this.hero.publicList(locale);
  }
}

@ApiTags('Admin · Hero slider')
@ApiBearerAuth()
@Controller('admin/hero-slides')
export class AdminHeroController {
  constructor(private readonly hero: HeroService) {}

  @Get()
  @Permissions('hero_slides:read')
  list() {
    return this.hero.adminList();
  }

  @Put('order')
  @Permissions('hero_slides:update')
  reorder(@Body() dto: ReorderDto, @Ctx() ctx: RequestContext) {
    return this.hero.reorder(dto.ids, ctx);
  }

  @Get(':id')
  @Permissions('hero_slides:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.hero.adminGet(id);
  }

  @Post()
  @Permissions('hero_slides:create')
  create(@Body() dto: CreateHeroSlideDto, @Ctx() ctx: RequestContext) {
    return this.hero.create(dto, ctx);
  }

  @Patch(':id')
  @Permissions('hero_slides:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateHeroSlideDto, @Ctx() ctx: RequestContext) {
    return this.hero.update(id, dto, ctx);
  }

  @Patch(':id/active')
  @Permissions('hero_slides:update')
  setActive(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ToggleDto, @Ctx() ctx: RequestContext) {
    return this.hero.setActive(id, dto.isActive, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('hero_slides:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.hero.remove(id, ctx);
  }
}
