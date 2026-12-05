import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/** The original FoneHaus logo (it already carries the name, so no extra text is set beside it). */
export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" className={cn('group flex items-center rounded-md', className)} aria-label="FoneHaus — home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/fonehaus-logo.png" alt="FoneHaus" width={150} height={150} className={cn('w-auto rounded-md ring-1 ring-black/5', compact ? 'h-9' : 'h-11 lg:h-[52px]')} />
    </Link>
  );
}
