import type { Prisma } from '@prisma/client';
import { resolveLocalized, type Locale, type ProductSpec } from '@fonehaus/shared';
import { num } from '../../common/utils';
import type { ActiveDiscount, PricingService } from '../pricing.service';

/** Prisma include used for storefront product cards. */
export const cardInclude = {
  category: { select: { slug: true, name: true } },
  brand: { select: { slug: true, name: true } },
  images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1, select: { url: true, alt: true } },
  variants: {
    where: { isActive: true, deletedAt: null },
    orderBy: [{ isDefault: 'desc' }, { price: 'asc' }, { sortOrder: 'asc' }],
    select: { id: true, price: true, compareAtPrice: true, stock: true, reservedStock: true, lowStockThreshold: true, isDefault: true },
  },
} satisfies Prisma.ProductInclude;

export const detailInclude = {
  category: { select: { slug: true, name: true, parentId: true } },
  brand: { select: { slug: true, name: true } },
  images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], select: { id: true, url: true, alt: true, variantId: true } },
  variants: {
    where: { isActive: true, deletedAt: null },
    orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }],
    select: { id: true, sku: true, name: true, attributes: true, price: true, compareAtPrice: true, stock: true, reservedStock: true, lowStockThreshold: true, isDefault: true },
  },
} satisfies Prisma.ProductInclude;

export type CardRow = Prisma.ProductGetPayload<{ include: typeof cardInclude }>;
export type DetailRow = Prisma.ProductGetPayload<{ include: typeof detailInclude }>;

const available = (v: { stock: number; reservedStock: number }) => Math.max(0, v.stock - v.reservedStock);

/** Storefront card (listing grid, spotlight cards, search results). */
export function toCard(p: CardRow, locale: Locale, pricing: PricingService, discounts: Record<string, ActiveDiscount[]>) {
  // The default variant (else the cheapest) unless it is sold out while another variant is in stock: a card must not offer
  // an "Add to cart" that is guaranteed to fail.
  const display = p.variants.find((v) => available(v) > 0) ?? p.variants[0];
  const priced = display ? pricing.applyTo(Number(display.price), num(display.compareAtPrice), discounts[p.id]) : null;
  return {
    id: p.id,
    slug: p.slug,
    name: resolveLocalized(p.name, locale),
    shortDescription: resolveLocalized(p.shortDescription, locale),
    brand: p.brand,
    category: { slug: p.category.slug, name: resolveLocalized(p.category.name, locale) },
    image: p.images[0] ? { url: p.images[0].url, alt: resolveLocalized(p.images[0].alt, locale) || resolveLocalized(p.name, locale) } : null,
    price: priced?.price ?? null,
    compareAtPrice: priced?.compareAtPrice ?? null,
    discountPercent: priced?.discountPercent ?? null,
    flashSale: priced?.flashSale ?? null,
    rating: { average: Number(p.ratingAvg), count: p.ratingCount },
    inStock: p.variants.some((v) => available(v) > 0),
    hasVariants: p.variants.length > 1,
    defaultVariantId: display?.id ?? null,
    badges: { isNew: p.isNewArrival, isHot: p.isHot, isFeatured: p.isFeatured, isSpotlight: p.isSpotlight },
  };
}

/** Full product page payload. Exact stock is never exposed — only whether it is available and a capped purchasable quantity. */
export function toDetail(p: DetailRow, locale: Locale, pricing: PricingService, discounts: Record<string, ActiveDiscount[]>) {
  const specs = (Array.isArray(p.specs) ? (p.specs as unknown as ProductSpec[]) : []).map((s) => ({
    label: resolveLocalized(s.label, locale),
    value: resolveLocalized(s.value, locale),
  }));
  const variants = p.variants.map((v) => {
    const priced = pricing.applyTo(Number(v.price), num(v.compareAtPrice), discounts[p.id]);
    const avail = available(v);
    return {
      id: v.id,
      sku: v.sku,
      name: resolveLocalized(v.name, locale),
      attributes: v.attributes,
      price: priced.price,
      compareAtPrice: priced.compareAtPrice,
      discountPercent: priced.discountPercent,
      flashSale: priced.flashSale,
      inStock: avail > 0,
      lowStock: avail > 0 && avail <= v.lowStockThreshold,
      maxPurchasable: Math.min(avail, 20),
      isDefault: v.isDefault,
    };
  });
  const display = variants.find((v) => v.isDefault) ?? variants[0];
  return {
    id: p.id,
    slug: p.slug,
    name: resolveLocalized(p.name, locale),
    shortDescription: resolveLocalized(p.shortDescription, locale),
    description: resolveLocalized(p.description, locale) || resolveLocalized(p.shortDescription, locale),
    brand: p.brand,
    category: { slug: p.category.slug, name: resolveLocalized(p.category.name, locale) },
    images: p.images.map((i) => ({ id: i.id, url: i.url, alt: resolveLocalized(i.alt, locale) || resolveLocalized(p.name, locale), variantId: i.variantId })),
    variants,
    price: display?.price ?? null,
    compareAtPrice: display?.compareAtPrice ?? null,
    discountPercent: display?.discountPercent ?? null,
    flashSale: display?.flashSale ?? null,
    inStock: variants.some((v) => v.inStock),
    specs,
    tags: p.tags,
    rating: { average: Number(p.ratingAvg), count: p.ratingCount },
    badges: { isNew: p.isNewArrival, isHot: p.isHot, isFeatured: p.isFeatured, isSpotlight: p.isSpotlight },
    seo: p.seo && typeof p.seo === 'object' ? { title: resolveLocalized((p.seo as Record<string, unknown>).title, locale), description: resolveLocalized((p.seo as Record<string, unknown>).description, locale) } : null,
  };
}
