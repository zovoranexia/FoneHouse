'use client';

import { Banknote, Landmark, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

export type PaymentLogoKey = 'BANK_TRANSFER' | 'PAYPAL' | 'TPAY' | 'MOSAN' | 'CASH_AT_OFFICE';

/** Official artwork in public/brand/payments/ (bnctl, tpay, mosan, paypal; .png or .svg). Square app icons show beside the name. */
const FILE: Partial<Record<PaymentLogoKey, string>> = { BANK_TRANSFER: 'bnctl', TPAY: 'tpay', MOSAN: 'mosan' };

function PayPalMark() {
  return (
    <span className="text-[15px] font-extrabold italic leading-none tracking-tight" aria-hidden>
      <span className="text-[#003087]">Pay</span>
      <span className="text-[#009cde]">Pal</span>
    </span>
  );
}

function Wordmark({ method }: { method: 'TPAY' | 'MOSAN' }) {
  return (
    <span className="flex items-center gap-1 text-[#0b1034]" aria-hidden>
      <Smartphone className="size-3.5 text-primary" />
      <span className="text-[13px] font-extrabold leading-none tracking-tight">{method === 'TPAY' ? 'T-Pay' : 'Mosan'}</span>
    </span>
  );
}

/**
 * Payment method mark on a white tile (readable on both the navy footer and light cards). PayPal / T-Pay / Mosan use their logo
 * file from /brand/payments/ when it exists and fall back to a wordmark; bank transfer and cash use a pictogram.
 * `label` is the visible, translated name shown next to the mark for the generic methods.
 */
export function PaymentLogo({ method, label, className, iconOnly }: { method: PaymentLogoKey; label: string; className?: string; iconOnly?: boolean }) {
  const file = FILE[method];
  // Probe for the official artwork after mount (an <img onError> can fire before hydration and be missed).
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    let alive = true;
    const tryLoad = (exts: string[]) => {
      const ext = exts[0];
      if (!ext) return;
      const url = `/brand/payments/${file}.${ext}`;
      const probe = new Image();
      probe.onload = () => alive && setSrc(url);
      probe.onerror = () => tryLoad(exts.slice(1));
      probe.src = url;
    };
    tryLoad(['png', 'svg']);
    return () => {
      alive = false;
    };
  }, [file]);

  let mark: React.ReactNode;
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    mark =
      method === 'PAYPAL' ? (
        <img src={src} alt="" height={20} className="h-5 w-auto max-w-20 object-contain" />
      ) : (
        <span className="flex items-center gap-1.5 text-[#0b1034]" aria-hidden>
          <img src={src} alt="" width={24} height={24} className="size-6 shrink-0 object-contain" />
          {!iconOnly && <span className="text-[12px] font-bold leading-none">{label}</span>}
        </span>
      );
  } else if (method === 'PAYPAL') mark = <PayPalMark />;
  else if (method === 'TPAY' || method === 'MOSAN') mark = <Wordmark method={method} />;
  else if (method === 'BANK_TRANSFER')
    mark = (
      <span className="flex items-center gap-1 text-[#0b1034]" aria-hidden>
        <Landmark className="size-4" />
        {!iconOnly && <span className="text-[12px] font-bold leading-none">{label}</span>}
      </span>
    );
  else
    mark = (
      <span className="flex items-center gap-1 text-[#15803d]" aria-hidden>
        <Banknote className="size-4" />
        {!iconOnly && <span className="text-[12px] font-bold leading-none">{label}</span>}
      </span>
    );

  return (
    <span role="img" aria-label={label} className={cn('inline-flex h-8 min-w-14 items-center justify-center rounded-md border border-slate-200 bg-white px-2.5 shadow-sm', className)}>
      {mark}
    </span>
  );
}
