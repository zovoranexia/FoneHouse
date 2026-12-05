'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Star } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/form';
import { Stars } from '@/components/ui/misc';
import { useAuth } from '@/hooks/use-auth';
import { Link } from '@/i18n/navigation';
import { api, errorMessage } from '@/lib/api-client';
import type { ReviewsResponse } from '@/lib/api-types';
import { cn, formatDate } from '@/lib/utils';

export function Reviews({ slug }: { slug: string }) {
  const t = useTranslations('product');
  const locale = useLocale();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(false);

  const { data } = useQuery({ queryKey: ['reviews', slug], queryFn: () => api<ReviewsResponse>(`/products/${slug}/reviews?limit=20`) });
  const submit = useMutation({
    mutationFn: () => api(`/products/${slug}/reviews`, { method: 'POST', body: { rating, title: title || undefined, body: body || undefined, locale } }),
    onSuccess: () => {
      setSent(true);
      void queryClient.invalidateQueries({ queryKey: ['reviews', slug] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const summary = data?.summary;
  return (
    <section id="reviews" className="scroll-mt-32" aria-labelledby="reviews-title">
      <h2 id="reviews-title" className="mb-5 flex items-center gap-3 text-2xl font-extrabold"><span aria-hidden className="h-7 w-1.5 rounded-full bg-[linear-gradient(180deg,#4b53f0,#1d2399)]" />{t('reviews')}</h2>
      <div className="grid gap-8 lg:grid-cols-[280px_1fr]">
        <div>
          {summary && summary.count > 0 && (
            <div className="rounded-3xl border border-border bg-card p-6 shadow-card">
              <p className="text-5xl font-extrabold text-primary dark:text-gold-light">{summary.average.toFixed(1)}</p>
              <Stars value={summary.average} size={18} />
              <p className="mt-1 text-sm text-muted-foreground">{t('reviewsCount', { count: summary.count })}</p>
              <ul className="mt-4 space-y-1.5" aria-hidden>
                {[5, 4, 3, 2, 1].map((n) => {
                  const count = summary.distribution[String(n)] ?? 0;
                  return (
                    <li key={n} className="flex items-center gap-2 text-xs">
                      <span className="w-3">{n}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-gold-gradient" style={{ width: `${(count / summary.count) * 100}%` }} /></span>
                      <span className="w-6 text-right text-muted-foreground">{count}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="mt-4 rounded-3xl border border-border bg-card p-6 shadow-card">
            <h3 className="mb-3 font-bold">{t('writeReview')}</h3>
            {!user ? (
              <Button asChild variant="outline" className="w-full"><Link href={`/login?next=${encodeURIComponent(`/product/${slug}`)}`}>{t('signInToReview')}</Link></Button>
            ) : sent ? (
              <p className="text-sm text-success" role="status">{t('reviewThanks')}</p>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); if (rating > 0) submit.mutate(); }} className="space-y-3">
                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium">{t('yourRating')}</legend>
                  <div className="flex gap-1" role="radiogroup" aria-label={t('yourRating')}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n}`} onClick={() => setRating(n)} className="rounded p-0.5">
                        <Star className={cn('size-7 transition', n <= rating ? 'fill-gold text-gold' : 'text-gold/40 hover:text-gold')} />
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div><Label htmlFor="rv-title">{t('reviewTitle')}</Label><Input id="rv-title" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} /></div>
                <div><Label htmlFor="rv-body">{t('reviewBody')}</Label><Textarea id="rv-body" value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} /></div>
                <Button type="submit" className="w-full" disabled={rating === 0} loading={submit.isPending}>{t('submitReview')}</Button>
              </form>
            )}
          </div>
        </div>

        <div>
          {!data || data.items.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-primary/30 bg-primary/[0.03] p-10 text-center text-muted-foreground">{t('noReviews')}</p>
          ) : (
            <ul className="space-y-3">
              {data.items.map((r) => (
                <li key={r.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Stars value={r.rating} />
                    {r.title && <h3 className="font-semibold">{r.title}</h3>}
                  </div>
                  {r.body && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{r.body}</p>}
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{r.author}</span>
                    <span>{formatDate(r.createdAt, locale)}</span>
                    {r.isVerifiedPurchase && <span className="inline-flex items-center gap-1 text-success"><BadgeCheck className="size-3.5" aria-hidden />{t('verifiedPurchase')}</span>}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
