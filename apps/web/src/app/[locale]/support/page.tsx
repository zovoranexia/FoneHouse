import type { Metadata } from 'next';
import { ChevronDown } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'support' }))('title') };
}

export default async function SupportPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('support');
  const faqs = [1, 2, 3, 4, 5, 6] as const;
  const policies = [
    ['shipping', t('shippingTitle'), t('shippingText')],
    ['returns', t('returnsTitle'), t('returnsText')],
    ['warranty', t('warrantyTitle'), t('warrantyText')],
    ['privacy', t('privacyTitle'), t('privacyText')],
    ['terms', t('termsTitle'), t('termsText')],
  ] as const;

  return (
    <div className="container-shop max-w-4xl py-10">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-2 text-muted-foreground">{t('intro')}</p>

      <section id="faqs" className="mt-10 scroll-mt-32">
        <h2 className="mb-4 text-2xl font-bold">{t('faqsTitle')}</h2>
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {faqs.map((n) => (
            <details key={n} className="group px-5 py-4 open:bg-muted/40">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                {t(`q${n}`)}
                <ChevronDown className="size-4 shrink-0 text-gold transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t(`a${n}`)}</p>
            </details>
          ))}
        </div>
      </section>

      {policies.map(([id, title, text]) => (
        <section key={id} id={id} className="mt-10 scroll-mt-32">
          <h2 className="mb-3 text-2xl font-bold">{title}</h2>
          <p className="leading-relaxed text-muted-foreground">{text}</p>
        </section>
      ))}
    </div>
  );
}
