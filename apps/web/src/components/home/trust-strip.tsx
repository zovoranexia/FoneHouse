import { CreditCard, Headset, ShieldCheck, Truck } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { formatMoney } from '@/lib/utils';

export async function TrustStrip({ freeShippingFrom = 50 }: { freeShippingFrom?: number }) {
  const t = await getTranslations('trust');
  const locale = await getLocale();
  const items = [
    { Icon: Truck, title: t('shippingTitle'), text: t('shippingText', { amount: formatMoney(freeShippingFrom, locale) }) },
    { Icon: ShieldCheck, title: t('guaranteeTitle'), text: t('guaranteeText') },
    { Icon: CreditCard, title: t('paymentTitle'), text: t('paymentText') },
    { Icon: Headset, title: t('supportTitle'), text: t('supportText') },
  ];
  return (
    <section className="border-y border-border bg-card/60">
      <ul className="container-shop grid grid-cols-2 gap-y-5 py-5 lg:grid-cols-4 lg:divide-x lg:divide-border">
        {items.map(({ Icon, title, text }) => (
          <li key={title} className="flex items-center gap-3 lg:justify-center lg:px-4">
            <Icon className="size-8 shrink-0 text-gold" strokeWidth={1.5} aria-hidden />
            <span className="leading-tight">
              <span className="block text-sm font-bold">{title}</span>
              <span className="block text-xs text-muted-foreground">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
