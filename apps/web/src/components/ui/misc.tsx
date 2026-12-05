import { Star } from 'lucide-react';
import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('skeleton', className)} aria-hidden {...props} />;
}

const badge = cva('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide', {
  variants: {
    tone: {
      gold: 'bg-gold/20 text-gold-deep dark:text-gold-light',
      promo: 'bg-promo text-promo-foreground',
      success: 'bg-success/15 text-success',
      muted: 'bg-muted text-muted-foreground',
      warning: 'bg-warning/15 text-warning',
      solid: 'bg-gold-gradient text-white',
    },
  },
  defaultVariants: { tone: 'gold' },
});
export function Badge({ className, tone, ...props }: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}

/** Five stars, partially filled, with an accessible text alternative. */
export function Stars({ value, size = 14, className, label }: { value: number; size?: number; className?: string; label?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} role="img" aria-label={label ?? `${value.toFixed(1)} / 5`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star width={size} height={size} className="absolute inset-0 text-gold/40" strokeWidth={1.5} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star width={size} height={size} className="fill-gold text-gold" strokeWidth={1.5} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function Separator({ className }: { className?: string }) {
  return <hr className={cn('border-0 border-t border-border', className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cn('inline-block size-5 animate-spin rounded-full border-2 border-gold border-t-transparent', className)} role="status" aria-label="Loading" />;
}
