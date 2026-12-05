'use client';

import Autoplay from 'embla-carousel-autoplay';
import useEmblaCarousel from 'embla-carousel-react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { HeroSlideData } from '@/lib/api-types';
import { iconFor } from '@/lib/site';
import { cn } from '@/lib/utils';

function Slide({ slide, index }: { slide: HeroSlideData; index: number }) {
  const t = useTranslations('hero');
  const lines = slide.headlineLines;
  const Heading = index === 0 ? 'h1' : 'h2';
  const img = 'size-full object-cover';
  return (
    <div className="min-w-0 shrink-0 grow-0 basis-full">
      <div className="container-shop grid items-center gap-8 py-8 lg:min-h-[500px] lg:grid-cols-[1fr_1.05fr] lg:gap-12 lg:py-12">
        <div className="order-2 lg:order-1">
          {slide.eyebrow && <p className="mb-4 text-xs font-bold uppercase tracking-[0.18em] text-primary dark:text-gold-light sm:text-sm">{slide.eyebrow}</p>}
          <Heading className="text-[2.4rem] font-extrabold leading-[1.04] tracking-tight sm:text-5xl xl:text-6xl">
            {lines.map((line, i) => (
              <span key={i} className={cn('block', i === lines.length - 1 && lines.length > 1 && 'text-gold-gradient')}>
                {line}
              </span>
            ))}
          </Heading>
          {slide.description && <p className="mt-5 max-w-lg text-base text-muted-foreground sm:text-lg">{slide.description}</p>}

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button asChild size="lg" className="h-12 min-w-40 px-7 text-sm font-bold tracking-wide">
              <Link href={slide.cta.url}>
                {slide.cta.label}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 px-7 text-sm font-bold tracking-wide">
              <Link href="/store">{t('browseAll')}</Link>
            </Button>
          </div>

          {slide.features.length > 0 && (
            <ul className="mt-8 flex flex-wrap gap-x-7 gap-y-3">
              {slide.features.map((f, i) => {
                const Icon = iconFor(f.icon);
                return (
                  <li key={i} className="flex items-center gap-2.5">
                    <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary dark:text-gold-light"><Icon className="size-[18px]" aria-hidden /></span>
                    <span className="leading-tight">
                      <span className="block text-xs font-bold">{f.label}</span>
                      {f.caption && <span className="block text-[11px] text-muted-foreground">{f.caption}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="relative order-1 mx-auto aspect-[7/5] w-full max-w-xl lg:order-2 lg:max-w-none">
          <div className="absolute inset-0 overflow-hidden rounded-[1.75rem] bg-card shadow-[0_30px_60px_-24px_rgb(33_39_176/0.45)] ring-1 ring-primary/10">
            {/* Light-mode and dark-mode artwork can differ. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={slide.image.url} alt={slide.image.alt} className={cn(img, slide.image.darkUrl && 'dark:hidden')} fetchPriority={index === 0 ? 'high' : 'auto'} />
            {slide.image.darkUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={slide.image.darkUrl} alt={slide.image.alt} className={cn('hidden dark:block', img)} fetchPriority={index === 0 ? 'high' : 'auto'} />
            )}
          </div>
          {slide.discountBadge && (
            <div className="absolute -right-2 -top-3 flex size-24 rotate-6 flex-col items-center justify-center rounded-full bg-gold-gradient text-center leading-none text-white shadow-xl sm:size-28 lg:-right-4">
              <span className="text-2xl font-black sm:text-3xl">{slide.discountBadge.value}</span>
              <span className="text-xs font-extrabold">{slide.discountBadge.label}</span>
              {slide.discountBadge.caption && <span className="mt-0.5 text-[9px] font-bold tracking-widest">{slide.discountBadge.caption}</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Admin-managed hero carousel: autoplay (pauses on hover/focus and for reduced-motion users), arrows, dots. */
export function HeroSlider({ slides }: { slides: HeroSlideData[] }) {
  const t = useTranslations('hero');
  const autoplay = useRef(Autoplay({ delay: 6500, stopOnInteraction: false, stopOnMouseEnter: true }));
  const [viewport, embla] = useEmblaCarousel({ loop: slides.length > 1, duration: 28 }, slides.length > 1 ? [autoplay.current] : []);
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!embla) return;
    const onSelect = () => setSelected(embla.selectedScrollSnap());
    onSelect();
    embla.on('select', onSelect);
    return () => void embla.off('select', onSelect);
  }, [embla]);

  // Respect "reduce motion": never autoplay for those visitors.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      autoplay.current.stop();
      setPlaying(false);
    }
  }, []);

  const toggle = useCallback(() => {
    const plugin = autoplay.current;
    if (plugin.isPlaying()) {
      plugin.stop();
      setPlaying(false);
    } else {
      plugin.play();
      setPlaying(true);
    }
  }, []);

  if (slides.length === 0) return null;

  const nav = 'absolute top-1/2 z-10 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/80 text-foreground shadow backdrop-blur transition hover:border-gold hover:text-gold xl:flex';
  return (
    <section aria-roledescription="carousel" aria-label={t('region')} className="relative overflow-hidden bg-[linear-gradient(135deg,var(--hero-from),var(--hero-to))]">
      <span aria-hidden className="pointer-events-none absolute -right-28 -top-28 size-[440px] rounded-full bg-primary/10 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-32 left-[-6rem] size-72 rounded-full bg-primary/5 blur-3xl" />
      <div ref={viewport} className="relative overflow-hidden">
        <div className="flex">
          {slides.map((s, i) => (
            <div key={s.id} role="group" aria-roledescription="slide" aria-label={`${i + 1} / ${slides.length}`} className="min-w-0 shrink-0 grow-0 basis-full">
              <Slide slide={s} index={i} />
            </div>
          ))}
        </div>
      </div>

      {slides.length > 1 && (
        <>
          <button type="button" className={cn(nav, 'left-4')} onClick={() => embla?.scrollPrev()} aria-label={t('previous')}><ChevronLeft className="size-5" aria-hidden /></button>
          <button type="button" className={cn(nav, 'right-4')} onClick={() => embla?.scrollNext()} aria-label={t('next')}><ChevronRight className="size-5" aria-hidden /></button>
          <div className="absolute inset-x-0 bottom-3 z-10 flex items-center justify-center gap-3">
            <button type="button" onClick={toggle} aria-label={playing ? t('pause') : t('play')} className="flex size-7 items-center justify-center rounded-full border border-border bg-card/80 text-muted-foreground backdrop-blur hover:text-foreground">
              {playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
            </button>
            <div className="flex gap-2">
              {slides.map((s, i) => (
                <button key={s.id} type="button" onClick={() => embla?.scrollTo(i)} aria-label={t('goTo', { n: i + 1 })} aria-current={i === selected} className={cn('h-2.5 rounded-full transition-all', i === selected ? 'w-8 bg-gold' : 'w-2.5 bg-foreground/25 hover:bg-foreground/50')} />
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
