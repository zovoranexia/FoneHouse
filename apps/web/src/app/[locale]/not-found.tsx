import { Compass } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default function NotFound() {
  const t = useTranslations('errors');
  return (
    <div className="container-shop flex min-h-[55vh] flex-col items-center justify-center gap-4 py-16 text-center">
      <Compass className="size-14 text-gold" strokeWidth={1.25} aria-hidden />
      <h1 className="text-3xl font-extrabold">{t('notFoundTitle')}</h1>
      <p className="max-w-md text-muted-foreground">{t('notFoundText')}</p>
      <Button asChild><Link href="/">{t('goHome')}</Link></Button>
    </div>
  );
}
