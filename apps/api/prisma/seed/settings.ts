import type { PrismaClient } from '@prisma/client';
import { DEFAULT_CURRENCY, DEFAULT_LOCALE, DEFAULT_TIMEZONE, LOCALES, TL_MUNICIPALITIES } from '@fonehaus/shared';
import { L, json } from './i18n';

interface SettingSeed {
  key: string;
  group: string;
  isPublic: boolean;
  value: unknown;
}

const SETTINGS: SettingSeed[] = [
  {
    key: 'store.profile',
    group: 'general',
    isPublic: true,
    value: {
      name: 'FoneHaus',
      domain: 'shop.fonehaus.tl',
      tagline: L(
        'More phones. More choice.',
        'Telemóvel liu tan. Eskolla liu tan.',
        'Mais telemóveis. Mais escolha.',
        'Lebih banyak ponsel. Lebih banyak pilihan.',
      ),
      about: L(
        'In the business of providing the best customer service and experience to mobile phone users. Retail stores operating in Papua New Guinea and Timor-Leste.',
        'Ami servisu atu fó atendimentu no esperiénsia di’ak liu ba utilizadór telemóvel sira. Loja retalhu iha Papua Nova Gine no Timor-Leste.',
        'Dedicamo-nos a oferecer o melhor atendimento ao cliente e a melhor experiência aos utilizadores de telemóveis. Lojas de retalho na Papua-Nova Guiné e em Timor-Leste.',
        'Berkomitmen memberikan layanan pelanggan dan pengalaman terbaik bagi pengguna ponsel. Toko ritel beroperasi di Papua Nugini dan Timor-Leste.',
      ),
    },
  },
  {
    key: 'store.locale',
    group: 'general',
    isPublic: true,
    value: { defaultLocale: DEFAULT_LOCALE, locales: LOCALES, currency: DEFAULT_CURRENCY, timezone: DEFAULT_TIMEZONE },
  },
  {
    key: 'store.contact',
    group: 'contact',
    isPublic: true,
    // Phone from the FoneHaus company profile. No public e-mail address was supplied: add one in Admin → Settings → Contact
    // (it is then shown in the top bar, footer and contact page).
    value: { supportEmail: '', phone: '+670 7307 5555', whatsapp: '' },
  },
  {
    key: 'store.office',
    group: 'contact',
    isPublic: true,
    value: {
      name: 'FoneHaus Timor Plaza',
      addressLine: 'Level 1 & 2, Timor Plaza, Dili, Timor-Leste',
      municipality: 'TL-DI',
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Timor+Plaza%2C+Dili%2C+Timor-Leste',
      // Opening hours were not supplied; fill them in Admin → Settings → Office & pickup (empty = not shown).
      openingHours: L('', '', '', ''),
    },
  },
  {
    // Empty strings are hidden by the footer; edit in Admin → Settings → Social.
    key: 'store.social',
    group: 'social',
    isPublic: true,
    value: {
      facebook: 'https://www.facebook.com/fonehaustimorlesteofficial',
      instagram: 'https://www.instagram.com/fonehaustimor',
      tiktok: 'https://www.tiktok.com/@fonehaustimorleste',
      youtube: 'https://www.youtube.com/@fonehaustimorleste',
      x: '',
      pinterest: '',
      linkedin: '',
      whatsapp: '',
    },
  },
  {
    key: 'shipping.config',
    group: 'shipping',
    isPublic: true,
    value: { officePickupEnabled: true, deliveryEnabled: true, defaultFreeShippingThreshold: 50 },
  },
  {
    key: 'tax.config',
    group: 'tax',
    isPublic: true,
    // Disabled by default; confirm the applicable Timor-Leste rate with your accountant before enabling.
    value: { enabled: false, ratePercent: 0, label: 'Sales tax', pricesIncludeTax: true },
  },
  {
    key: 'order.config',
    group: 'general',
    isPublic: false,
    value: { unpaidOrderExpiryHours: 48, cashPickupWindowHours: 48, lowStockAlertEnabled: true },
  },
];

/** Creates missing settings; never overwrites values edited in the admin. */
export async function seedSettings(prisma: PrismaClient): Promise<void> {
  for (const s of SETTINGS) {
    await prisma.storeSetting.upsert({
      where: { key: s.key },
      update: {},
      create: { key: s.key, group: s.group, isPublic: s.isPublic, value: json(s.value) },
    });
  }
}

/** Delivery rate per municipality (USD). Editable in Admin → Settings → Shipping. */
const RATES: Record<string, { rate: number; free: number; days: [number, number] }> = {
  'TL-DI': { rate: 3, free: 50, days: [1, 2] },
  'TL-LI': { rate: 5, free: 150, days: [2, 3] },
  'TL-AL': { rate: 5, free: 150, days: [2, 3] },
  'TL-ER': { rate: 6, free: 150, days: [2, 4] },
  'TL-MT': { rate: 6, free: 150, days: [2, 4] },
  'TL-MF': { rate: 7, free: 150, days: [3, 5] },
  'TL-BA': { rate: 7, free: 150, days: [3, 5] },
  'TL-AN': { rate: 7, free: 150, days: [3, 5] },
  'TL-BO': { rate: 8, free: 150, days: [3, 5] },
  'TL-VI': { rate: 8, free: 150, days: [3, 6] },
  'TL-LA': { rate: 9, free: 150, days: [4, 7] },
  'TL-CO': { rate: 9, free: 150, days: [4, 7] },
  'TL-OE': { rate: 15, free: 250, days: [5, 10] },
};

export async function seedShippingZones(prisma: PrismaClient): Promise<void> {
  let order = 0;
  for (const m of TL_MUNICIPALITIES) {
    const r = RATES[m.code];
    if (!r) throw new Error(`No shipping rate defined for ${m.code}`);
    await prisma.shippingZone.upsert({
      where: { code: m.code },
      update: {},
      create: {
        code: m.code,
        name: m.name,
        rate: r.rate,
        freeShippingThreshold: r.free,
        estimatedDaysMin: r.days[0],
        estimatedDaysMax: r.days[1],
        sortOrder: order++,
      },
    });
  }
}
