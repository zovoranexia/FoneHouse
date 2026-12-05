import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { OrderView } from '@/components/order/order-view';

// Personal page: never indexed, never cached.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OrderPage({ params, searchParams }: { params: Promise<{ locale: string; orderNumber: string }>; searchParams: Promise<{ new?: string }> }) {
  const { locale, orderNumber } = await params;
  const { new: isNew } = await searchParams;
  setRequestLocale(locale);
  return <OrderView orderNumber={orderNumber.toUpperCase()} isNew={isNew === '1'} />;
}
