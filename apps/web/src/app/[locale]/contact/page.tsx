import type { Metadata } from 'next';
import { ArrowRight, CircleHelp, Clock, MapPin, MessageCircle, Navigation, Package, Phone, Mail, type LucideIcon } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SocialTiles, socialEntries } from '@/components/common/social-links';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { PublicSettings } from '@/lib/api-types';
import type { Locale } from '@fonehaus/shared';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'contact' }))('title') };
}

interface Method {
  key: string;
  Icon: LucideIcon;
  label: string;
  title: string;
  hint?: string;
  action?: { label: string; href: string; external?: boolean };
}

const ring = 'flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:text-gold-light';

export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('contact');
  const tf = await getTranslations('footer');
  const tn = await getTranslations('nav');
  const settings = await apiGet<PublicSettings>('/settings/public', { revalidate: 120 });
  const contact = settings?.['store.contact'];
  const office = settings?.['store.office'];
  const hours = office?.openingHours?.[locale as Locale] || office?.openingHours?.en;
  const about = settings?.['store.profile']?.about?.[locale] || settings?.['store.profile']?.about?.en;
  const social = settings?.['store.social'];

  const phoneHref = contact?.phone ? `tel:${contact.phone.replace(/\s/g, '')}` : null;
  const waDigits = contact?.whatsapp?.replace(/\D/g, '');

  // Contact methods: only the ones that are filled in, then order help and the FAQs which are always there.
  const methods: Method[] = [];
  if (contact?.phone && phoneHref) methods.push({ key: 'phone', Icon: Phone, label: t('phone'), title: contact.phone, action: { label: t('callNow'), href: phoneHref } });
  if (waDigits) methods.push({ key: 'wa', Icon: MessageCircle, label: t('whatsapp'), title: contact?.whatsapp ?? '', action: { label: t('chatNow'), href: `https://wa.me/${waDigits}`, external: true } });
  if (contact?.supportEmail) methods.push({ key: 'email', Icon: Mail, label: t('email'), title: contact.supportEmail, action: { label: t('writeUs'), href: `mailto:${contact.supportEmail}` } });
  if (hours) methods.push({ key: 'hours', Icon: Clock, label: t('hours'), title: hours });
  methods.push({ key: 'order', Icon: Package, label: tn('trackOrder'), title: t('orderHelp'), action: { label: tn('trackOrder'), href: '/track-order' } });
  methods.push({ key: 'faq', Icon: CircleHelp, label: t('faqTitle'), title: t('faqText'), action: { label: t('faqLink'), href: '/support#faqs' } });

  const heroBtn = 'inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-bold transition';
  return (
    <>
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white">
        <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 -right-16 size-96 rounded-full bg-[#6b73ff]/30 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute right-[8%] top-1/2 hidden size-72 -translate-y-1/2 rounded-full border border-white/10 lg:block" />
        <span aria-hidden className="pointer-events-none absolute right-[8%] top-1/2 hidden size-48 -translate-y-1/2 translate-x-12 rounded-full border border-white/10 lg:block" />
        <div className="container-shop relative pb-20 pt-10 sm:pb-24 sm:pt-14">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#aab0ff]">FoneHaus</p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">{t('title')}</h1>
          <p className="mt-4 max-w-xl text-base text-white/85 sm:text-lg">{t('intro')}</p>
          {about && <p className="mt-3 max-w-2xl text-sm text-white/65">{about}</p>}
          <div className="mt-7 flex flex-wrap gap-3">
            {phoneHref && <a href={phoneHref} className={`${heroBtn} bg-white text-[#1d2399] hover:bg-white/90`}><Phone className="size-4" aria-hidden />{t('callNow')}</a>}
            {office?.mapUrl && <a href={office.mapUrl} target="_blank" rel="noopener noreferrer" className={`${heroBtn} border border-white/30 bg-white/10 text-white hover:bg-white/20`}><Navigation className="size-4" aria-hidden />{t('directions')}</a>}
          </div>
        </div>
      </section>

      <div className="container-shop relative z-10 -mt-10 pb-16">
        <div className="grid items-stretch gap-6 lg:grid-cols-[1.05fr_1fr]">
          {office?.addressLine && (
            <section aria-labelledby="visit-title" className="flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-card">
              {/* Decorative map panel */}
              <div aria-hidden className="relative h-56 shrink-0 overflow-hidden bg-[linear-gradient(135deg,#e7eaff,#cdd2ff)] dark:bg-[linear-gradient(135deg,#171c4a,#0f1338)] sm:h-64">
                <span className="absolute inset-0 opacity-60 [background-image:linear-gradient(rgba(33,39,176,0.12)_1px,transparent_1px),linear-gradient(90deg,rgba(33,39,176,0.12)_1px,transparent_1px)] [background-size:34px_34px]" />
                <span className="absolute -left-10 top-10 h-3 w-[120%] -rotate-12 rounded-full bg-white/70 dark:bg-white/10" />
                <span className="absolute -left-10 bottom-12 h-2.5 w-[120%] rotate-6 rounded-full bg-white/60 dark:bg-white/10" />
                <span className="absolute left-[18%] top-0 h-full w-2.5 rotate-12 bg-white/60 dark:bg-white/10" />
                <span className="absolute left-1/2 top-1/2 size-52 -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/20" />
                <span className="absolute left-1/2 top-1/2 size-32 -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/30 bg-primary/10" />
                <span className="absolute left-1/2 top-1/2 flex size-16 -translate-x-1/2 -translate-y-[60%] items-center justify-center rounded-full bg-[linear-gradient(135deg,#4b53f0,#1d2399)] text-white shadow-[0_12px_30px_-8px_rgba(29,35,153,0.8)] ring-4 ring-white/80 dark:ring-white/20">
                  <MapPin className="size-8" />
                </span>
                <span className="absolute left-1/2 top-1/2 mt-7 h-2 w-8 -translate-x-1/2 rounded-full bg-primary/30 blur-sm" />
              </div>
              <div className="flex flex-1 flex-col p-6 sm:p-8">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary dark:text-gold-light">{t('visit')}</p>
                <h2 id="visit-title" className="mt-2 text-2xl font-extrabold leading-snug">{office.name || office.addressLine}</h2>
                {office.name && <p className="mt-1 text-muted-foreground">{office.addressLine}</p>}
                {hours && <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground"><Clock className="mt-0.5 size-4 shrink-0 text-primary dark:text-gold-light" aria-hidden />{hours}</p>}
                {office.mapUrl && (
                  <a href={office.mapUrl} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex h-12 items-center justify-center gap-2 self-start rounded-xl bg-primary px-6 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary-hover">
                    <Navigation className="size-4" aria-hidden />{t('map')}
                  </a>
                )}
              </div>
            </section>
          )}

          <ul className="flex flex-col gap-4">
            {methods.map(({ key, Icon, label, title, action }) => (
              <li key={key} className="group flex flex-1 items-center gap-4 rounded-3xl border border-border bg-card p-5 shadow-card transition hover:border-primary/40">
                <span className={ring}><Icon className="size-5" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
                  <p className="mt-0.5 break-words font-bold leading-snug">{title}</p>
                </div>
                {action && (
                  action.external ? (
                    <a href={action.href} target="_blank" rel="noopener noreferrer" aria-label={action.label} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white dark:text-gold-light"><ArrowRight className="size-5" aria-hidden /></a>
                  ) : action.href.startsWith('/') ? (
                    <Link href={action.href} aria-label={action.label} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white dark:text-gold-light"><ArrowRight className="size-5" aria-hidden /></Link>
                  ) : (
                    <a href={action.href} aria-label={action.label} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white dark:text-gold-light"><ArrowRight className="size-5" aria-hidden /></a>
                  )
                )}
              </li>
            ))}
          </ul>
        </div>

        {socialEntries(social).length > 0 && (
          <section className="relative mt-8 overflow-hidden rounded-3xl bg-[linear-gradient(120deg,#080c3d,#1d2399)] px-6 py-10 text-center text-white sm:px-10" aria-label={tf('social')}>
            <span aria-hidden className="pointer-events-none absolute -left-16 -top-16 size-56 rounded-full bg-white/10 blur-3xl" />
            <span aria-hidden className="pointer-events-none absolute -bottom-20 -right-10 size-64 rounded-full bg-[#6b73ff]/30 blur-3xl" />
            <h2 className="relative text-2xl font-extrabold tracking-tight">{tf('social')}</h2>
            <p className="relative mx-auto mt-1 max-w-md text-sm text-white/75">{t('followText')}</p>
            <SocialTiles social={social} className="relative mt-7 text-foreground" />
          </section>
        )}
      </div>
    </>
  );
}
