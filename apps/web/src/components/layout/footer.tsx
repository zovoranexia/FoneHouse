import { Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Logo } from '@/components/common/logo';
import { PaymentLogo } from '@/components/common/payment-logo';
import { SocialIcons } from '@/components/common/social-links';
import { Link } from '@/i18n/navigation';
import type { PublicSettings } from '@/lib/api-types';
import { NewsletterForm } from './newsletter-form';

export async function Footer({ settings }: { settings: PublicSettings | null }) {
  const t = await getTranslations('footer');
  const n = await getTranslations('nav');
  const locale = await getLocale();
  const social = settings?.['store.social'];
  const profile = settings?.['store.profile'];
  const contact = settings?.['store.contact'];
  const office = settings?.['store.office'];
  const about = profile?.about?.[locale] || profile?.about?.en || t('tagline');

  const col = 'space-y-2.5 text-sm text-muted-foreground';
  const a = 'hover:text-foreground transition-colors';
  return (
    <footer className="on-navy mt-16 border-t border-border bg-footer">
      <div className="container-shop grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.6fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-sm text-muted-foreground">{about}</p>
          <ul className="mt-5 space-y-2.5 text-sm text-muted-foreground">
            {office?.addressLine && (
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-gold-light" aria-hidden />
                {office.mapUrl ? (
                  <a className="hover:text-foreground transition-colors" href={office.mapUrl} target="_blank" rel="noopener noreferrer">
                    {office.addressLine}
                  </a>
                ) : (
                  <span>{office.addressLine}</span>
                )}
              </li>
            )}
            {contact?.phone && (
              <li className="flex items-center gap-2.5">
                <Phone className="size-4 shrink-0 text-gold-light" aria-hidden />
                <a className="hover:text-foreground transition-colors" href={`tel:${contact.phone.replace(/\s/g, '')}`}>{contact.phone}</a>
              </li>
            )}
            {contact?.supportEmail && (
              <li className="flex items-center gap-2.5">
                <Mail className="size-4 shrink-0 text-gold-light" aria-hidden />
                <a className="hover:text-foreground transition-colors" href={`mailto:${contact.supportEmail}`}>{contact.supportEmail}</a>
              </li>
            )}
          </ul>
          <SocialIcons social={social} label={t('social')} className="mt-5" onDark />
        </div>

        <nav aria-label={t('shop')}>
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider">{t('shop')}</h2>
          <ul className={col}>
            <li><Link className={a} href="/store">{t('allProducts')}</Link></li>
            <li><Link className={a} href="/store?newArrival=true">{n('newArrivals')}</Link></li>
            <li><Link className={a} href="/store?sort=popular">{t('bestSellers')}</Link></li>
            <li><Link className={a} href="/deals">{n('deals')}</Link></li>
            <li><Link className={a} href="/brands">{n('brands')}</Link></li>
            <li><Link className={a} href="/rewards">{t('rewards')}</Link></li>
          </ul>
        </nav>

        <nav aria-label={t('support')}>
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider">{t('support')}</h2>
          <ul className={col}>
            <li><Link className={a} href="/track-order">{n('trackOrder')}</Link></li>
            <li><Link className={a} href="/support#faqs">{t('faqs')}</Link></li>
            <li><Link className={a} href="/support#shipping">{t('shippingDelivery')}</Link></li>
            <li><Link className={a} href="/support#returns">{t('returns')}</Link></li>
            <li><Link className={a} href="/support#warranty">{t('warranty')}</Link></li>
            <li><Link className={a} href="/contact">{n('contact')}</Link></li>
          </ul>
        </nav>

        <div>
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider">{t('newsletterTitle')}</h2>
          <p className="mb-4 text-sm text-muted-foreground">{t('newsletterText')}</p>
          <div className="on-light"><NewsletterForm /></div>
        </div>
      </div>

      <div className="container-shop pb-8">
        <div className="relative flex flex-col items-center gap-4 overflow-hidden rounded-2xl bg-[linear-gradient(100deg,rgb(255_255_255/0.07),rgb(255_255_255/0.02))] px-5 py-4 ring-1 ring-inset ring-white/10 lg:flex-row lg:justify-between lg:gap-8">
          <span aria-hidden className="pointer-events-none absolute -left-10 -top-16 size-44 rounded-full bg-[#4b53f0]/25 blur-3xl" />
          <p className="relative flex items-center gap-2.5 text-sm font-bold uppercase tracking-wider">
            <span className="flex size-8 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
              <ShieldCheck className="size-4 text-[#aab0ff]" aria-hidden />
            </span>
            {t('paymentMethods')}
          </p>
          <ul className="relative flex flex-wrap items-center justify-center gap-2.5 lg:justify-end" aria-label={t('paymentMethods')}>
            {(
              [
                ['BANK_TRANSFER', t('bankTransfer')],
                ['PAYPAL', 'PayPal'],
                ['TPAY', 'T-Pay'],
                ['MOSAN', 'Mosan'],
                ['CASH_AT_OFFICE', t('cashAtOffice')],
              ] as const
            ).map(([key, label]) => (
              <li key={key}>
                <PaymentLogo method={key} label={label} onDark />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="container-shop flex flex-col items-center justify-between gap-3 py-5 text-xs text-muted-foreground sm:flex-row">
          <p>{t('rights', { year: new Date().getFullYear() })}</p>
          <ul className="flex items-center gap-4">
            <li><Link className={a} href="/support#privacy">{t('privacy')}</Link></li>
            <li><Link className={a} href="/support#terms">{t('terms')}</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
