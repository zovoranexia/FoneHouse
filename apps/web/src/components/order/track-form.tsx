'use client';

import { PackageSearch } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { useRouter } from '@/i18n/navigation';
import { rememberOrderContact } from '@/lib/order-access';

/** Order number + the e-mail/phone used at checkout. The contact goes to sessionStorage, never the URL. */
export function TrackForm({ initialOrderNumber = '', error }: { initialOrderNumber?: string; error?: string | null }) {
  const t = useTranslations('order');
  const c = useTranslations('common');
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [contact, setContact] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const number = orderNumber.trim().toUpperCase();
    if (!/^VNV-\d{6}-[A-Z0-9]{5}$/.test(number)) return setProblem(t('notFound'));
    if (contact.trim().length < 5) return setProblem(c('required'));
    setProblem(null);
    rememberOrderContact(number, contact.trim());
    router.push(`/order/${number}`);
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-8">
      <PackageSearch className="mb-3 size-10 text-gold" strokeWidth={1.4} aria-hidden />
      <h1 className="text-2xl font-extrabold">{t('trackTitle')}</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">{t('trackIntro')}</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t('orderNumberLabel')} htmlFor="track-number">
          <Input id="track-number" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value.toUpperCase())} placeholder="VNV-261124-7K2QX" autoComplete="off" spellCheck={false} className="font-mono tracking-wide" />
        </Field>
        <Field label={t('contactLabel')} htmlFor="track-contact" hint={t('contactHint')}>
          <Input id="track-contact" value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="email" />
        </Field>
        {(problem || error) && <p role="alert" className="rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{problem ?? error}</p>}
        <Button type="submit" size="lg" className="w-full">{t('find')}</Button>
      </form>
    </div>
  );
}
