import type { Metadata } from 'next';
import { Zap } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Countdown } from '@/components/home/countdown';
import { ProductCard } from '@/components/product/product-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { FlashSaleResponse } from '@/lib/api-types';
import type { Locale } from '@fonehaus/shared';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'flash' }))('pageTitle') };
}

export default async function DealsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('flash');
  const data = await apiGet<FlashSaleResponse>('/flash-sales/active', { locale: locale as Locale, revalidate: 10 });
  const sale = data?.sale;

  if (!sale || !data) {
    return (
      <div className="container-shop flex min-h-[50vh] flex-col items-center justify-center gap-4 py-16 text-center">
        <Zap className="size-14 text-gold" strokeWidth={1.25} aria-hidden />
        <h1 className="text-3xl font-extrabold">{t('pageTitle')}</h1>
        <p className="max-w-md text-muted-foreground">{t('noSale')}</p>
        <Button asChild><Link href="/store">{(await getTranslations('cart'))('continueShopping')}</Link></Button>
      </div>
    );
  }

  return (
    <div className="container-shop py-8">
      <div className="bg-flash mb-8 overflow-hidden rounded-2xl p-6 text-[var(--flash-foreground)] sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="flex items-center gap-3 text-4xl font-black italic tracking-tight"><Zap className="size-9 fill-current" aria-hidden />{sale.title || t('title')}</h1>
            <p className="mt-1 text-xl font-extrabold italic text-white/90 dark:text-gold-light">{sale.discountLabel || t('upTo')}</p>
            <p className="mt-1 text-sm text-white/80 dark:text-muted-foreground">{sale.subtitle || t('subtitle')}</p>
          </div>
          <Countdown endsAt={sale.endsAt} serverTime={data.serverTime} />
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {sale.products.map((p) => (
          <li key={p.id} className="flex flex-col gap-1.5">
            <ProductCard product={p} className="h-full" />
            {p.flashStock && (
              <div aria-label={t('soldOf', { sold: p.flashStock.sold, limit: p.flashStock.limit })}>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-promo" style={{ width: `${Math.min(100, (p.flashStock.sold / p.flashStock.limit) * 100)}%` }} /></div>
                <p className="mt-1 text-[11px] text-muted-foreground">{t('soldOf', { sold: p.flashStock.sold, limit: p.flashStock.limit })}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
