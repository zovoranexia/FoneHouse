'use client';

import { ArrowRight, Hash, Mail, PackageSearch } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { useRouter } from '@/i18n/navigation';
import { rememberOrderContact } from '@/lib/order-access';
import { cn } from '@/lib/utils';

/**
 * Order number + the e-mail/phone used at checkout. The contact goes to sessionStorage, never the URL.
 * `compact` drops the heading block (the track page shows its own header band above the form).
 */
export function TrackForm({ initialOrderNumber = '', error, compact }: { initialOrderNumber?: string; error?: string | null; compact?: boolean }) {
  const t = useTranslations('order');
  const c = useTranslations('common');
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [contact, setContact] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const number = orderNumber.trim().toUpperCase();
    if (!/^FH-\d{6}-[A-Z0-9]{5}$/.test(number)) return setProblem(t('notFound'));
    if (contact.trim().length < 5) return setProblem(c('required'));
    setProblem(null);
    rememberOrderContact(number, contact.trim());
    router.push(`/order/${number}`);
  };

  const icon = 'pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-primary/70 dark:text-gold-light';
  return (
    <div className={cn('rounded-3xl border border-border bg-card p-6 shadow-card sm:p-9', compact && 'shadow-[0_24px_60px_-28px_rgb(33_39_176/0.45)]')}>
      {!compact && (
        <>
          <PackageSearch className="mb-3 size-10 text-gold" strokeWidth={1.4} aria-hidden />
          <h1 className="text-2xl font-extrabold">{t('trackTitle')}</h1>
          <p className="mt-1 mb-6 text-sm text-muted-foreground">{t('trackIntro')}</p>
        </>
      )}
      <form onSubmit={submit} className="space-y-5" noValidate>
        <Field label={t('orderNumberLabel')} htmlFor="track-number">
          <div className="relative">
            <Hash className={icon} aria-hidden />
            <Input id="track-number" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value.toUpperCase())} placeholder="FH-261124-7K2QX" autoComplete="off" spellCheck={false} className="h-12 pl-11 font-mono tracking-wide" />
          </div>
        </Field>
        <Field label={t('contactLabel')} htmlFor="track-contact" hint={t('contactHint')}>
          <div className="relative">
            <Mail className={icon} aria-hidden />
            <Input id="track-contact" value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="email" className="h-12 pl-11" />
          </div>
        </Field>
        {(problem || error) && <p role="alert" className="rounded-xl border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{problem ?? error}</p>}
        <Button type="submit" size="lg" className="h-12 w-full text-base">
          {t('find')}
          <ArrowRight aria-hidden />
        </Button>
      </form>
    </div>
  );
}
