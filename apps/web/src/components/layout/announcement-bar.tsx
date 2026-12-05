import { ArrowRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import type { AnnouncementData } from '@/lib/api-types';
import { cn } from '@/lib/utils';

const TONE = {
  INFO: 'bg-muted text-foreground',
  PROMO: 'bg-gold-gradient text-white',
  WARNING: 'bg-warning text-white',
} as const;

/** Site-wide message above the utility bar (managed in the admin; shows the first active announcement). */
export function AnnouncementBar({ announcements }: { announcements: AnnouncementData[] }) {
  const a = announcements[0];
  if (!a) return null;
  return (
    <div className={cn('text-center text-xs font-medium', TONE[a.style])} role="region" aria-label="Announcement">
      <div className="container-shop flex min-h-9 flex-wrap items-center justify-center gap-x-3 gap-y-0.5 py-1.5">
        <span>{a.message}</span>
        {a.linkUrl && (
          <Link href={a.linkUrl} className="inline-flex items-center gap-1 font-bold underline-offset-2 hover:underline">
            {a.linkLabel || '→'}
            <ArrowRight className="size-3" aria-hidden />
          </Link>
        )}
      </div>
    </div>
  );
}
