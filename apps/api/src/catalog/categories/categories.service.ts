import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { resolveLocalized, type Locale } from '@fonehaus/shared';
import { AuditService } from '../../audit/audit.service';
import type { RequestContext } from '../../common/types';
import { changedFields, uniqueSlug } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogCacheService, type FlatCategory } from '../catalog-cache.service';
import type { CategoryTranslationsDto, CreateCategoryDto, UpdateCategoryDto } from './categories.dto';

export interface PublicCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  iconKey: string | null;
  showOnHome: boolean;
  children: PublicCategory[];
}

const MAX_DEPTH = 3;

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CatalogCacheService,
    private readonly audit: AuditService,
  ) {}

  // ─── public ──────────────────────────────────────────────────────────────

  private toPublic(c: FlatCategory, locale: Locale): Omit<PublicCategory, 'children'> {
    return {
      id: c.id,
      slug: c.slug,
      name: resolveLocalized(c.name, locale),
      description: resolveLocalized(c.description, locale),
      imageUrl: c.imageUrl,
      iconKey: c.iconKey,
      showOnHome: c.showOnHome,
    };
  }

  async tree(locale: Locale): Promise<PublicCategory[]> {
    const all = await this.cache.activeCategories();
    const build = (parentId: string | null): PublicCategory[] =>
      all.filter((c) => c.parentId === parentId).map((c) => ({ ...this.toPublic(c, locale), children: build(c.id) }));
    return build(null);
  }

  async homeCategories(locale: Locale): Promise<Array<Omit<PublicCategory, 'children'>>> {
    const all = await this.cache.activeCategories();
    return all
      .filter((c) => c.showOnHome)
      .sort((a, b) => a.homeOrder - b.homeOrder)
      .map((c) => this.toPublic(c, locale));
  }

  async bySlug(slug: string, locale: Locale) {
    const all = await this.cache.activeCategories();
    const found = all.find((c) => c.slug === slug);
    if (!found) throw new NotFoundException('Category not found');
    const parent = found.parentId ? all.find((c) => c.id === found.parentId) : undefined;
    return {
      ...this.toPublic(found, locale),
      parent: parent ? { slug: parent.slug, name: resolveLocalized(parent.name, locale) } : null,
      children: all.filter((c) => c.parentId === found.id).map((c) => this.toPublic(c, locale)),
    };
  }

  // ─── admin ───────────────────────────────────────────────────────────────

  async adminList() {
    const rows = await this.prisma.category.findMany({
      where: { deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { products: { where: { deletedAt: null } }, children: { where: { deletedAt: null } } } } },
    });
    return rows.map(({ _count, ...c }) => ({ ...c, productCount: _count.products, childCount: _count.children }));
  }

  async adminGet(id: string) {
    const row = await this.prisma.category.findFirst({ where: { id, deletedAt: null } });
    if (!row) throw new NotFoundException('Category not found');
    return row;
  }

  async create(dto: CreateCategoryDto, ctx: RequestContext) {
    if (dto.parentId) await this.assertParentValid(dto.parentId, null);
    const slug = dto.slug ?? (await uniqueSlug(dto.name.en!, async (s) => !!(await this.prisma.category.findUnique({ where: { slug: s }, select: { id: true } }))));

    const created = await this.prisma.category.create({
      data: {
        slug,
        name: dto.name,
        description: dto.description,
        parentId: dto.parentId ?? null,
        imageUrl: dto.imageUrl,
        iconKey: dto.iconKey,
        sortOrder: dto.sortOrder ?? 0,
        isActive: dto.isActive ?? true,
        showOnHome: dto.showOnHome ?? false,
        homeOrder: dto.homeOrder ?? 0,
      },
    });
    await this.cache.invalidateCategories();
    await this.audit.record(ctx, { action: 'category.create', entityType: 'Category', entityId: created.id, summary: `Created category ${slug}`, after: { slug, name: dto.name } });
    return created;
  }

  async update(id: string, dto: UpdateCategoryDto, ctx: RequestContext) {
    const before = await this.adminGet(id);
    if (dto.parentId !== undefined && dto.parentId !== before.parentId) {
      if (dto.parentId) await this.assertParentValid(dto.parentId, id);
    }
    const data: Prisma.CategoryUncheckedUpdateInput = {
      slug: dto.slug,
      name: dto.name,
      description: dto.description,
      parentId: dto.parentId,
      imageUrl: dto.imageUrl,
      iconKey: dto.iconKey,
      sortOrder: dto.sortOrder,
      isActive: dto.isActive,
      showOnHome: dto.showOnHome,
      homeOrder: dto.homeOrder,
    };
    const after = await this.prisma.category.update({ where: { id }, data });
    await this.cache.invalidateCategories();

    const diff = changedFields(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>);
    delete diff.before.updatedAt;
    delete diff.after.updatedAt;
    await this.audit.record(ctx, { action: 'category.update', entityType: 'Category', entityId: id, summary: `Updated category ${after.slug}`, before: diff.before, after: diff.after });
    return after;
  }

  /** Text-only edit for the Content Editor role (no slug, structure or visibility changes). */
  async updateTranslations(id: string, dto: CategoryTranslationsDto, ctx: RequestContext) {
    const before = await this.adminGet(id);
    const after = await this.prisma.category.update({ where: { id }, data: { name: dto.name, description: dto.description } });
    await this.cache.invalidateCategories();
    await this.audit.record(ctx, {
      action: 'category.translations_update',
      entityType: 'Category',
      entityId: id,
      summary: `Updated translations of ${after.slug}`,
      before: { name: before.name, description: before.description },
      after: { name: after.name, description: after.description },
    });
    return after;
  }

  async remove(id: string, ctx: RequestContext): Promise<void> {
    const category = await this.adminGet(id);
    const [children, products] = await Promise.all([
      this.prisma.category.count({ where: { parentId: id, deletedAt: null } }),
      this.prisma.product.count({ where: { categoryId: id, deletedAt: null } }),
    ]);
    if (children > 0) throw new ConflictException(`Move or delete its ${children} sub-categories first`);
    if (products > 0) throw new ConflictException(`${products} product(s) still use this category — move them first`);

    await this.prisma.category.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, showOnHome: false, slug: `${category.slug}--deleted-${Date.now()}` } });
    await this.cache.invalidateCategories();
    await this.audit.record(ctx, { action: 'category.delete', entityType: 'Category', entityId: id, summary: `Deleted category ${category.slug}`, before: { slug: category.slug, name: category.name } });
  }

  /** Reject self-parenting, cycles and trees deeper than MAX_DEPTH. */
  private async assertParentValid(parentId: string, selfId: string | null): Promise<void> {
    const all = await this.prisma.category.findMany({ where: { deletedAt: null }, select: { id: true, parentId: true } });
    const byId = new Map(all.map((c) => [c.id, c.parentId]));
    if (!byId.has(parentId)) throw new BadRequestException('Parent category does not exist');

    let depth = 1;
    for (let cursor: string | null | undefined = parentId; cursor; cursor = byId.get(cursor)) {
      if (cursor === selfId) throw new BadRequestException('A category cannot be moved under itself or one of its descendants');
      if (++depth > MAX_DEPTH + 1) break;
    }
    if (depth > MAX_DEPTH) throw new BadRequestException(`Categories can be nested at most ${MAX_DEPTH} levels deep`);
  }
}
