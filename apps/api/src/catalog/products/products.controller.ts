import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, DefaultValuePipe } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Locale } from '@fonehaus/shared';
import { Ctx, Permissions, Public, RateLimit, RequestLocale } from '../../common/decorators';
import type { RequestContext } from '../../common/types';
import { InventoryService } from './inventory.service';
import { ProductsAdminService } from './products-admin.service';
import { ProductsPublicService } from './products-public.service';
import {
  AdjustStockDto,
  AdminProductListQuery,
  CreateProductDto,
  InventoryListQuery,
  ProductListQuery,
  ProductTranslationsDto,
  SuggestQuery,
  UpdateProductDto,
} from './products.dto';

@ApiTags('Storefront · Products')
@Controller('products')
export class PublicProductsController {
  constructor(private readonly products: ProductsPublicService) {}

  @Public()
  @Get()
  list(@Query() query: ProductListQuery, @RequestLocale() locale: Locale) {
    return this.products.list(query, locale);
  }

  // Declared before ":slug" so "suggest" is not captured as a slug.
  @Public()
  @RateLimit({ limit: 90, windowSeconds: 60 })
  @Get('suggest')
  suggest(@Query() query: SuggestQuery, @RequestLocale() locale: Locale) {
    return this.products.suggest(query.q, locale);
  }

  @Public()
  @Get(':slug')
  get(@Param('slug') slug: string, @RequestLocale() locale: Locale) {
    return this.products.bySlug(slug, locale);
  }
}

@ApiTags('Admin · Products')
@ApiBearerAuth()
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly products: ProductsAdminService) {}

  @Get()
  @Permissions('products:read')
  list(@Query() query: AdminProductListQuery) {
    return this.products.list(query);
  }

  @Get(':id')
  @Permissions('products:read')
  get(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.products.get(id, ctx);
  }

  @Post()
  @Permissions('products:create')
  create(@Body() dto: CreateProductDto, @Ctx() ctx: RequestContext) {
    return this.products.create(dto, ctx);
  }

  @Patch(':id')
  @Permissions('products:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto, @Ctx() ctx: RequestContext) {
    return this.products.update(id, dto, ctx);
  }

  @Patch(':id/translations')
  @Permissions('translations:update')
  translations(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ProductTranslationsDto, @Ctx() ctx: RequestContext) {
    return this.products.updateTranslations(id, dto, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('products:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.products.remove(id, ctx);
  }
}

@ApiTags('Admin · Inventory')
@ApiBearerAuth()
@Controller('admin/inventory')
export class AdminInventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('variants')
  @Permissions('inventory:read')
  list(@Query() query: InventoryListQuery) {
    return this.inventory.list(query);
  }

  @Get('variants/:id/movements')
  @Permissions('inventory:read')
  movements(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.inventory.movements(id, Math.max(1, page), Math.min(100, Math.max(1, limit)));
  }

  @Post('variants/:id/adjust')
  @HttpCode(200)
  @Permissions('inventory:adjust')
  adjust(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdjustStockDto, @Ctx() ctx: RequestContext) {
    return this.inventory.adjust(id, dto, ctx);
  }
}
