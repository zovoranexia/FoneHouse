import { Body, Controller, ConflictException, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags, ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { resolveLocalized, type Locale } from '@fonehaus/shared';
import { AuditService } from '../../audit/audit.service';
import { Ctx, Permissions, Public, RequestLocale } from '../../common/decorators';
import { AssetUrl } from '../../common/dto/asset-url.decorator';
import { LocalizedField } from '../../common/dto/localized.decorator';
import type { RequestContext } from '../../common/types';
import { uniqueSlug } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';
import { SLUG_RULE } from '../categories/categories.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateBrandDto {
  @ApiProperty({ example: 'Auralis' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(SLUG_RULE, { message: 'slug may only contain lowercase letters, numbers and hyphens' })
  slug?: string;

  @AssetUrl()
  logoUrl?: string;

  @LocalizedField({ maxLength: 500 })
  description?: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(300)
  website?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBrandDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(SLUG_RULE, { message: 'slug may only contain lowercase letters, numbers and hyphens' })
  slug?: string;

  @AssetUrl()
  logoUrl?: string;

  @LocalizedField({ maxLength: 500 })
  description?: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(300)
  website?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@Injectable()
export class BrandsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async publicList(locale: Locale) {
    const rows = await this.prisma.brand.findMany({
      where: { isActive: true, deletedAt: null, products: { some: { status: 'ACTIVE', deletedAt: null } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((b) => ({ id: b.id, slug: b.slug, name: b.name, logoUrl: b.logoUrl, description: resolveLocalized(b.description, locale), website: b.website }));
  }

  adminList() {
    return this.prisma.brand.findMany({
      where: { deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: { where: { deletedAt: null } } } } },
    });
  }

  async adminGet(id: string) {
    const row = await this.prisma.brand.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new NotFoundException('Brand not found');
    return row;
  }

  async create(dto: CreateBrandDto, ctx: RequestContext) {
    const slug = dto.slug ?? (await uniqueSlug(dto.name, async (s) => !!(await this.prisma.brand.findUnique({ where: { slug: s }, select: { id: true } }))));
    const brand = await this.prisma.brand.create({
      data: { slug, name: dto.name, logoUrl: dto.logoUrl, description: dto.description, website: dto.website, sortOrder: dto.sortOrder ?? 0, isActive: dto.isActive ?? true },
    });
    await this.audit.record(ctx, { action: 'brand.create', entityType: 'Brand', entityId: brand.id, summary: `Created brand ${brand.name}`, after: { name: brand.name, slug } });
    return brand;
  }

  async update(id: string, dto: UpdateBrandDto, ctx: RequestContext) {
    const before = await this.adminGet(id);
    const after = await this.prisma.brand.update({ where: { id }, data: dto });
    await this.audit.record(ctx, { action: 'brand.update', entityType: 'Brand', entityId: id, summary: `Updated brand ${after.name}`, before: { name: before.name, slug: before.slug, isActive: before.isActive }, after: { name: after.name, slug: after.slug, isActive: after.isActive } });
    return after;
  }

  async remove(id: string, ctx: RequestContext): Promise<void> {
    const brand = await this.adminGet(id);
    const products = await this.prisma.product.count({ where: { brandId: id, deletedAt: null } });
    if (products > 0) throw new ConflictException(`${products} product(s) use this brand — reassign them first`);
    await this.prisma.brand.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, slug: `${brand.slug}--deleted-${Date.now()}` } });
    await this.audit.record(ctx, { action: 'brand.delete', entityType: 'Brand', entityId: id, summary: `Deleted brand ${brand.name}` });
  }
}

@ApiTags('Storefront · Brands')
@Controller('brands')
export class PublicBrandsController {
  constructor(private readonly brands: BrandsService) {}

  @Public()
  @Get()
  list(@RequestLocale() locale: Locale) {
    return this.brands.publicList(locale);
  }
}

@ApiTags('Admin · Brands')
@ApiBearerAuth()
@Controller('admin/brands')
export class AdminBrandsController {
  constructor(private readonly brands: BrandsService) {}

  @Get()
  @Permissions('brands:read')
  list() {
    return this.brands.adminList();
  }

  @Get(':id')
  @Permissions('brands:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.brands.adminGet(id);
  }

  @Post()
  @Permissions('brands:create')
  create(@Body() dto: CreateBrandDto, @Ctx() ctx: RequestContext) {
    return this.brands.create(dto, ctx);
  }

  @Patch(':id')
  @Permissions('brands:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBrandDto, @Ctx() ctx: RequestContext) {
    return this.brands.update(id, dto, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('brands:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.brands.remove(id, ctx);
  }
}
