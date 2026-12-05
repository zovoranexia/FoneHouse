'use client';

import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

const RADIUS = 21;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * "Back to top" button: a frosted round button with a thin ring that fills as the page is read. It fades in once the page has been
 * scrolled about half a screen, scrolls smoothly (instantly when the visitor prefers reduced motion), is invisible to keyboards and
 * screen readers while hidden, and is left out of printouts. On hover it fills with the brand blue and the arrow lifts.
 */
export function BackToTop({ label, className }: { label: string; className?: string }) {
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setVisible(window.scrollY > Math.max(400, window.innerHeight * 0.5));
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update); // at most once per frame
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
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
        'group fixed bottom-6 right-4 z-40 grid size-12 place-items-center rounded-full bg-card/90 text-primary shadow-[0_10px_28px_-8px_rgb(33_39_176/0.5)] ring-1 ring-border backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 hover:bg-primary hover:text-white hover:shadow-[0_14px_32px_-8px_rgb(33_39_176/0.65)] hover:ring-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:text-gold-light dark:shadow-[0_10px_28px_-8px_rgb(0_0_0/0.7)] dark:hover:text-white print:hidden sm:right-6',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0',
        className,
      )}
    >
      <svg className="pointer-events-none absolute inset-0 size-full -rotate-90" viewBox="0 0 48 48" fill="none" aria-hidden>
        <circle cx="24" cy="24" r={RADIUS} stroke="currentColor" strokeOpacity="0.16" strokeWidth="2.5" />
        <circle
          cx="24"
          cy="24"
          r={RADIUS}
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
          className="transition-[stroke-dashoffset] duration-150 ease-out"
        />
      </svg>
      <ArrowUp className="relative size-[18px] transition-transform duration-300 group-hover:-translate-y-0.5" strokeWidth={2.4} aria-hidden />
    </button>
  );
}
