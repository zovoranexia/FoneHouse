import type { Metadata } from 'next';
import { ArrowRight, BadgePercent, Cake, Coins, Gift, Headset, Rocket, ScanLine, Ticket, UserPlus, type LucideIcon } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RewardsCard } from '@/components/rewards/rewards-card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { apiGet } from '@/lib/api-server';
import type { PublicSettings } from '@/lib/api-types';
import { socialHandle } from '@/components/common/social-links';
import type { RewardsTier } from '@/lib/rewards-card';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: 'rewards' }))('title') };
}

export default async function RewardsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('rewards');
  const settings = await apiGet<PublicSettings>('/settings/public', { revalidate: 120 });
  const office = settings?.['store.office'];
  const phone = settings?.['store.contact']?.phone;
  const instagram = settings?.['store.social']?.instagram;
  const contactLines = [office?.addressLine, phone, instagram ? socialHandle(instagram).replace(/^@/, '') : undefined].filter((v): v is string => !!v);

  const steps: Array<{ Icon: LucideIcon; title: string; text: string }> = [
    { Icon: UserPlus, title: t('step1'), text: t('step1Text') },
    { Icon: ScanLine, title: t('step2'), text: t('step2Text') },
    { Icon: Gift, title: t('step3'), text: t('step3Text') },
  ];
  const benefits: Array<{ Icon: LucideIcon; title: string; text: string }> = [
    { Icon: Coins, title: t('b1'), text: t('b1Text') },
    { Icon: BadgePercent, title: t('b2'), text: t('b2Text') },
    { Icon: Rocket, title: t('b3'), text: t('b3Text') },
    { Icon: Cake, title: t('b4'), text: t('b4Text') },
    { Icon: Headset, title: t('b5'), text: t('b5Text') },
    { Icon: Ticket, title: t('b6'), text: t('b6Text') },
  ];
  const tiers: Array<{ tier: RewardsTier; title: string; text: string }> = [
    { tier: 'member', title: t('tierMember'), text: t('tierMemberText') },
    { tier: 'plus', title: t('tierPlus'), text: t('tierPlusText') },
    { tier: 'elite', title: t('tierElite'), text: t('tierEliteText') },
  ];

  return (
    <>
      <section className="relative overflow-hidden bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white">
        <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-white/10 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 right-0 size-[28rem] rounded-full bg-[#6b73ff]/30 blur-3xl" />
        <div className="container-shop relative grid items-center gap-12 py-14 lg:grid-cols-[1fr_1.05fr] lg:py-20">
          <div>
            <span className="inline-flex items-center rounded-full bg-white/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.2em] ring-1 ring-white/20">{t('soon')}</span>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              {t('titleLead')}
              <span className="block italic text-[#aab0ff]">{t('titleAccent')}</span>
            </h1>
            <p className="mt-5 max-w-lg text-base text-white/80 sm:text-lg">{t('intro')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-12 bg-white px-7 text-primary hover:bg-white/90 dark:bg-white dark:bg-none dark:text-primary">
                <Link href="/register">
                  {t('join')}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 border-white/40 bg-transparent px-7 text-white hover:bg-white/10 dark:text-white">
                <Link href="/login">{t('signIn')}</Link>
              </Button>
            </div>
          </div>

          {/* two cards, front over back, slightly turned */}
          <div className="relative mx-auto w-full max-w-xl pb-10 pt-4 [perspective:1400px]">
            <div className="absolute inset-x-0 top-0 translate-x-[15%] translate-y-[26%] rotate-[9deg] scale-[0.9] opacity-95 [transform-style:preserve-3d]">
              <RewardsCard side="back" tier="plus" idPrefix="rc-hero-back" contactLines={contactLines} className="drop-shadow-[0_26px_30px_rgb(3_4_26/0.5)]" />
            </div>
            <div className="relative -rotate-[8deg] [transform:rotateX(6deg)_rotateY(-8deg)_rotateZ(-8deg)]">
              <RewardsCard side="front" tier="member" idPrefix="rc-hero-front" className="drop-shadow-[0_34px_40px_rgb(3_4_26/0.55)]" />
            </div>
          </div>
        </div>
      </section>

      <div className="container-shop max-w-5xl pb-16">
        <section className="mt-16">
          <h2 className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">{t('howTitle')}</h2>
          <ol className="mt-9 grid gap-5 sm:grid-cols-3">
            {steps.map(({ Icon, title, text }, i) => (
              <li key={title} className="relative flex flex-col items-center rounded-3xl border border-border bg-card p-7 text-center shadow-card">
                <span className="absolute -top-3 flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground ring-4 ring-background">{i + 1}</span>
                <span className="mt-2 flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary dark:text-gold-light">
                  <Icon className="size-6" aria-hidden />
                </span>
                <h3 className="mt-4 font-bold">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-16">
          <h2 className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">{t('benefitsTitle')}</h2>
          <ul className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {benefits.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-4 rounded-3xl border border-border bg-card p-6 shadow-card transition hover:-translate-y-1">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:text-gold-light">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-bold">{title}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-16">
          <h2 className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">{t('tiersTitle')}</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-sm text-muted-foreground">{t('tiersIntro')}</p>
          <ul className="mt-9 grid gap-8 md:grid-cols-3">
            {tiers.map(({ tier, title, text }) => (
              <li key={tier} className="text-center">
                <RewardsCard tier={tier} idPrefix={`rc-tier-${tier}`} className="mx-auto max-w-xs drop-shadow-[0_18px_22px_rgb(8_12_61/0.35)] transition hover:-translate-y-1" />
                <h3 className="mt-5 text-lg font-extrabold">{title}</h3>
                <p className="mx-auto mt-1 max-w-[16rem] text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="relative mt-16 overflow-hidden rounded-3xl bg-[linear-gradient(120deg,#080c3d,#1d2399)] px-6 py-12 text-center text-white sm:px-12">
          <span aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-[#6b73ff]/30 blur-3xl" />
          <h2 className="relative text-2xl font-extrabold tracking-tight sm:text-3xl">{t('ctaTitle')}</h2>
          <p className="relative mx-auto mt-2 max-w-md text-white/80">{t('ctaText')}</p>
          <Button asChild size="lg" className="relative mt-7 h-12 bg-white px-8 text-primary hover:bg-white/90 dark:bg-white dark:bg-none dark:text-primary">
            <Link href="/register">
              {t('join')}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
          <p className="relative mx-auto mt-6 max-w-xl text-xs text-white/60">{t('note')}</p>
        </section>
      </div>
    </>
  );
}
