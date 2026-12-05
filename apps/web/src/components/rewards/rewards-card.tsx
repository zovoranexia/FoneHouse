import { rewardsCardBack, rewardsCardFront, type RewardsTier } from '@/lib/rewards-card';
import { cn } from '@/lib/utils';

/**
 * The Rewards Club card as inline SVG (see lib/rewards-card.ts). `idPrefix` must be unique per card on the page because the SVG
 * defines gradients / patterns by id. The markup is generated from constants and escaped text only, never from user input.
 */
export function RewardsCard({ side = 'front', tier = 'member', idPrefix, contactLines, className }: { side?: 'front' | 'back'; tier?: RewardsTier; idPrefix: string; contactLines?: string[]; className?: string }) {
  const options = { tier, idPrefix, logoHref: '/brand/fonehaus-logo.png', contactLines };
  const svg = side === 'front' ? rewardsCardFront(options) : rewardsCardBack(options);
  return <div className={cn('aspect-[856/540] w-full [&>svg]:block [&>svg]:h-auto [&>svg]:w-full', className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}
