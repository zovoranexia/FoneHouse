import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { resolveLocalized, type Locale } from '@fonehaus/shared';
import { paginated } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';
import { CatalogCacheService } from '../catalog-cache.service';
import { PricingService } from '../pricing.service';
import { cardInclude, detailInclude, toCard, toDetail } from './product.mapper';
import type { ProductListQuery } from './products.dto';

const ORDER_BY: Record<string, Prisma.ProductOrderByWithRelationInput[]> = {
  newest: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
  price_asc: [{ minPrice: 'asc' }, { id: 'asc' }],
  price_desc: [{ minPrice: 'desc' }, { id: 'asc' }],
  rating: [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }, { id: 'asc' }],
  popular: [{ soldCount: 'desc' }, { id: 'asc' }],
};

@Injectable()
export class ProductsPublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CatalogCacheService,
    private readonly pricing: PricingService,
  ) {}

  /** Visible = active, not deleted, in an active category. */
  private visible(): Prisma.ProductWhereInput {
    return { status: 'ACTIVE', deletedAt: null, category: { isActive: true, deletedAt: null } };
  }

  async list(query: ProductListQuery, locale: Locale) {
    const discounts = await this.pricing.activeDiscounts();
    const and: Prisma.ProductWhereInput[] = [this.visible()];

    if (query.category) {
      const cats = await this.cache.activeCategories();
      const root = cats.find((c) => c.slug === query.category);
      if (!root) return paginated([], 0, query.page, query.limit);
      and.push({ categoryId: { in: await this.cache.categoryAndDescendantIds(root.id) } });
    }
    if (query.brand) {
      const slugs = query.brand.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20);
      and.push({ brand: { slug: { in: slugs }, isActive: true, deletedAt: null } });
    }
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      // Filters on the regular price range; flash-sale discounts are not considered.
      and.push({ minPrice: query.maxPrice !== undefined ? { lte: query.maxPrice } : undefined, maxPrice: query.minPrice !== undefined ? { gte: query.minPrice } : undefined });
    }
    if (query.minRating) and.push({ ratingAvg: { gte: query.minRating } });
    if (query.featured !== undefined) and.push({ isFeatured: query.featured });
    if (query.spotlight !== undefined) and.push({ isSpotlight: query.spotlight });
    if (query.newArrival !== undefined) and.push({ isNewArrival: query.newArrival });
    if (query.hot !== undefined) and.push({ isHot: query.hot });
    if (query.flashSale) and.push({ id: { in: Object.keys(discounts) } });
    if (query.q) and.push({ searchText: { contains: query.q.toLowerCase(), mode: 'insensitive' } });
    if (query.inStock) {
      const rows = await this.prisma.$queryRaw<Array<{ productId: string }>>(Prisma.sql`
        SELECT DISTINCT "productId" FROM product_variants
        WHERE "isActive" = true AND "deletedAt" IS NULL AND stock - "reservedStock" > 0`);
      and.push({ id: { in: rows.map((r) => r.productId) } });
    }

    const where: Prisma.ProductWhereInput = { AND: and };

    // Price sorts must follow the price the customer actually sees (flash-sale prices included), which
    // the database cannot order by. Rank the matching products in memory using only (id, default price),
    // then load full cards for the requested page. Fine for catalogues of up to a few thousand products.
    if (query.sort === 'price_asc' || query.sort === 'price_desc') {
      const light = await this.prisma.product.findMany({
        where,
        select: { id: true, variants: { where: { isActive: true, deletedAt: null }, orderBy: [{ isDefault: 'desc' }, { price: 'asc' }], take: 1, select: { price: true, compareAtPrice: true } } },
      });
      const ranked = light
        .map((p) => {
          const v = p.variants[0];
          return { id: p.id, price: v ? this.pricing.applyTo(Number(v.price), null, discounts[p.id]).price : Number.POSITIVE_INFINITY };
        })
        .sort((a, b) => (query.sort === 'price_asc' ? a.price - b.price : b.price - a.price) || a.id.localeCompare(b.id));
      const pageIds = ranked.slice(query.skip, query.skip + query.limit).map((r) => r.id);
      return paginated(await this.cardsByIds(pageIds, locale), ranked.length, query.page, query.limit);
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({ where, include: cardInclude, orderBy: ORDER_BY[query.sort] ?? ORDER_BY.newest, skip: query.skip, take: query.limit }),
      this.prisma.product.count({ where }),
    ]);
    return paginated(
      rows.map((p) => toCard(p, locale, this.pricing, discounts)),
      total,
      query.page,
      query.limit,
    );
  }

  async bySlug(slug: string, locale: Locale) {
    const product = await this.prisma.product.findFirst({ where: { slug, ...this.visible() }, include: detailInclude });
    if (!product) throw new NotFoundException('Product not found');

    const discounts = await this.pricing.activeDiscounts();
    // Related = same category first, then sibling categories under the same parent, then the same brand.
    const candidates = await this.prisma.product.findMany({
      where: {
        AND: [
          this.visible(),
          { id: { not: product.id } },
          { OR: [{ categoryId: product.categoryId }, ...(product.category.parentId ? [{ category: { parentId: product.category.parentId } }] : []), ...(product.brandId ? [{ brandId: product.brandId }] : [])] },
        ],
      },
      include: cardInclude,
      orderBy: [{ soldCount: 'desc' }, { id: 'asc' }],
      take: 24,
    });
    const rank = (p: (typeof candidates)[number]) => (p.categoryId === product.categoryId ? 0 : p.brandId === product.brandId ? 1 : 2);
    const related = candidates.sort((a, b) => rank(a) - rank(b)).slice(0, 4);

    // Fire-and-forget view counter; never blocks or fails the page.
    void this.prisma.product.update({ where: { id: product.id }, data: { viewCount: { increment: 1 } }, select: { id: true } }).catch(() => undefined);

    return { ...toDetail(product, locale, this.pricing, discounts), related: related.map((p) => toCard(p, locale, this.pricing, discounts)) };
  }

  /** Storefront cards for specific products, in the order of `ids` (hidden/unavailable products are skipped). */
  async cardsByIds(ids: string[], locale: Locale) {
    if (ids.length === 0) return [];
    const discounts = await this.pricing.activeDiscounts();
    const rows = await this.prisma.product.findMany({ where: { AND: [this.visible(), { id: { in: ids } }] }, include: cardInclude });
    const byId = new Map(rows.map((p) => [p.id, p]));
    return ids.flatMap((id) => {
      const p = byId.get(id);
      return p ? [toCard(p, locale, this.pricing, discounts)] : [];
    });
  }

  /** Live-search autocomplete: a few products, categories and brands. */
  async suggest(q: string, locale: Locale) {
    const term = q.toLowerCase();
    const discounts = await this.pricing.activeDiscounts();
    const [products, categories, brands] = await Promise.all([
      this.prisma.product.findMany({
        where: { AND: [this.visible(), { searchText: { contains: term, mode: 'insensitive' } }] },
        include: cardInclude,
        orderBy: [{ soldCount: 'desc' }, { id: 'asc' }],
        take: 6,
      }),
      this.cache.activeCategories().then((all) =>
        all
          .filter((c) => Object.values(c.name as Record<string, string>).some((n) => typeof n === 'string' && n.toLowerCase().includes(term)))
          .slice(0, 3)
          .map((c) => ({ slug: c.slug, name: resolveLocalized(c.name, locale) })),
      ),
      this.prisma.brand.findMany({
        where: { isActive: true, deletedAt: null, name: { contains: q, mode: 'insensitive' }, products: { some: { status: 'ACTIVE', deletedAt: null } } },
        select: { slug: true, name: true },
        take: 3,
      }),
    ]);
    return { products: products.map((p) => toCard(p, locale, this.pricing, discounts)), categories, brands };
  }
}
