import { ArrowRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { CategoryData } from '@/lib/api-types';
import { cn } from '@/lib/utils';

const CARDS = [
  { slug: 'smartphones', title: 'promoSmart', text: 'promoSmartText', tone: 'dark' },
  { slug: 'audio', title: 'promoAudio', text: 'promoAudioText', tone: 'light' },
  { slug: 'wearables', title: 'promoWear', text: 'promoWearText', tone: 'dark' },
] as const;

/** Three category banners under the category tiles. A card is skipped when its category does not exist. */
export async function PromoCards({ tree }: { tree: CategoryData[] }) {
  const t = await getTranslations();
  const cards = CARDS.flatMap((c) => {
    const cat = tree.find((x) => x.slug === c.slug);
    return cat ? [{ ...c, cat }] : [];
  });
  if (cards.length === 0) return null;
  return (
    <section className="container-shop py-4">
      <ul className="grid gap-4 md:grid-cols-3">
        {cards.map(({ slug, title, text, tone, cat }) => (
          <li key={slug}>
            <Link
              href={`/store?category=${slug}`}
              className={cn(
                'group relative flex h-full min-h-[190px] overflow-hidden rounded-2xl p-6 shadow-card transition hover:-translate-y-0.5',
                tone === 'dark' ? 'bg-[linear-gradient(120deg,#080c3d,#1d2399)] text-white' : 'bg-[#e9ecff] text-[#0b1034] dark:bg-[#141a45] dark:text-white',
              )}
            >
              <span className="relative z-10 flex max-w-[55%] flex-col justify-between">
                <span>
                  <span className="block text-xl font-extrabold leading-tight">{t(`home.${title}`)}</span>
                  <span className={cn('mt-2 block text-sm', tone === 'dark' ? 'text-white/75' : 'text-[#575f86] dark:text-white/70')}>{t(`home.${text}`)}</span>
                </span>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wider">
                  {t('hero.shopNow')}
                  <ArrowRight className="size-3.5 transition group-hover:translate-x-1" aria-hidden />
                </span>
              </span>
              {cat.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cat.imageUrl} alt="" loading="lazy" className="absolute inset-y-0 right-0 h-full w-[64%] object-cover object-right [mask-image:linear-gradient(90deg,transparent_0%,rgb(0_0_0/0.06)_10%,rgb(0_0_0/0.22)_24%,rgb(0_0_0/0.48)_40%,rgb(0_0_0/0.75)_58%,rgb(0_0_0/0.93)_76%,#000_90%)]" />
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
