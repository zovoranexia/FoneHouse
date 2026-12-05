import type { Metadata } from 'next';
import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SocialList, socialEntries } from '@/components/common/social-links';
import { apiGet } from '@/lib/api-server';
import type { PublicSettings } from '@/lib/api-types';
import type { Locale } from '@fonehaus/shared';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'contact' }))('title') };
}

export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('contact');
  const tf = await getTranslations('footer');
  const settings = await apiGet<PublicSettings>('/settings/public', { revalidate: 120 });
  const contact = settings?.['store.contact'];
  const office = settings?.['store.office'];
  const hours = office?.openingHours?.[locale as Locale] ?? office?.openingHours?.en;
  const about = settings?.['store.profile']?.about?.[locale] || settings?.['store.profile']?.about?.en;
  const social = settings?.['store.social'];

  const card = 'flex items-start gap-4 rounded-xl border border-border bg-card p-5';
  return (
    <div className="container-shop max-w-4xl py-10">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-2 text-muted-foreground">{t('intro')}</p>
      {about && <p className="mt-3 max-w-2xl text-sm text-muted-foreground">{about}</p>}

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {contact?.supportEmail && (
          <a href={`mailto:${contact.supportEmail}`} className={`${card} transition hover:border-gold`}>
            <Mail className="size-6 shrink-0 text-gold" aria-hidden />
            <span><span className="block text-sm text-muted-foreground">{t('email')}</span><span className="font-semibold">{contact.supportEmail}</span></span>
          </a>
        )}
        {contact?.phone && (
          <a href={`tel:${contact.phone.replace(/\s/g, '')}`} className={`${card} transition hover:border-gold`}>
            <Phone className="size-6 shrink-0 text-gold" aria-hidden />
            <span><span className="block text-sm text-muted-foreground">{t('phone')}</span><span className="font-semibold">{contact.phone}</span></span>
          </a>
        )}
        {office && (
          <div className={card}>
            <MapPin className="size-6 shrink-0 text-gold" aria-hidden />
            <span>
              <span className="block text-sm text-muted-foreground">{t('visit')}</span>
              <span className="block font-semibold">{office.name}</span>
              <span className="block text-sm">{office.addressLine}</span>
              {office.mapUrl && <a href={office.mapUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm font-medium text-primary hover:underline dark:text-gold-light">{t('map')} →</a>}
            </span>
          </div>
        )}
        {hours && (
          <div className={card}>
            <Clock className="size-6 shrink-0 text-gold" aria-hidden />
            <span><span className="block text-sm text-muted-foreground">{t('hours')}</span><span className="font-semibold">{hours}</span></span>
          </div>
        )}
        {socialEntries(social).length > 0 && (
          <div className={`${card} sm:col-span-2 flex-col`}>
            <span className="text-sm text-muted-foreground">{tf('social')}</span>
            <SocialList social={social} className="grid gap-3 sm:grid-cols-3 sm:space-y-0" />
          </div>
        )}
      </div>
      <p className="mt-8 text-sm text-muted-foreground">{t('orderHelp')}</p>
    </div>
  );
}
