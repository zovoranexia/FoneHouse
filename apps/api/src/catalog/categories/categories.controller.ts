import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Locale } from '@fonehaus/shared';
import { Ctx, Permissions, Public, RequestLocale } from '../../common/decorators';
import type { RequestContext } from '../../common/types';
import { CategoriesService } from './categories.service';
import { CategoryTranslationsDto, CreateCategoryDto, PublicCategoriesQuery, UpdateCategoryDto } from './categories.dto';

@ApiTags('Storefront · Categories')
@Controller('categories')
export class PublicCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Public()
  @Get()
  list(@Query() query: PublicCategoriesQuery, @RequestLocale() locale: Locale) {
    return query.home ? this.categories.homeCategories(locale) : this.categories.tree(locale);
  }

  @Public()
  @Get(':slug')
  get(@Param('slug') slug: string, @RequestLocale() locale: Locale) {
    return this.categories.bySlug(slug, locale);
  }
}

@ApiTags('Admin · Categories')
@ApiBearerAuth()
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @Permissions('categories:read')
  list() {
    return this.categories.adminList();
  }

  @Get(':id')
  @Permissions('categories:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.categories.adminGet(id);
  }

  @Post()
  @Permissions('categories:create')
  create(@Body() dto: CreateCategoryDto, @Ctx() ctx: RequestContext) {
    return this.categories.create(dto, ctx);
  }

  @Patch(':id')
  @Permissions('categories:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto, @Ctx() ctx: RequestContext) {
    return this.categories.update(id, dto, ctx);
  }

  @Patch(':id/translations')
  @Permissions('translations:update')
  translations(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CategoryTranslationsDto, @Ctx() ctx: RequestContext) {
    return this.categories.updateTranslations(id, dto, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('categories:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.categories.remove(id, ctx);
  }
}
