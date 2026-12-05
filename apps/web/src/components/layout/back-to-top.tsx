'use client';

import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * "Back to top" button: fades in once the page has been scrolled about half a screen, scrolls smoothly (instantly when the
 * visitor prefers reduced motion), is invisible to keyboards and screen readers while hidden, and is left out of printouts.
 */
export function BackToTop({ label, className }: { label: string; className?: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setVisible(window.scrollY > Math.max(400, window.innerHeight * 0.5));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update); // at most once per frame
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}
      className={cn(
        'fixed bottom-5 right-4 z-40 grid size-11 place-items-center rounded-full border border-gold/40 bg-primary text-primary-foreground shadow-lg transition-all duration-200 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:bg-gold-gradient dark:hover:brightness-110 print:hidden sm:right-6',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0',
        className,
      )}
    >
      <ArrowUp className="size-5" aria-hidden />
    </button>
  );
}
