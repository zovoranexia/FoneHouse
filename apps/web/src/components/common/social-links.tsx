import { Facebook, Globe, Instagram, Linkedin, Twitter, Youtube } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import { cn } from '@/lib/utils';

type IconProps = { className?: string; 'aria-hidden'?: boolean };

/** TikTok is not part of the Lucide set, so its glyph is drawn here (single-colour, inherits the text colour). */
export function TikTokIcon({ className, ...rest }: IconProps & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...rest}>
      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
    </svg>
  );
}

const ICON: Record<string, ComponentType<IconProps>> = {
  facebook: Facebook,
  instagram: Instagram,
  tiktok: TikTokIcon,
  youtube: Youtube,
  x: Twitter,
  linkedin: Linkedin,
  pinterest: Globe,
};

export const SOCIAL_LABEL: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', x: 'X', linkedin: 'LinkedIn', pinterest: 'Pinterest' };

/** Display order of the social networks. */
export const SOCIAL_ORDER = ['facebook', 'instagram', 'tiktok', 'youtube', 'x', 'linkedin', 'pinterest'] as const;

/** "@handle" from a profile URL, e.g. https://www.instagram.com/fonehaustimor -> @fonehaustimor. */
export function socialHandle(url: string): string {
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
    return last ? (last.startsWith('@') ? last : `@${last}`) : url;
  } catch {
    return url;
  }
}

export function socialEntries(social: Record<string, string> | undefined): Array<{ key: string; url: string; label: string }> {
  return SOCIAL_ORDER.filter((k) => social?.[k]).map((k) => ({ key: k, url: social![k]!, label: SOCIAL_LABEL[k] ?? k }));
}

/** Round icon buttons, one per configured network. */
export function SocialIcons({ social, className, label, onDark }: { social: Record<string, string> | undefined; className?: string; label?: string; onDark?: boolean }) {
  const items = socialEntries(social);
  if (items.length === 0) return null;
  return (
    <ul className={cn('flex gap-2', className)} aria-label={label}>
      {items.map(({ key, url, label: name }) => {
        const Icon = ICON[key] ?? Globe;
        return (
          <li key={key}>
            <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} ${socialHandle(url)}`} title={name} className={cn('flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground transition', onDark ? 'hover:border-gold-light hover:bg-white/10 hover:text-white' : 'hover:border-gold hover:bg-gold/10 hover:text-gold')}>
              <Icon className="size-4" aria-hidden />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** Icon + network name + @handle rows (contact page). */
export function SocialList({ social, className }: { social: Record<string, string> | undefined; className?: string }) {
  const items = socialEntries(social);
  if (items.length === 0) return null;
  return (
    <ul className={cn('space-y-2', className)}>
      {items.map(({ key, url, label }) => {
        const Icon = ICON[key] ?? Globe;
        return (
          <li key={key}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-3 text-sm">
              <span className="flex size-9 items-center justify-center rounded-full bg-gold/10 text-gold transition group-hover:bg-gold group-hover:text-white">
                <Icon className="size-4" aria-hidden />
              </span>
              <span>
                <span className="block font-semibold leading-tight">{label}</span>
                <span className="block text-xs text-muted-foreground">{socialHandle(url)}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** Large centred tiles (contact page): icon, network name and @handle, equal width, wrapping symmetrically. */
export function SocialTiles({ social, className }: { social: Record<string, string> | undefined; className?: string }) {
  const items = socialEntries(social);
  if (items.length === 0) return null;
  return (
    <ul className={cn('flex flex-wrap justify-center gap-4', className)}>
      {items.map(({ key, url, label }) => {
        const Icon = ICON[key] ?? Globe;
        return (
          <li key={key} className="w-[calc(50%-0.5rem)] lg:w-[calc(25%-0.75rem)]">
            <a href={url} target="_blank" rel="noopener noreferrer" className="group flex h-full flex-col items-center gap-2 rounded-2xl border border-border bg-card px-4 py-6 text-center transition hover:-translate-y-1 hover:border-primary/50 hover:shadow-card">
              <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white dark:text-gold-light">
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="font-bold leading-tight">{label}</span>
              <span className="max-w-full break-all text-xs text-muted-foreground">{socialHandle(url)}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
