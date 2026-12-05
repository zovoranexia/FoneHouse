'use client';

import { CheckCircle2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { api } from '@/lib/api-client';

export function NewsletterForm() {
  const t = useTranslations('footer');
  const c = useTranslations('common');
  const locale = useLocale();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error' | 'invalid'>('idle');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setState('invalid');
    setState('loading');
    try {
      await api('/newsletter/subscribe', { method: 'POST', body: { email, locale } });
      setState('done');
      setEmail('');
    } catch {
      setState('error');
    }
  }

  if (state === 'done') {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 p-3 text-sm text-success" role="status">
        <CheckCircle2 className="size-5 shrink-0" aria-hidden />
        {t('subscribed')}
      </p>
    );
  }
  return (
    <form onSubmit={submit} noValidate>
      <div className="flex gap-2">
        <Input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setState('idle'); }} placeholder={t('newsletterPlaceholder')} aria-label={t('newsletterPlaceholder')} aria-invalid={state === 'invalid'} autoComplete="email" className="min-w-0" />
        <Button type="submit" loading={state === 'loading'}>{t('subscribe')}</Button>
      </div>
      {state === 'invalid' && <p role="alert" className="mt-2 text-xs text-promo">{c('invalidEmail')}</p>}
      {state === 'error' && <p role="alert" className="mt-2 text-xs text-promo">{t('subscribeFailed')}</p>}
    </form>
  );
}
