import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { TrackForm } from '@/components/order/track-form';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'order' }))('trackTitle'), robots: { index: false } };
}

export default async function TrackOrderPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ order?: string }> }) {
  const { locale } = await params;
  const { order } = await searchParams;
  setRequestLocale(locale);
  return (
    <div className="container-shop max-w-xl py-12">
      <TrackForm initialOrderNumber={order ?? ''} />
    </div>
  );
}
