import type { Metadata } from 'next';
import { ArrowRight, ChevronDown, CircleHelp, FileText, Headset, Lock, Phone, RotateCcw, ShieldCheck, Truck, type LucideIcon } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { PublicSettings } from '@/lib/api-types';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'support' }))('title') };
}

export default async function SupportPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('support');
  const tn = await getTranslations('nav');
  const settings = await apiGet<PublicSettings>('/settings/public', { revalidate: 120 });
  const phone = settings?.['store.contact']?.phone;

  const faqs = [1, 2, 3, 4, 5, 6] as const;
  const policies: Array<{ id: string; Icon: LucideIcon; title: string; text: string }> = [
    { id: 'shipping', Icon: Truck, title: t('shippingTitle'), text: t('shippingText') },
    { id: 'returns', Icon: RotateCcw, title: t('returnsTitle'), text: t('returnsText') },
    { id: 'warranty', Icon: ShieldCheck, title: t('warrantyTitle'), text: t('warrantyText') },
    { id: 'privacy', Icon: Lock, title: t('privacyTitle'), text: t('privacyText') },
    { id: 'terms', Icon: FileText, title: t('termsTitle'), text: t('termsText') },
  ];
  const quick = [{ id: 'faqs', Icon: CircleHelp, title: t('faqsTitle') }, ...policies.map(({ id, Icon, title }) => ({ id, Icon, title }))];

  return (
    <>
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white">
        <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 -right-16 size-96 rounded-full bg-[#6b73ff]/30 blur-3xl" />
        <div className="container-shop relative max-w-3xl py-14 text-center sm:py-20">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
            <Headset className="size-6" aria-hidden />
          </span>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl">{t('title')}</h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-white/85 sm:text-lg">{t('intro')}</p>
        </div>
      </section>

      <div className="container-shop relative z-10 -mt-10 max-w-5xl pb-16">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {quick.map(({ id, Icon, title }) => (
            <li key={id}>
              <a href={`#${id}`} className="group flex h-full flex-col items-center gap-3 rounded-2xl border border-border bg-card p-5 text-center shadow-card transition hover:-translate-y-1 hover:border-primary/50">
                <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white dark:text-gold-light">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="text-sm font-bold leading-tight">{title}</span>
              </a>
            </li>
          ))}
        </ul>

        <section id="faqs" className="mt-16 scroll-mt-32">
          <h2 className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">{t('faqsTitle')}</h2>
          <div className="mx-auto mt-8 max-w-3xl space-y-3">
            {faqs.map((n) => (
              <details key={n} className="group rounded-2xl border border-border bg-card shadow-sm transition open:border-primary/40 open:shadow-card">
                <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary dark:text-gold-light">{n}</span>
                  <span className="flex-1">{t(`q${n}`)}</span>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-primary transition group-open:rotate-180 group-open:border-primary/40 group-open:bg-primary/10 dark:text-gold-light">
                    <ChevronDown className="size-4" aria-hidden />
                  </span>
                </summary>
                <p className="px-5 pb-5 pl-[4.25rem] text-sm leading-relaxed text-muted-foreground">{t(`a${n}`)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-16">
          <h2 className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">{t('policiesTitle')}</h2>
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {policies.map(({ id, Icon, title, text }) => (
              <article key={id} id={id} className="scroll-mt-32 rounded-3xl border border-border bg-card p-7 shadow-card">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:text-gold-light">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-xl font-extrabold tracking-tight">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </article>
            ))}

            <aside className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-[linear-gradient(120deg,#080c3d,#1d2399)] p-7 text-white shadow-card">
              <span aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[#6b73ff]/30 blur-3xl" />
              <div className="relative">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
                  <Headset className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-xl font-extrabold tracking-tight">{t('helpTitle')}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/80">{t('helpText')}</p>
              </div>
              <div className="relative mt-6 flex flex-wrap gap-3">
                <Button asChild size="sm" className="bg-white text-primary hover:bg-white/90 dark:bg-white dark:bg-none dark:text-primary">
                  <Link href="/contact">
                    {tn('contact')}
                    <ArrowRight aria-hidden />
                  </Link>
                </Button>
                {phone && (
                  <Button asChild size="sm" variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10 dark:text-white">
                    <a href={`tel:${phone.replace(/\s/g, '')}`}>
                      <Phone aria-hidden />
                      {phone}
                    </a>
                  </Button>
                )}
              </div>
            </aside>
          </div>
        </section>
      </div>
    </>
  );
}
