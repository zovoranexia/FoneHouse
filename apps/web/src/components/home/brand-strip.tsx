import { ArrowRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { BrandData } from '@/lib/api-types';

/** "Top brands. Trusted quality.": the brand logos on a soft panel, each linking to that brand's products. */
export async function BrandStrip({ brands }: { brands: BrandData[] }) {
  const t = await getTranslations();
  if (brands.length === 0) return null;
  return (
    <section className="container-shop py-8">
      <div className="flex flex-col gap-5 rounded-2xl bg-muted px-5 py-6 sm:px-8 lg:flex-row lg:items-center lg:gap-10">
        <h2 className="shrink-0 text-lg font-extrabold tracking-tight lg:max-w-[11rem]">{t.rich('home.brandsTitle', { gold: (c) => <span className="text-gold-gradient">{c}</span> })}</h2>
        <ul className="flex flex-1 flex-wrap items-center justify-between gap-x-8 gap-y-4">
          {brands.map((b) => (
            <li key={b.id}>
              <Link href={`/store?brand=${b.slug}`} aria-label={b.name} className="flex h-10 items-center opacity-80 grayscale transition hover:opacity-100 hover:grayscale-0">
                {b.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.logoUrl} alt={b.name} loading="lazy" className="h-full max-w-28 object-contain mix-blend-multiply dark:mix-blend-normal" />
                ) : (
                  <span className="text-xl font-extrabold italic tracking-tight text-foreground/80">{b.name}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/brands" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline dark:text-gold-light">
          {t('nav.brands')}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
