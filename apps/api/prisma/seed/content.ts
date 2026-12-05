import { existsSync } from 'node:fs';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import type { HeroDiscountBadge, HeroFeature } from '@fonehaus/shared';
import { L, json } from './i18n';

const PUBLIC_DIR = path.resolve(__dirname, '../../../web/public/catalog');

// Fixed IDs make hero slides and the announcement idempotent across re-seeds.
const HERO_IDS = [
  '00000000-0000-7000-8000-00000000a001',
  '00000000-0000-7000-8000-00000000a002',
  '00000000-0000-7000-8000-00000000a003',
  '00000000-0000-7000-8000-00000000a004',
  '00000000-0000-7000-8000-00000000a005',
  '00000000-0000-7000-8000-00000000a006',
  '00000000-0000-7000-8000-00000000a007',
  '00000000-0000-7000-8000-00000000a008',
] as const;
const ANNOUNCEMENT_ID = '00000000-0000-7000-8000-00000000b001';

interface HeroSeed {
  id: string;
  /** Picture in apps/web/public/catalog/hero/ (1400 x 1000). A slide whose picture is missing is skipped. */
  file: string;
  link: string;
  eyebrow: ReturnType<typeof L>;
  headline: ReturnType<typeof L>;
  description: ReturnType<typeof L>;
  features: HeroFeature[];
  ctaLabel: ReturnType<typeof L>;
  badge?: HeroDiscountBadge;
}

const SHOP_NOW = L('SHOP NOW', 'SOSA AGORA', 'COMPRAR AGORA', 'BELI SEKARANG');
const JOIN_NOW = L('JOIN NOW', 'HATAMA AGORA', 'ADERIR AGORA', 'GABUNG SEKARANG');

