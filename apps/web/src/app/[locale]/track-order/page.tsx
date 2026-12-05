import type { Metadata } from 'next';
import { ArrowRight, Hash, LifeBuoy, Mail, PackageCheck, PackageSearch } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { TrackForm } from '@/components/order/track-form';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'order' }))('trackTitle'), robots: { index: false } };
}

export default async function TrackOrderPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ order?: string }> }) {
  const { locale } = await params;
  const { order } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations('order');
  const tn = await getTranslations('nav');
  const steps = [
    { Icon: Hash, title: t('trackStep1'), text: t('trackStep1Text') },
    { Icon: Mail, title: t('trackStep2'), text: t('trackStep2Text') },
    { Icon: PackageCheck, title: t('trackStep3'), text: t('trackStep3Text') },
  ];

  return (
    <>
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white">
        <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 -right-16 size-96 rounded-full bg-[#6b73ff]/30 blur-3xl" />
        <div className="container-shop relative max-w-3xl py-14 text-center sm:py-20">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
            <PackageSearch className="size-6" aria-hidden />
          </span>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl">{t('trackTitle')}</h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-white/85 sm:text-lg">{t('trackIntro')}</p>
        </div>
      </section>

      <div className="container-shop relative z-10 -mt-12 max-w-3xl pb-16">
        <div className="mx-auto max-w-xl">
          <TrackForm compact initialOrderNumber={order ?? ''} />
        </div>

        <section className="mt-16">
          <h2 className="text-center text-2xl font-extrabold tracking-tight">{t('trackHowTitle')}</h2>
          <ol className="mt-8 grid gap-5 sm:grid-cols-3">
            {steps.map(({ Icon, title, text }, i) => (
              <li key={title} className="relative flex flex-col items-center rounded-3xl border border-border bg-card p-6 text-center shadow-card">
                <span className="absolute -top-3 flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground ring-4 ring-background">{i + 1}</span>
                <span className="mt-2 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary dark:text-gold-light">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 font-bold leading-snug">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <aside className="mt-10 flex flex-col items-center gap-4 rounded-3xl border border-border bg-muted/60 px-6 py-8 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary dark:text-gold-light">
            <LifeBuoy className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">{t('trackHelpTitle')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('trackHelpText')}</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/contact">
              {tn('contact')}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </aside>
      </div>
    </>
  );
}
