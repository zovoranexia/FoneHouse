import { useLocale } from 'next-intl';
import { cn, formatMoney } from '@/lib/utils';

/** Current price in bold, the original price struck through when there is a discount. */
export function Price({ price, compareAt, size = 'md', className }: { price: number | null; compareAt?: number | null; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  const locale = useLocale();
  const main = { sm: 'text-base', md: 'text-lg', lg: 'text-2xl', xl: 'text-3xl' }[size];
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-2', className)}>
      <span className={cn('font-extrabold tabular-nums text-foreground', main)}>{formatMoney(price, locale)}</span>
      {compareAt != null && price != null && compareAt > price && (
        <>
          <s className="text-sm tabular-nums text-muted-foreground" aria-hidden>
            {formatMoney(compareAt, locale)}
          </s>
          <span className="sr-only">{formatMoney(compareAt, locale)}</span>
        </>
      )}
    </span>
  );
}
