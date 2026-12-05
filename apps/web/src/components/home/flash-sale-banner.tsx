import { ArrowRight, Zap } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { FlashSaleResponse } from '@/lib/api-types';
import { Countdown } from './countdown';

/** Navy-to-blue banner with the live countdown. Hidden when no sale is running. */
export async function FlashSaleBanner({ data }: { data: FlashSaleResponse | null }) {
  const t = await getTranslations('flash');
  const sale = data?.sale;
  if (!sale || !data) return null;
  return (
    <section className="container-shop py-4" aria-label={sale.title || t('title')}>
      <div className="bg-flash relative overflow-hidden rounded-2xl text-[var(--flash-foreground)] shadow-card">
        <Zap className="pointer-events-none absolute -left-6 top-1/2 size-56 -translate-y-1/2 -rotate-12 fill-white/10 text-white/10 dark:fill-gold/10 dark:text-gold/10" aria-hidden />
        <div className="relative grid items-center gap-5 px-5 py-6 sm:px-8 lg:grid-cols-[1.3fr_auto_auto] lg:gap-8">
          <div className="flex items-center gap-4 lg:pl-8">
            <span className="hidden size-14 shrink-0 items-center justify-center rounded-full bg-white/15 dark:bg-gold/15 sm:flex"><Zap className="size-8 fill-current" aria-hidden /></span>
            <div>
              <h2 className="text-3xl font-black italic leading-none tracking-tight sm:text-4xl">{sale.title || t('title')}</h2>
              <p className="mt-1 text-lg font-extrabold italic text-white/90 dark:text-gold-light sm:text-xl">{sale.discountLabel || t('upTo')}</p>
              <p className="mt-1 text-sm text-white/80 dark:text-muted-foreground">{sale.subtitle || t('subtitle')}</p>
            </div>
          </div>
          <Countdown endsAt={sale.endsAt} serverTime={data.serverTime} className="justify-start lg:justify-center" />
          <Link href={sale.ctaUrl || '/deals'} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-primary shadow transition hover:brightness-95 dark:bg-gold-gradient dark:text-white dark:hover:brightness-110">
            {t('viewAll')}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
