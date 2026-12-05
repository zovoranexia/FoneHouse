import { Facebook, Globe, Instagram, Linkedin, Twitter, Youtube, type LucideIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Logo } from '@/components/common/logo';
import { PaymentLogo } from '@/components/common/payment-logo';
import { Link } from '@/i18n/navigation';
import type { PublicSettings } from '@/lib/api-types';
import { SOCIAL_KEYS } from '@/lib/site';
import { NewsletterForm } from './newsletter-form';

const SOCIAL_ICON: Record<string, LucideIcon> = { facebook: Facebook, instagram: Instagram, youtube: Youtube, x: Twitter, linkedin: Linkedin, pinterest: Globe };

export async function Footer({ settings }: { settings: PublicSettings | null }) {
  const t = await getTranslations('footer');
  const n = await getTranslations('nav');
  const social = settings?.['store.social'] ?? {};
  const socialLinks = SOCIAL_KEYS.filter((k) => social[k]).map((k) => ({ key: k, url: social[k]!, Icon: SOCIAL_ICON[k] ?? Globe }));

  const col = 'space-y-2.5 text-sm text-muted-foreground';
  const a = 'hover:text-foreground transition-colors';
  return (
    <footer className="on-navy mt-16 border-t border-border bg-footer">
      <div className="container-shop grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.6fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm text-muted-foreground">{t('tagline')}</p>
          {socialLinks.length > 0 && (
            <ul className="mt-5 flex gap-2" aria-label={t('social')}>
              {socialLinks.map(({ key, url, Icon }) => (
                <li key={key}>
                  <a href={url} target="_blank" rel="noopener noreferrer" aria-label={key} className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground transition hover:border-gold hover:text-gold">
                    <Icon className="size-4" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-label={t('shop')}>
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider">{t('shop')}</h2>
          <ul className={col}>
            <li><Link className={a} href="/store">{t('allProducts')}</Link></li>
            <li><Link className={a} href="/store?newArrival=true">{n('newArrivals')}</Link></li>
            <li><Link className={a} href="/store?sort=popular">{t('bestSellers')}</Link></li>
            <li><Link className={a} href="/deals">{n('deals')}</Link></li>
            <li><Link className={a} href="/brands">{n('brands')}</Link></li>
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

      <div className="border-t border-border">
        <div className="container-shop flex flex-col items-center justify-between gap-4 py-5 text-xs text-muted-foreground md:flex-row">
          <p>{t('rights', { year: new Date().getFullYear() })}</p>
          <ul className="flex flex-wrap items-center justify-center gap-2" aria-label={t('paymentMethods')}>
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
                <PaymentLogo method={key} label={label} />
              </li>
            ))}
          </ul>
          <ul className="flex items-center gap-4">
            <li><Link className={a} href="/support#privacy">{t('privacy')}</Link></li>
            <li><Link className={a} href="/support#terms">{t('terms')}</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
