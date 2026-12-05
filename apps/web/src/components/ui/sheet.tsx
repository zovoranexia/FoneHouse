'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

/** Slide-over panel (cart drawer, mobile menu, mobile filters). Focus-trapped, Escape closes, scroll-locked. */
export function SheetContent({
  side = 'right',
  title,
  description,
  children,
  className,
  hideClose,
}: {
  side?: 'right' | 'left' | 'bottom';
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  hideClose?: boolean;
}) {
  const place = {
    right: 'inset-y-0 right-0 h-full w-full max-w-md data-[state=open]:animate-[slide-in-right_.25s_ease-out]',
    left: 'inset-y-0 left-0 h-full w-full max-w-sm data-[state=open]:animate-[slide-in-left_.25s_ease-out]',
    bottom: 'inset-x-0 bottom-0 max-h-[85vh] w-full rounded-t-2xl data-[state=open]:animate-[slide-in-bottom_.25s_ease-out]',
  }[side];
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-[fade-in_.2s_ease-out]" />
      <Dialog.Content className={cn('fixed z-50 flex flex-col border-border bg-card shadow-2xl outline-none', side === 'right' ? 'border-l' : side === 'left' ? 'border-r' : 'border-t', place, className)}>
        <Dialog.Title className="sr-only">{title}</Dialog.Title>
        <Dialog.Description className="sr-only">{description ?? title}</Dialog.Description>
        {children}
        {!hideClose && (
          <Dialog.Close className="absolute right-3 top-3 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close">
            <X className="size-5" />
          </Dialog.Close>
        )}
      </Dialog.Content>
    </Dialog.Portal>
  );
}
