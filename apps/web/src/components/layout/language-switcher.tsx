'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { LOCALES, LOCALE_META, type Locale } from '@fonehaus/shared';
import { usePathname, useRouter } from '@/i18n/navigation';
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from '@/components/ui/dropdown';
import { cn } from '@/lib/utils';

/** EN | TET | PT | ID — switches the URL prefix while keeping the current page and its query string. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams().toString();

  const choose = (next: Locale) => router.replace(`${pathname}${search ? `?${search}` : ''}`, { locale: next });

  return (
    <Dropdown>
      <DropdownTrigger className={cn('inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium hover:bg-muted', className)} aria-label={t('languages')}>
        <span aria-hidden>{LOCALE_META[locale].flag}</span>
        <span>{LOCALE_META[locale].code}</span>
        <ChevronDown className="size-3 text-muted-foreground" aria-hidden />
      </DropdownTrigger>
      <DropdownContent>
        {LOCALES.map((l) => (
          <DropdownItem key={l} onSelect={() => choose(l)} lang={LOCALE_META[l].htmlLang}>
            <span aria-hidden>{LOCALE_META[l].flag}</span>
            <span className="flex-1">{LOCALE_META[l].nativeName}</span>
            <span className="text-xs text-muted-foreground">{LOCALE_META[l].code}</span>
            {l === locale && <Check className="size-4 text-gold" aria-hidden />}
          </DropdownItem>
        ))}
      </DropdownContent>
    </Dropdown>
  );
}
