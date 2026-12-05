'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('errors');
  const c = useTranslations('common');
  return (
    <div className="container-shop flex min-h-[55vh] flex-col items-center justify-center gap-4 py-16 text-center">
      <TriangleAlert className="size-14 text-promo" strokeWidth={1.25} aria-hidden />
      <h1 className="text-3xl font-extrabold">{t('errorTitle')}</h1>
      <p className="max-w-md text-muted-foreground">{t('errorText')}</p>
      <Button onClick={reset}>{c('retry')}</Button>
    </div>
  );
}