const HEROES: HeroSeed[] = [
  {
    id: HERO_IDS[0],
    file: 'hero-4.webp',
    link: '/store?category=smartphones',
    eyebrow: L('SAMSUNG GALAXY A17 5G', 'SAMSUNG GALAXY A17 5G', 'SAMSUNG GALAXY A17 5G', 'SAMSUNG GALAXY A17 5G'),
    headline: L('STEADY VIDEO.\nBRIGHTER NIGHTS.', 'VÍDEU ESTAVEL.\nKALAN NAROMAN.', 'VÍDEO ESTÁVEL.\nNOITES MAIS CLARAS.', 'VIDEO STABIL.\nMALAM LEBIH TERANG.'),
    description: L('Capture more, shake less: the Galaxy A17 5G brings OIS to everyday photos and video.', 'Foti liu, hakfuk menus: Galaxy A17 5G lori OIS ba foto no vídeu loron-loron.', 'Capture mais, trema menos: o Galaxy A17 5G traz OIS para as fotos e vídeos do dia a dia.', 'Abadikan lebih banyak, goyang lebih sedikit: Galaxy A17 5G menghadirkan OIS untuk foto dan video sehari-hari.'),
    features: [
      { icon: 'camera', label: L('OIS', 'OIS', 'OIS', 'OIS'), caption: L('Steady photos & video', 'Foto no vídeu estavel', 'Fotos e vídeo estáveis', 'Foto & video stabil') },
      { icon: 'smartphone', label: L('5G', '5G', '5G', '5G'), caption: L('Fast connection', 'Konesaun lalais', 'Ligação rápida', 'Koneksi cepat') },
    ],
    ctaLabel: SHOP_NOW,
  },
  {
    id: HERO_IDS[1],
    file: 'hero-2.webp',
    link: '/store?category=audio',
    eyebrow: L('JBL • AUDIO', 'JBL • AUDIU', 'JBL • ÁUDIO', 'JBL • AUDIO'),
    headline: L('SOUND THAT\nMOVES YOU', 'SOM NE’EBÉ\nKOMOVE ITA', 'SOM QUE\nTE MOVE', 'SUARA YANG\nMENGGERAKKANMU'),
    description: L(
      'Party boxes, earbuds and headphones from JBL: bold sound for every moment.',
      'Party box, earbuds no headphone husi JBL: som forte ba momentu hotu-hotu.',
      'Party boxes, auriculares e headphones da JBL: som poderoso para todos os momentos.',
      'Party box, earbud, dan headphone dari JBL: suara bertenaga untuk setiap momen.',
    ),
    features: [
      { icon: 'speaker', label: L('Speakers', 'Alto-voz', 'Colunas', 'Speaker'), caption: L('Portable & party', 'Portátil no festa', 'Portáteis e de festa', 'Portabel & pesta') },
      { icon: 'earbuds', label: L('Earbuds', 'Earbuds', 'Auriculares', 'Earbud'), caption: L('True wireless', 'Wireless', 'Sem fios', 'Nirkabel') },
      { icon: 'headphones', label: L('Headphones', 'Headphone', 'Headphones', 'Headphone'), caption: L('Noise cancelling', 'Kansela ruídu', 'Cancelamento de ruído', 'Peredam bising') },
    ],
    ctaLabel: SHOP_NOW,
  },
  {
    id: HERO_IDS[2],
    file: 'hero-1.webp',
    link: '/store?category=smartphones',
    eyebrow: L('SAMSUNG GALAXY A07s', 'SAMSUNG GALAXY A07s', 'SAMSUNG GALAXY A07s', 'SAMSUNG GALAXY A07s'),
    headline: L('BIG SCREEN.\n6 YEARS OF UPDATES.', 'EKRAN BOOT.\nATUALIZASAUN TINAN 6.', 'ECRÃ GRANDE.\n6 ANOS DE ATUALIZAÇÕES.', 'LAYAR LEBAR.\nPEMBARUAN 6 TAHUN.'),
    description: L(
      '6.7" HD+ 90 Hz screen, Helio G99+ processor and Android 16, in three colours.',
      'Ekran 6.7" HD+ 90 Hz, prosesadór Helio G99+ no Android 16, iha kór tolu.',
      'Ecrã de 6,7" HD+ a 90 Hz, processador Helio G99+ e Android 16, em três cores.',
      'Layar 6,7" HD+ 90 Hz, prosesor Helio G99+, dan Android 16, dalam tiga warna.',
    ),
    features: [
      { icon: 'smartphone', label: L('90 Hz', '90 Hz', '90 Hz', '90 Hz'), caption: L('6.7" screen', 'Ekran 6.7"', 'Ecrã 6,7"', 'Layar 6,7"') },
      { icon: 'cpu', label: L('6nm', '6nm', '6nm', '6nm'), caption: L('Helio G99+', 'Helio G99+', 'Helio G99+', 'Helio G99+') },
      { icon: 'security', label: L('IP54', 'IP54', 'IP54', 'IP54'), caption: L('Water & dust', 'Bee no rai-ahu', 'Água e pó', 'Air & debu') },
    ],
    ctaLabel: SHOP_NOW,
  },
  {
    id: HERO_IDS[3],
    file: 'hero-3.webp',
    link: '/store?category=speakers',
    eyebrow: L('JBL PARTYBOX • SPEAKERS', 'JBL PARTYBOX • ALTO-VOZ', 'JBL PARTYBOX • COLUNAS', 'JBL PARTYBOX • SPEAKER'),
    headline: L('BRING THE\nPARTY', 'LORI FESTA\nBA OIN', 'LEVE A\nFESTA', 'BAWA\nPESTANYA'),
    description: L(
      'PartyBox On-the-Go 2 Plus with a light show and two wireless microphones, plus the rugged JBL Charge.',
      'PartyBox On-the-Go 2 Plus ho naroman no mikrofone sein kabu rua, no JBL Charge ne’ebé rezistente.',
      'PartyBox On-the-Go 2 Plus com luzes e dois microfones sem fios, e a robusta JBL Charge.',
      'PartyBox On-the-Go 2 Plus dengan lampu dan dua mikrofon nirkabel, plus JBL Charge yang tangguh.',
    ),
    features: [
      { icon: 'microphone', label: L('2 mics', 'Mikrofone 2', '2 microfones', '2 mikrofon'), caption: L('Wireless', 'Sein kabu', 'Sem fios', 'Nirkabel') },
      { icon: 'bluetooth', label: L('Bluetooth', 'Bluetooth', 'Bluetooth', 'Bluetooth'), caption: L('Stable connection', 'Ligasaun estavel', 'Ligação estável', 'Koneksi stabil') },
    ],
    ctaLabel: SHOP_NOW,
  },
  {
    id: HERO_IDS[4],
    file: 'hero-5.webp',
    link: '/store?category=smartphones',
    eyebrow: L('SAMSUNG GALAXY A37 5G', 'SAMSUNG GALAXY A37 5G', 'SAMSUNG GALAXY A37 5G', 'SAMSUNG GALAXY A37 5G'),
    headline: L('MORE POWER.\nLESS LAG.', 'FORSA LIU TAN.\nLAG MENUS.', 'MAIS POTÊNCIA.\nMENOS LAG.', 'TENAGA LEBIH.\nLAG LEBIH SEDIKIT.'),
    description: L('Performance for work, play and everything in between, in a lilac finish.', 'Dezempeñu ba servisu, halimar no buat hotu, ho kór lilás.', 'Desempenho para trabalho, diversão e tudo o resto, num acabamento lilás.', 'Performa untuk kerja, bermain, dan segalanya, dengan warna lilac.'),
    features: [],
    ctaLabel: SHOP_NOW,
  },
  {
    id: HERO_IDS[5],
    file: 'hero-7.webp',
    link: '/store?category=earbuds',
    eyebrow: L('SAMSUNG GALAXY BUDS4 PRO', 'SAMSUNG GALAXY BUDS4 PRO', 'SAMSUNG GALAXY BUDS4 PRO', 'SAMSUNG GALAXY BUDS4 PRO'),
    headline: L('PREMIUM SOUND.\nIN YOUR EARS.', 'SOM PREMIUM.\nIHA TILUN.', 'SOM PREMIUM.\nNOS OUVIDOS.', 'SUARA PREMIUM.\nDI TELINGAMU.'),
    description: L('Galaxy Buds4 Pro: a brushed-metal design made for everyday listening.', 'Galaxy Buds4 Pro: dezeñu metál “brushed” ba rona loron-loron.', 'Galaxy Buds4 Pro: um design em metal escovado feito para ouvir todos os dias.', 'Galaxy Buds4 Pro: desain logam brushed untuk mendengarkan sehari-hari.'),
    features: [],
    ctaLabel: SHOP_NOW,
  },
  {
    id: HERO_IDS[6],
    file: 'hero-6.webp',
    link: '/store?category=smartphones',
    eyebrow: L('SAMSUNG GALAXY A57 | A37 | A27 5G', 'SAMSUNG GALAXY A57 | A37 | A27 5G', 'SAMSUNG GALAXY A57 | A37 | A27 5G', 'SAMSUNG GALAXY A57 | A37 | A27 5G'),
    headline: L('AWESOME.\nGALAXY A SERIES', 'AWESOME.\nGALAXY A SERIES', 'AWESOME.\nGALAXY SÉRIE A', 'AWESOME.\nGALAXY SERI A'),
    description: L(
      'Galaxy A57, A37 and A27 5G: three Galaxy A phones for every style, with Galaxy Buds and Watch to match.',
      'Galaxy A57, A37 no A27 5G: telemóvel Galaxy A tolu ba estilu hotu-hotu, ho Galaxy Buds no Watch.',
      'Galaxy A57, A37 e A27 5G: três telemóveis Galaxy A para todos os estilos, com Galaxy Buds e Watch a condizer.',
      'Galaxy A57, A37, dan A27 5G: tiga ponsel Galaxy A untuk setiap gaya, lengkap dengan Galaxy Buds dan Watch.',
    ),
    features: [],
    ctaLabel: SHOP_NOW,
  },
  {
    id: HERO_IDS[7],
    file: 'hero-8.webp',
    link: '/rewards',
    eyebrow: L('FONEHAUS REWARDS CLUB', 'FONEHAUS REWARDS CLUB', 'FONEHAUS REWARDS CLUB', 'FONEHAUS REWARDS CLUB'),
    headline: L('SHOP MORE.\nGET REWARDED.', 'SOSA LIU TAN.\nHETAN REKOMPENSA.', 'COMPRE MAIS.\nSEJA RECOMPENSADO.', 'BELANJA LEBIH.\nDAPAT HADIAH.'),
    description: L(
      'Join the Rewards Club for free and enjoy member benefits every time you shop with us, in store or online.',
      'Hatama ba Rewards Club ho gratuita no goza benefísiu membru bainhira sosa ho ami, iha loja ka online.',
      'Adira gratuitamente ao Rewards Club e aproveite benefícios de membro sempre que comprar connosco, em loja ou online.',
      'Gabung Rewards Club secara gratis dan nikmati manfaat anggota setiap berbelanja bersama kami, di toko maupun online.',
    ),
    features: [
      { icon: 'gift', label: L('FREE', 'GRATUITA', 'GRÁTIS', 'GRATIS'), caption: L('To join', 'Atu hatama', 'Para aderir', 'Untuk bergabung') },
      { icon: 'power', label: L('3 levels', 'Nivel 3', '3 níveis', '3 tingkat'), caption: L('Member, Plus, Elite', 'Membru, Plus, Elite', 'Membro, Plus, Elite', 'Member, Plus, Elite') },
    ],
    ctaLabel: JOIN_NOW,
  },
];

