'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { cn, pad2, splitDuration } from '@/lib/utils';

/**
 * Countdown to `endsAt`, corrected for the visitor's clock: the API sends its own time (`serverTime`), and the offset
 * between that and the browser clock is applied, so a wrong device clock cannot make a sale look longer or shorter.
 * Renders placeholders until mounted so server and client markup agree (no hydration mismatch).
 */
export function useCountdown(endsAt: string, serverTime: string) {
  const [state, setState] = useState<{ ms: number } | null>(null);
  useEffect(() => {
    const offset = new Date(serverTime).getTime() - Date.now();
    const end = new Date(endsAt).getTime();
    const tick = () => setState({ ms: end - (Date.now() + offset) });
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [endsAt, serverTime]);
  return state === null ? null : Math.max(0, state.ms);
}

export function Countdown({ endsAt, serverTime, className, tone = 'box' }: { endsAt: string; serverTime: string; className?: string; tone?: 'box' | 'inline' }) {
  const t = useTranslations('flash');
  const ms = useCountdown(endsAt, serverTime);
  const parts = ms === null ? null : splitDuration(ms);
  const units = [
    ['days', t('days')],
    ['hours', t('hours')],
    ['minutes', t('minutes')],
    ['seconds', t('seconds')],
  ] as const;

  if (tone === 'inline') {
    return (
      <span className={cn('font-mono font-bold tabular-nums', className)} suppressHydrationWarning>
        {parts ? `${parts.days > 0 ? `${parts.days}d ` : ''}${pad2(parts.hours)}:${pad2(parts.minutes)}:${pad2(parts.seconds)}` : '--:--:--'}
      </span>
    );
  }
  return (
    <div className={cn('flex items-stretch gap-2 sm:gap-3', className)} role="timer" aria-live="off" aria-label={parts ? t('countdown', parts) : t('title')}>
      {units.map(([key, label]) => (
        <div key={key} className="flex w-[62px] flex-col items-center justify-center rounded-xl border border-white/25 bg-white px-1 py-2 text-[#111827] shadow-sm dark:border-gold/40 dark:bg-[#0d0d10] dark:text-white sm:w-[72px]">
          <span className="text-2xl font-extrabold leading-none tabular-nums sm:text-3xl" suppressHydrationWarning>{parts ? pad2(parts[key]) : '--'}</span>
          <span className="mt-1 text-[10px] font-medium text-[#6b7280] dark:text-white/60">{label}</span>
        </div>
      ))}
    </div>
  );
}
