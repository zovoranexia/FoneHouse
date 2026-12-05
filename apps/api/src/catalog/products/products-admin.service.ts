import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hasPermission } from '@fonehaus/shared';
import { AuditService } from '../../audit/audit.service';
import type { RequestContext } from '../../common/types';
import { changedFields, num, paginated, slugify, uniqueSlug } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../uploads/storage.service';
import { PricingService } from '../pricing.service';
import type { AdminProductListQuery, CreateProductDto, ImageInput, ProductTranslationsDto, UpdateProductDto, VariantInput } from './products.dto';

type Tx = Prisma.TransactionClient;

const adminInclude = {
  category: { select: { id: true, slug: true, name: true } },
  brand: { select: { id: true, slug: true, name: true } },
  variants: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
  images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }] },
} satisfies Prisma.ProductInclude;

type AdminRow = Prisma.ProductGetPayload<{ include: typeof adminInclude }>;

@Injectable()
export class ProductsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pricing: PricingService,
    private readonly storage: StorageService,
  ) {}

  // ─── read ────────────────────────────────────────────────────────────────

  async list(query: AdminProductListQuery) {
    const where: Prisma.ProductWhereInput = { deletedAt: null, status: query.status, categoryId: query.categoryId, brandId: query.brandId };
    if (query.search) where.searchText = { contains: query.search.toLowerCase(), mode: 'insensitive' };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: query.skip,
        take: query.limit,
        include: {
          category: { select: { id: true, slug: true, name: true } },
          brand: { select: { id: true, slug: true, name: true } },
          images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1, select: { url: true } },
          variants: { where: { deletedAt: null }, select: { stock: true, reservedStock: true, lowStockThreshold: true, isActive: true } },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    const items = rows.map((p) => {
      const live = p.variants.filter((v) => v.isActive);
      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        status: p.status,
        category: p.category,
        brand: p.brand,
        imageUrl: p.images[0]?.url ?? null,
        minPrice: num(p.minPrice),
        maxPrice: num(p.maxPrice),
        variantCount: live.length,
        stock: live.reduce((n, v) => n + v.stock, 0),
        reserved: live.reduce((n, v) => n + v.reservedStock, 0),
        lowStock: live.some((v) => v.stock - v.reservedStock <= v.lowStockThreshold),
        isFeatured: p.isFeatured,
        isSpotlight: p.isSpotlight,
        isNewArrival: p.isNewArrival,
        isHot: p.isHot,
        updatedAt: p.updatedAt,
      };
    });
    return paginated(items, total, query.page, query.limit);
  }

  async get(id: string, ctx: RequestContext) {
    const row = await this.prisma.product.findFirst({ where: { id, deletedAt: null }, include: adminInclude });
    if (!row) throw new NotFoundException('Product not found');
    return this.present(row, ctx);
  }

  /** Cost prices are finance-sensitive: only visible to people who can edit the product. */
  private present(row: AdminRow, ctx: RequestContext) {
    const canSeeCost = !!ctx.actor && hasPermission(ctx.actor.permissions, 'products:update');
    return canSeeCost ? row : { ...row, variants: row.variants.map(({ costPrice: _omit, ...v }) => v) };
  }

  // ─── create ──────────────────────────────────────────────────────────────

  async create(dto: CreateProductDto, ctx: RequestContext) {
    await this.assertRefs(dto.categoryId, dto.brandId);
    const status = dto.status ?? 'DRAFT';
    const variants = this.normaliseVariants(dto.variants);
    this.assertPublishable(status, variants);

    const slug = dto.slug
      ? await this.assertSlugFree(dto.slug)
      : await uniqueSlug(dto.name.en!, async (s) => !!(await this.prisma.product.findUnique({ where: { slug: s }, select: { id: true } })));
    const mayStock = this.mayAdjustStock(ctx);
    const brand = dto.brandId ? await this.prisma.brand.findUnique({ where: { id: dto.brandId }, select: { name: true } }) : null;

    const id = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          slug,
          name: dto.name,
          shortDescription: dto.shortDescription,
          description: dto.description,
          categoryId: dto.categoryId,
          brandId: dto.brandId ?? null,
          status,
          isFeatured: dto.isFeatured ?? false,
          isSpotlight: dto.isSpotlight ?? false,
          isNewArrival: dto.isNewArrival ?? false,
          isHot: dto.isHot ?? false,
          specs: dto.specs as unknown as Prisma.InputJsonValue,
          tags: dto.tags ?? [],
          seo: dto.seo as unknown as Prisma.InputJsonValue,
          publishedAt: status === 'ACTIVE' ? new Date() : null,
        },
        select: { id: true },
      });

      for (const v of variants) {
        const stock = mayStock ? (v.stock ?? 0) : 0;
        const row = await tx.productVariant.create({ data: this.variantData(product.id, v, stock) });
        if (stock > 0) {
          await tx.stockMovement.create({ data: { variantId: row.id, type: 'RECEIVED', stockDelta: stock, stockAfter: stock, reservedAfter: 0, actorId: ctx.actor?.id, note: 'Initial stock' } });
        }
      }
      await this.writeImages(tx, product.id, dto.images ?? []);
      await this.refreshDenormalised(tx, product.id, brand?.name);
      return product.id;
    });

    await this.afterWrite();
    const created = await this.get(id, ctx);
    await this.audit.record(ctx, { action: 'product.create', entityType: 'Product', entityId: id, summary: `Created product ${slug}`, after: { slug, name: dto.name, status, variants: variants.map((v) => ({ sku: v.sku, price: v.price })) } });
    return created;
  }

  // ─── update ──────────────────────────────────────────────────────────────

  async update(id: string, dto: UpdateProductDto, ctx: RequestContext) {
    const existing = await this.prisma.product.findFirst({ where: { id, deletedAt: null }, include: adminInclude });
    if (!existing) throw new NotFoundException('Product not found');

    if (dto.categoryId || dto.brandId) await this.assertRefs(dto.categoryId ?? existing.categoryId, dto.brandId);
    if (dto.slug && dto.slug !== existing.slug) await this.assertSlugFree(dto.slug);

    const status = dto.status ?? existing.status;
    const variantsIn = dto.variants ? this.normaliseVariants(dto.variants) : undefined;
    if (variantsIn) this.assertPublishable(status, variantsIn);
    else if (dto.status === 'ACTIVE' && !existing.variants.some((v) => v.isActive)) throw new BadRequestException('Add at least one active variant before publishing');

    const removedImageUrls: string[] = [];
    const priceChanges: Array<{ sku: string; from: number; to: number; compareAtFrom: number | null; compareAtTo: number | null }> = [];

    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          slug: dto.slug,
          name: dto.name,
          shortDescription: dto.shortDescription,
          description: dto.description,
          categoryId: dto.categoryId,
          brandId: dto.brandId,
          status: dto.status,
          isFeatured: dto.isFeatured,
          isSpotlight: dto.isSpotlight,
          isNewArrival: dto.isNewArrival,
          isHot: dto.isHot,
          specs: dto.specs as unknown as Prisma.InputJsonValue,
          tags: dto.tags,
          seo: dto.seo as unknown as Prisma.InputJsonValue,
          publishedAt: dto.status === 'ACTIVE' && !existing.publishedAt ? new Date() : undefined,
        },
      });

      if (variantsIn) await this.reconcileVariants(tx, existing, variantsIn, ctx, priceChanges);
      if (dto.images) {
        const kept = new Set(dto.images.map((i) => i.id).filter(Boolean));
        removedImageUrls.push(...existing.images.filter((i) => !kept.has(i.id)).map((i) => i.url));
        await this.writeImages(tx, id, dto.images);
      }
      const brandName = await this.brandName(tx, dto.brandId === undefined ? existing.brandId : dto.brandId);
      await this.refreshDenormalised(tx, id, brandName);
    });

    await this.afterWrite();
    await this.deleteOrphanedImages(removedImageUrls);

    const after = await this.get(id, ctx);
    const scalar = (p: { slug: string; name: unknown; shortDescription: unknown; description: unknown; categoryId: string; brandId: string | null; status: string; isFeatured: boolean; isSpotlight: boolean; isNewArrival: boolean; isHot: boolean; tags: string[] }) => ({
      slug: p.slug, name: p.name, shortDescription: p.shortDescription, description: p.description, categoryId: p.categoryId, brandId: p.brandId, status: p.status, isFeatured: p.isFeatured, isSpotlight: p.isSpotlight, isNewArrival: p.isNewArrival, isHot: p.isHot, tags: p.tags,
    });
    const diff = changedFields(scalar(existing), scalar(after as AdminRow));
    await this.audit.record(ctx, { action: 'product.update', entityType: 'Product', entityId: id, summary: `Updated product ${after.slug}`, before: diff.before, after: diff.after });
    if (priceChanges.length > 0) {
      await this.audit.record(ctx, {
        action: 'product.price_change',
        entityType: 'Product',
        entityId: id,
        summary: `Price change on ${after.slug}: ${priceChanges.map((c) => `${c.sku} ${c.from}→${c.to}`).join(', ')}`,
        before: priceChanges.map((c) => ({ sku: c.sku, price: c.from, compareAtPrice: c.compareAtFrom })),
        after: priceChanges.map((c) => ({ sku: c.sku, price: c.to, compareAtPrice: c.compareAtTo })),
      });
    }
    return after;
  }

  async updateTranslations(id: string, dto: ProductTranslationsDto, ctx: RequestContext) {
    const existing = await this.prisma.product.findFirst({ where: { id, deletedAt: null }, select: { id: true, slug: true, name: true, shortDescription: true, description: true, specs: true, seo: true, brandId: true } });
    if (!existing) throw new NotFoundException('Product not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          name: dto.name,
          shortDescription: dto.shortDescription,
          description: dto.description,
          specs: dto.specs as unknown as Prisma.InputJsonValue,
          seo: dto.seo as unknown as Prisma.InputJsonValue,
        },
      });
      await this.refreshDenormalised(tx, id, await this.brandName(tx, existing.brandId));
    });
    await this.afterWrite();
    const after = await this.get(id, ctx);
    await this.audit.record(ctx, {
      action: 'product.translations_update',
      entityType: 'Product',
      entityId: id,
      summary: `Updated translations of ${existing.slug}`,
      before: { name: existing.name, shortDescription: existing.shortDescription, description: existing.description },
      after: { name: dto.name, shortDescription: dto.shortDescription, description: dto.description },
    });
    return after;
  }

  async remove(id: string, ctx: RequestContext): Promise<void> {
    const product = await this.prisma.product.findFirst({ where: { id, deletedAt: null }, include: { variants: { where: { deletedAt: null } } } });
    if (!product) throw new NotFoundException('Product not found');
    if (product.variants.some((v) => v.reservedStock > 0)) {
      throw new ConflictException('Some units are reserved by unpaid orders. Cancel or complete those orders first, or archive the product instead.');
    }
    const stamp = Date.now();
    await this.prisma.$transaction([
      ...product.variants.map((v) => this.prisma.productVariant.update({ where: { id: v.id }, data: { deletedAt: new Date(), isActive: false, isDefault: false, sku: `${v.sku}--deleted-${stamp}` } })),
      this.prisma.product.update({ where: { id }, data: { deletedAt: new Date(), status: 'ARCHIVED', slug: `${product.slug}--deleted-${stamp}`, isFeatured: false, isSpotlight: false } }),
      this.prisma.flashSaleProduct.deleteMany({ where: { productId: id } }),
      this.prisma.wishlistItem.deleteMany({ where: { productId: id } }),
    ]);
    await this.afterWrite();
    await this.audit.record(ctx, { action: 'product.delete', entityType: 'Product', entityId: id, summary: `Deleted product ${product.slug}`, before: { slug: product.slug, name: product.name } });
  }

  // ─── internals ───────────────────────────────────────────────────────────

  private mayAdjustStock(ctx: RequestContext): boolean {
    return !!ctx.actor && hasPermission(ctx.actor.permissions, 'inventory:adjust');
  }

  private async afterWrite(): Promise<void> {
    await this.pricing.invalidate();
  }

  private async assertRefs(categoryId: string, brandId?: string | null): Promise<void> {
    const category = await this.prisma.category.findFirst({ where: { id: categoryId, deletedAt: null }, select: { id: true } });
    if (!category) throw new BadRequestException('Category does not exist');
    if (brandId) {
      const brand = await this.prisma.brand.findFirst({ where: { id: brandId, deletedAt: null }, select: { id: true } });
      if (!brand) throw new BadRequestException('Brand does not exist');
    }
  }

  private async assertSlugFree(slug: string): Promise<string> {
    if (await this.prisma.product.findUnique({ where: { slug }, select: { id: true } })) throw new ConflictException(`The slug "${slug}" is already used by another product`);
    return slug;
  }

  private async brandName(tx: Tx, brandId: string | null | undefined): Promise<string | undefined> {
    if (!brandId) return undefined;
    return (await tx.brand.findUnique({ where: { id: brandId }, select: { name: true } }))?.name;
  }

  private assertPublishable(status: string, variants: VariantInput[]): void {
    if (status === 'ACTIVE' && !variants.some((v) => v.isActive !== false)) throw new BadRequestException('An active product needs at least one active variant');
  }

  /** Validate the variant list and make sure exactly one active variant is flagged as default. */
  private normaliseVariants(input: VariantInput[]): VariantInput[] {
    const seen = new Set<string>();
    for (const v of input) {
      if (seen.has(v.sku)) throw new BadRequestException(`Duplicate SKU in request: ${v.sku}`);
      seen.add(v.sku);
      if (v.compareAtPrice != null && v.compareAtPrice <= v.price) throw new BadRequestException(`${v.sku}: compareAtPrice must be higher than price (or omitted)`);
      if (v.attributes) {
        const entries = Object.entries(v.attributes);
        if (entries.length > 12 || entries.some(([k, val]) => typeof val !== 'string' || val.length > 60 || k.length > 30)) {
          throw new BadRequestException(`${v.sku}: attributes must be at most 12 short string values`);
        }
      }
    }
    const active = input.filter((v) => v.isActive !== false);
    const chosen = active.find((v) => v.isDefault) ?? active[0] ?? input[0];
    return input.map((v) => ({ ...v, isDefault: v === chosen }));
  }

  private variantData(productId: string, v: VariantInput, stock: number): Prisma.ProductVariantUncheckedCreateInput {
    return {
      productId,
      sku: v.sku,
      name: v.name as Prisma.InputJsonValue | undefined,
      attributes: (v.attributes ?? {}) as Prisma.InputJsonValue,
      price: v.price,
      compareAtPrice: v.compareAtPrice ?? null,
      costPrice: v.costPrice ?? null,
      stock,
      lowStockThreshold: v.lowStockThreshold ?? 5,
      weightGrams: v.weightGrams ?? null,
      barcode: v.barcode ?? null,
      isDefault: v.isDefault ?? false,
      isActive: v.isActive ?? true,
      sortOrder: v.sortOrder ?? 0,
    };
  }

  private async reconcileVariants(
    tx: Tx,
    existing: AdminRow,
    incoming: VariantInput[],
    ctx: RequestContext,
    priceChanges: Array<{ sku: string; from: number; to: number; compareAtFrom: number | null; compareAtTo: number | null }>,
  ): Promise<void> {
    const byId = new Map(existing.variants.map((v) => [v.id, v]));
    const mayStock = this.mayAdjustStock(ctx);
    for (const v of incoming) {
      if (v.id && !byId.has(v.id)) throw new BadRequestException(`Variant ${v.id} does not belong to this product`);
    }

    // Variants left out of the request are retired (soft-deleted) — order history keeps pointing at them.
    const keep = new Set(incoming.map((v) => v.id).filter(Boolean));
    const stamp = Date.now();
    for (const old of existing.variants.filter((v) => !keep.has(v.id))) {
      if (old.reservedStock > 0) throw new ConflictException(`${old.sku} has units reserved by unpaid orders and cannot be removed yet`);
      await tx.productVariant.update({ where: { id: old.id }, data: { deletedAt: new Date(), isActive: false, isDefault: false, sku: `${old.sku}--deleted-${stamp}` } });
    }

    // Clear the default flag first so the "one default per product" unique index never trips mid-update.
    await tx.productVariant.updateMany({ where: { productId: existing.id, deletedAt: null }, data: { isDefault: false } });

    for (const v of incoming) {
      const current = v.id ? byId.get(v.id) : undefined;
      if (!current) {
        const stock = mayStock ? (v.stock ?? 0) : 0;
        const row = await tx.productVariant.create({ data: this.variantData(existing.id, v, stock) });
        if (stock > 0) await tx.stockMovement.create({ data: { variantId: row.id, type: 'RECEIVED', stockDelta: stock, stockAfter: stock, reservedAfter: 0, actorId: ctx.actor?.id, note: 'Initial stock' } });
        continue;
      }

      const priceBefore = Number(current.price);
      const compareBefore = num(current.compareAtPrice);
      if (priceBefore !== v.price || compareBefore !== (v.compareAtPrice ?? null)) {
        priceChanges.push({ sku: v.sku, from: priceBefore, to: v.price, compareAtFrom: compareBefore, compareAtTo: v.compareAtPrice ?? null });
      }

      let stock = current.stock;
      let adjusted = false;
      if (mayStock && v.stock !== undefined && v.stock !== current.stock) {
        adjusted = true;
        if (v.stock < current.reservedStock) throw new ConflictException(`${v.sku}: stock cannot be set below the ${current.reservedStock} unit(s) reserved by unpaid orders`);
        stock = v.stock;
        await tx.stockMovement.create({
          data: { variantId: current.id, type: 'ADJUSTMENT', stockDelta: v.stock - current.stock, stockAfter: v.stock, reservedAfter: current.reservedStock, actorId: ctx.actor?.id, note: 'Edited in product form' },
        });
      }
      // Only an explicit adjustment writes the stock column: otherwise a sale or a delivery that landed after this request
      // loaded the product would be silently reverted to the value we read earlier.
      const { productId: _p, stock: _s, ...data } = this.variantData(existing.id, v, stock);
      await tx.productVariant.update({ where: { id: current.id }, data: adjusted ? { ...data, stock } : data });
    }
  }

  /** Replace the image set; at most one primary, and `variantSku` is resolved to the variant's id. */
  private async writeImages(tx: Tx, productId: string, images: ImageInput[]): Promise<void> {
    const variants = await tx.productVariant.findMany({ where: { productId, deletedAt: null }, select: { id: true, sku: true } });
    const skuToId = new Map(variants.map((v) => [v.sku, v.id]));

    const existing = await tx.productImage.findMany({ where: { productId }, select: { id: true } });
    const keep = new Set(images.map((i) => i.id).filter(Boolean) as string[]);
    const stale = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
    if (stale.length > 0) await tx.productImage.deleteMany({ where: { id: { in: stale } } });

    const primaryIndex = Math.max(0, images.findIndex((i) => i.isPrimary));
    for (const [index, img] of images.entries()) {
      if (img.variantSku && !skuToId.has(img.variantSku)) throw new BadRequestException(`Image refers to unknown variant SKU ${img.variantSku}`);
      const data = {
        url: img.url,
        alt: img.alt as Prisma.InputJsonValue | undefined,
        sortOrder: img.sortOrder ?? index,
        isPrimary: index === primaryIndex,
        variantId: img.variantSku ? skuToId.get(img.variantSku) : null,
      };
      if (img.id && keep.has(img.id)) {
        const owned = existing.some((e) => e.id === img.id);
        if (!owned) throw new BadRequestException(`Image ${img.id} does not belong to this product`);
        await tx.productImage.update({ where: { id: img.id }, data });
      } else {
        await tx.productImage.create({ data: { productId, ...data } });
      }
    }
  }

  /** Recompute price range, compare-at price and the search index from the live variants. */
  private async refreshDenormalised(tx: Tx, productId: string, brandName: string | undefined): Promise<void> {
    const [product, variants] = await Promise.all([
      tx.product.findUniqueOrThrow({ where: { id: productId }, select: { name: true, tags: true } }),
      tx.productVariant.findMany({ where: { productId, deletedAt: null }, select: { sku: true, price: true, compareAtPrice: true, isActive: true, isDefault: true } }),
    ]);
    const active = variants.filter((v) => v.isActive);
    const cheapest = [...active].sort((a, b) => Number(a.price) - Number(b.price) || Number(b.isDefault) - Number(a.isDefault))[0];
    const names = Object.values((product.name ?? {}) as Record<string, string>);
    const searchText = [...names, brandName ?? '', ...variants.map((v) => v.sku), ...product.tags, slugify(names[0] ?? '')].join(' ').toLowerCase();

    await tx.product.update({
      where: { id: productId },
      data: {
        minPrice: cheapest ? cheapest.price : 0,
        maxPrice: active.length ? active.reduce((m, v) => (Number(v.price) > m ? Number(v.price) : m), 0) : 0,
        compareAtPrice: cheapest?.compareAtPrice && Number(cheapest.compareAtPrice) > Number(cheapest.price) ? cheapest.compareAtPrice : null,
        searchText,
      },
    });
  }

  /** Delete files of removed images unless another product image still points at the same URL. */
  private async deleteOrphanedImages(urls: string[]): Promise<void> {
    for (const url of new Set(urls)) {
      const stillUsed = await this.prisma.productImage.count({ where: { url } });
      if (stillUsed === 0) await this.storage.deletePublicByUrl(url);
    }
  }
}