/** Hero slides (only those whose picture exists) and a store announcement. No flash sale is seeded: create one in Admin → Flash sales. */
export async function seedContent(prisma: PrismaClient, productId: Map<string, string>): Promise<void> {
  void productId;
  let order = 0;
  let made = 0;
  for (const h of HEROES) {
    if (!existsSync(path.join(PUBLIC_DIR, 'hero', h.file))) continue;
    const plain = (t: string | undefined) => (t ?? '').replace(/\n/g, ' ');
    await prisma.heroSlide.upsert({
      where: { id: h.id },
      update: {},
      create: {
        id: h.id,
        eyebrow: json(h.eyebrow),
        headline: json(h.headline),
        description: json(h.description),
        features: json(h.features),
        ctaLabel: json(h.ctaLabel),
        ctaUrl: h.link,
        discountBadge: h.badge ? json(h.badge) : undefined,
        imageUrl: `/catalog/hero/${h.file}`,
        imageAlt: json(L(plain(h.headline.en), plain(h.headline.tet), plain(h.headline.pt), plain(h.headline.id))),
        sortOrder: order++,
        isActive: true,
      },
    });
    made++;
  }

  await prisma.announcement.upsert({
    where: { id: ANNOUNCEMENT_ID },
    update: {},
    create: {
      id: ANNOUNCEMENT_ID,
      message: json(
        L(
          'More phones. More choice. Pay by bank transfer, T-Pay, Mosan, PayPal or cash at our office.',
          'Telemóvel liu tan. Eskolla liu tan. Selu ho transferénsia bankária, T-Pay, Mosan, PayPal ka osan kontante iha ami-nia eskritóriu.',
          'Mais telemóveis. Mais escolha. Pague por transferência bancária, T-Pay, Mosan, PayPal ou em dinheiro no nosso escritório.',
          'Lebih banyak ponsel. Lebih banyak pilihan. Bayar lewat transfer bank, T-Pay, Mosan, PayPal, atau tunai di kantor kami.',
        ),
      ),
      linkUrl: '/store',
      linkLabel: json(L('Shop now', 'Sosa agora', 'Comprar agora', 'Belanja sekarang')),
      style: 'PROMO',
      sortOrder: 0,
    },
  });

  console.log(`  ${made} hero slide(s), 1 announcement (no flash sale seeded)`);
}
