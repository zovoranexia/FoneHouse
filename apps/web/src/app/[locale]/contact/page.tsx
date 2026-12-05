import type { Metadata } from 'next';
import { ArrowRight, Clock, Mail, MapPin, Package, Phone, type LucideIcon } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SocialTiles, socialEntries } from '@/components/common/social-links';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { PublicSettings } from '@/lib/api-types';
import type { Locale } from '@fonehaus/shared';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'contact' }))('title') };
}

interface InfoCard {
  key: string;
  Icon: LucideIcon;
  label: string;
  title: string;
  lines?: string[];
  action?: { label: string; href: string; external?: boolean };
}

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

  // Equal-height information cards: phone, visit, then e-mail / opening hours when they are filled in.
  const cards: InfoCard[] = [];
  if (contact?.phone) cards.push({ key: 'phone', Icon: Phone, label: t('phone'), title: contact.phone, action: { label: t('callNow'), href: `tel:${contact.phone.replace(/\s/g, '')}` } });
  if (office?.addressLine) {
    cards.push({
      key: 'visit',
      Icon: MapPin,
      label: t('visit'),
      title: office.name || office.addressLine,
      lines: office.name ? [office.addressLine] : [],
      action: office.mapUrl ? { label: t('map'), href: office.mapUrl, external: true } : undefined,
    });
  }
  if (contact?.supportEmail) cards.push({ key: 'email', Icon: Mail, label: t('email'), title: contact.supportEmail, action: { label: t('writeUs'), href: `mailto:${contact.supportEmail}` } });
  if (hours) cards.push({ key: 'hours', Icon: Clock, label: t('hours'), title: hours });
  if (cards.length < 3) cards.push({ key: 'order', Icon: Package, label: tn('trackOrder'), title: t('orderHelp'), action: { label: tn('trackOrder'), href: '/track-order' } });
  const cols = cards.length >= 4 ? 'lg:grid-cols-4' : cards.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2';

  return (
    <>
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white">
        <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 -right-16 size-96 rounded-full bg-[#6b73ff]/30 blur-3xl" />
        <div className="container-shop relative max-w-3xl py-14 text-center sm:py-20">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-white/70">FoneHaus</p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">{t('title')}</h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-white/85 sm:text-lg">{t('intro')}</p>
          {about && <p className="mx-auto mt-3 max-w-2xl text-sm text-white/65">{about}</p>}
        </div>
      </section>

      <div className="container-shop relative z-10 -mt-10 max-w-5xl pb-16">
        <ul className={`grid gap-5 sm:grid-cols-2 ${cols}`}>
          {cards.map(({ key, Icon, label, title, lines, action }) => (
            <li key={key} className="flex flex-col items-center rounded-3xl border border-border bg-card p-7 text-center shadow-card transition hover:-translate-y-1">
              <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary dark:text-gold-light">
                <Icon className="size-6" aria-hidden />
              </span>
              <span className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</span>
              <span className="mt-2 text-lg font-extrabold leading-snug">{title}</span>
              {lines?.map((l) => (
                <span key={l} className="mt-1 text-sm text-muted-foreground">{l}</span>
              ))}
              {action && (
                <div className="mt-auto pt-6">
                <Button asChild variant="outline" size="sm">
                  {action.external ? (
                    <a href={action.href} target="_blank" rel="noopener noreferrer">
                      {action.label}
                      <ArrowRight aria-hidden />
                    </a>
                  ) : action.href.startsWith('/') ? (
                    <Link href={action.href}>
                      {action.label}
                      <ArrowRight aria-hidden />
                    </Link>
                  ) : (
                    <a href={action.href}>
                      {action.label}
                      <ArrowRight aria-hidden />
                    </a>
                  )}
                </Button>
                </div>
              )}
            </li>
          ))}
        </ul>

        {socialEntries(social).length > 0 && (
          <section className="mt-10 rounded-3xl border border-border bg-muted/60 px-6 py-9 text-center sm:px-10" aria-label={tf('social')}>
            <h2 className="text-xl font-extrabold tracking-tight">{tf('social')}</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{t('followText')}</p>
            <SocialTiles social={social} className="mt-7" />
          </section>
        )}
      </div>
    </>
  );
}
