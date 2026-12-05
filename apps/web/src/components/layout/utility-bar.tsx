import { Mail, MapPin, Phone } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { LanguageSwitcher } from './language-switcher';
import { ThemeToggle } from './theme-toggle';

/** Top strip: support contact on the left; currency, language, theme and order tracking on the right. */
export async function UtilityBar({ email, phone }: { email?: string; phone?: string }) {
  const t = await getTranslations();
  return (
    <div className="on-navy hidden border-b border-border bg-utility text-xs text-muted-foreground md:block">
      <div className="container-shop flex h-9 items-center justify-between">
        <div className="flex items-center gap-5">
          {email && (
            <a href={`mailto:${email}`} className="inline-flex items-center gap-1.5 hover:text-foreground" aria-label={`${t('utility.email')}: ${email}`}>
              <Mail className="size-3.5" aria-hidden />
              {email}
            </a>
          )}
          {phone && (
            <a href={`tel:${phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1.5 hover:text-foreground" aria-label={`${t('utility.phone')}: ${phone}`}>
              <Phone className="size-3.5" aria-hidden />
              {phone}
            </a>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2 font-medium text-foreground" title={t('utility.currency')}>
            $ USD
          </span>
          <LanguageSwitcher />
          <ThemeToggle />
          <Link href="/track-order" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-muted hover:text-foreground">
            <MapPin className="size-3.5" aria-hidden />
            {t('nav.trackOrder')}
          </Link>
        </div>
      </div>
    </div>
  );
}
