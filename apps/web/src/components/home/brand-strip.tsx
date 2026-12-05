import { ArrowRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { BrandData } from '@/lib/api-types';
import { cn } from '@/lib/utils';

/**
 * Brands always shown in the strip, in this order, with the logo files in public/catalog/brands/.
 * `ink: 'dark'` marks black wordmarks that are inverted to white in the dark theme; `tile` logos are coloured squares.
 */
const FEATURED = [
  { slug: 'samsung', name: 'Samsung', logo: '/catalog/brands/samsung.png', ink: 'dark' },
  { slug: 'apple', name: 'Apple', logo: '/catalog/brands/apple.svg', ink: 'dark' },
  { slug: 'xiaomi', name: 'Xiaomi', logo: '/catalog/brands/xiaomi.png', ink: 'tile' },
  { slug: 'jbl', name: 'JBL', logo: '/catalog/brands/jbl.png', ink: 'tile' },
  { slug: 'hoco', name: 'hoco', logo: '/catalog/brands/hoco.png', ink: 'dark' },
  { slug: 'mintt', name: 'Mintt', logo: '/catalog/brands/mintt.png', ink: 'dark' },
] as const;

interface StripItem {
  key: string;
  name: string;
  logo: string | null;
  ink: 'dark' | 'tile' | 'other';
  /** Only brands that currently have published products link to a filtered store page. */
  href: string | null;
}

/**
 * "Top brands. Trusted quality.": the featured brand logos on a soft panel, plus any other brand that has a logo and published
 * products. A brand links to its products once it has some; until then its logo is shown without a link.
 */
export async function BrandStrip({ brands }: { brands: BrandData[] }) {
  const t = await getTranslations();
  const live = new Map(brands.map((b) => [b.slug, b]));
  const featured = new Set<string>(FEATURED.map((f) => f.slug));

  const items: StripItem[] = [
    ...FEATURED.map((f) => ({ key: f.slug, name: f.name, logo: live.get(f.slug)?.logoUrl ?? f.logo, ink: f.ink, href: live.has(f.slug) ? `/store?brand=${f.slug}` : null })),
    ...brands.filter((b) => !featured.has(b.slug) && b.logoUrl).map((b) => ({ key: b.slug, name: b.name, logo: b.logoUrl, ink: 'other' as const, href: `/store?brand=${b.slug}` })),
  ];

  return (
    <section className="container-shop py-8">
      <div className="flex flex-col gap-5 rounded-2xl bg-muted px-5 py-6 sm:px-8 lg:flex-row lg:items-center lg:gap-10">
        <h2 className="shrink-0 text-lg font-extrabold tracking-tight lg:max-w-[11rem]">{t.rich('home.brandsTitle', { gold: (c) => <span className="text-gold-gradient">{c}</span> })}</h2>
        <ul className="flex flex-1 flex-wrap items-center justify-between gap-x-8 gap-y-4">
          {items.map((b) => {
            const logo = b.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.logo} alt={b.name} loading="lazy" className={cn('h-8 w-auto max-w-[8.5rem] object-contain', b.ink === 'dark' && 'dark:invert', b.ink === 'tile' && 'rounded-md')} />
            ) : (
              <span className="text-xl font-extrabold italic tracking-tight text-foreground/80">{b.name}</span>
            );
            return (
              <li key={b.key} className="flex h-10 items-center">
                {b.href ? (
                  <Link href={b.href} aria-label={b.name} className="flex items-center opacity-90 transition hover:opacity-100">
                    {logo}
                  </Link>
                ) : (
                  logo
                )}
              </li>
            );
          })}
        </ul>
        <Link href="/brands" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline dark:text-gold-light">
          {t('nav.brands')}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
