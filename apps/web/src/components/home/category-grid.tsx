import { ArrowRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { SectionTitle } from '@/components/common/section-title';
import { Link } from '@/i18n/navigation';
import type { CategoryData } from '@/lib/api-types';
import { iconFor } from '@/lib/site';

/** "Shop by Category": the homepage categories as rounded image tiles. */
export async function CategoryGrid({ categories }: { categories: Array<Omit<CategoryData, 'children'>> }) {
  const t = await getTranslations();
  if (categories.length === 0) return null;
  return (
    <section className="container-shop py-10">
      <div className="mb-6 flex items-end justify-between gap-4">
        <SectionTitle>{t.rich('home.shopByCategory', { gold: (c) => <span className="text-gold-gradient">{c}</span> })}</SectionTitle>
        <Link href="/store" className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-primary hover:underline dark:text-gold-light">
          {t('nav.viewAllCategories')}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {categories.map((c) => {
          const Icon = iconFor(c.iconKey);
          return (
            <li key={c.id}>
              <Link href={`/store?category=${c.slug}`} className="group flex h-full flex-col items-center gap-3 text-center">
                <span className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted transition group-hover:-translate-y-0.5 group-hover:border-primary/50 group-hover:shadow-card">
                  {c.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.imageUrl} alt="" loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-105" />
                  ) : (
                    <Icon className="size-12 text-gold/70" aria-hidden />
                  )}
                </span>
                <span className="text-sm font-bold">{c.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
