import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CartPage } from '@/components/cart/cart-page';
import { apiGet } from '@/lib/api-server';
import type { PublicSettings } from '@/lib/api-types';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'cart' }))('title'), robots: { index: false } };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const settings = await apiGet<PublicSettings>('/settings/public', { revalidate: 120 });
  return <CartPage freeDeliveryFrom={settings?.['shipping.config']?.defaultFreeShippingThreshold} />;
}
