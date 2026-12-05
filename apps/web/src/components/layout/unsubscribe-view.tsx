'use client';

import { MailX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api-client';

// One request per token: React's dev-mode double effect would otherwise unsubscribe twice and report the second 404 as a failure.
const attempts = new Map<string, Promise<boolean>>();

export function UnsubscribeView() {
  const t = useTranslations('newsletter');
  const e = useTranslations('errors');
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<'working' | 'done' | 'failed'>('working');

  useEffect(() => {
    if (token.length < 20) return setState('failed');
    let attempt = attempts.get(token);
    if (!attempt) {
      attempt = api('/newsletter/unsubscribe', { method: 'POST', body: { token }, noRetry: true }).then(() => true, () => false);
      attempts.set(token, attempt);
    }
    void attempt.then((ok) => setState(ok ? 'done' : 'failed'));
  }, [token]);

  return (
    <div className="container-shop flex min-h-[50vh] flex-col items-center justify-center gap-4 py-16 text-center">
      <MailX className="size-12 text-gold" strokeWidth={1.25} aria-hidden />
      <h1 className="text-2xl font-extrabold">{t('unsubTitle')}</h1>
      <p className="max-w-md text-muted-foreground" role="status">{state === 'working' ? t('unsubWorking') : state === 'done' ? t('unsubDone') : t('unsubFailed')}</p>
      <Button asChild variant="outline"><Link href="/">{e('goHome')}</Link></Button>
    </div>
  );
}
