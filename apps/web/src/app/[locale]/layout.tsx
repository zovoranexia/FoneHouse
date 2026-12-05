import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { LOCALE_META, type Locale } from '@fonehaus/shared';
import { CartDrawer } from '@/components/cart/cart-drawer';
import { AnnouncementBar } from '@/components/layout/announcement-bar';
import { BackToTop } from '@/components/layout/back-to-top';
import { Footer } from '@/components/layout/footer';
import { Header } from '@/components/layout/header';
import { UtilityBar } from '@/components/layout/utility-bar';
import { Providers } from '@/components/providers';
import { routing } from '@/i18n/routing';
import { apiGet } from '@/lib/api-server';
import type { AnnouncementData, CategoryData, PublicSettings } from '@/lib/api-types';
import { SITE_URL } from '@/lib/utils';
import '../globals.css';

const inter = Inter({ subsets: ['latin', 'latin-ext'], variable: '--font-inter', display: 'swap' });
// The serif is reserved for the FONEHAUS wordmark; the script face for the hero tagline only.

// Data comes from the API on every request (with the Next.js data cache in front), never from build time.
export const dynamic = 'force-dynamic';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'footer' });
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: 'FoneHaus — shop.fonehaus.tl', template: '%s | FoneHaus' },
    description: t('tagline'),
    applicationName: 'FoneHaus',
    openGraph: { type: 'website', siteName: 'FoneHaus', locale: LOCALE_META[locale as Locale]?.htmlLang },
    icons: { icon: [{ url: '/brand/icon-32.png', sizes: '32x32' }, { url: '/brand/icon-192.png', sizes: '192x192' }], apple: '/brand/icon-180.png' },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#2127b0' },
    { media: '(prefers-color-scheme: dark)', color: '#070a22' },
  ],
};

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const [categories, announcements, settings, t] = await Promise.all([
    apiGet<CategoryData[]>('/categories', { locale, revalidate: 60 }),
    apiGet<AnnouncementData[]>('/announcements', { locale, revalidate: 60 }),
    apiGet<PublicSettings>('/settings/public', { revalidate: 120 }),
    getTranslations('common'),
  ]);
  const contact = settings?.['store.contact'];

  return (
    <html lang={LOCALE_META[locale as Locale].htmlLang} suppressHydrationWarning className={`${inter.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider>
          <Providers locale={locale}>
            <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-gold-gradient focus:px-4 focus:py-2 focus:font-semibold focus:text-white">
              {t('skipToContent')}
            </a>
            <AnnouncementBar announcements={announcements ?? []} />
            <UtilityBar email={contact?.supportEmail} phone={contact?.phone} />
            <Header categories={categories ?? []} />
            <main id="main" className="flex-1">
              {children}
            </main>
            <Footer settings={settings} />
            <CartDrawer />
            <BackToTop label={t('backToTop')} />
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
