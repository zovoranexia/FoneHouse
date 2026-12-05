'use client';

import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from '@/components/ui/dropdown';
import { cn } from '@/lib/utils';

/** Light / Dark / System. Renders a neutral placeholder until mounted so server and client HTML always match. */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations('common');
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const options = [
    { value: 'light', label: t('themeLight'), Icon: Sun },
    { value: 'dark', label: t('themeDark'), Icon: Moon },
    { value: 'system', label: t('themeSystem'), Icon: Monitor },
  ] as const;
  const Current = mounted && resolvedTheme === 'light' ? Sun : Moon;

  return (
    <Dropdown>
      <DropdownTrigger className={cn('inline-flex size-8 items-center justify-center rounded-md hover:bg-muted', className)} aria-label={t('theme')}>
        {mounted ? <Current className="size-4" aria-hidden /> : <span className="size-4" />}
      </DropdownTrigger>
      <DropdownContent>
        {options.map(({ value, label, Icon }) => (
          <DropdownItem key={value} onSelect={() => setTheme(value)}>
            <Icon className="size-4" aria-hidden />
            <span className="flex-1">{label}</span>
            {mounted && theme === value && <Check className="size-4 text-gold" aria-hidden />}
          </DropdownItem>
        ))}
      </DropdownContent>
    </Dropdown>
  );
}
