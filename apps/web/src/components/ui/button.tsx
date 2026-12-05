import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-all select-none disabled:pointer-events-none disabled:opacity-50 active:translate-y-px [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        // Brand blue: solid logo blue in light mode, brighter blue gradient in dark mode.
        primary: 'bg-primary text-primary-foreground hover:bg-primary-hover shadow-sm dark:bg-gold-gradient dark:hover:brightness-110',
        outline: 'border border-primary/50 bg-card text-primary hover:bg-primary/5 dark:text-gold-light',
        secondary: 'bg-muted text-foreground hover:bg-border',
        ghost: 'text-foreground hover:bg-muted',
        promo: 'bg-promo text-promo-foreground hover:brightness-110',
        link: 'text-primary underline-offset-4 hover:underline h-auto p-0 font-medium',
        danger: 'border border-promo/50 text-promo hover:bg-promo/10',
      },
      size: { sm: 'h-9 px-3', md: 'h-10 px-4', lg: 'h-12 px-6 text-base', icon: 'size-10', 'icon-sm': 'size-8' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export function Button({ className, variant, size, asChild, loading, children, disabled, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Loader2 className="animate-spin" aria-hidden />}
          {children}
        </>
      )}
    </Comp>
  );
}
