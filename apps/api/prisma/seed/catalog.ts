import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import type { LocalizedText, ProductSpec, VariantAttributes } from '@fonehaus/shared';
import { L, json, same } from './i18n';

/**
 * FoneHaus starter catalog, built from the product posters the shop supplied (Mintt, Samsung, Redmi, JBL, hoco).
 *
 *  - Only prices printed on the posters are used. Where a poster shows no price the product is created as a DRAFT with price 0 and
 *    no stock: open it in Admin → Products, enter the real price and stock, then publish it.
 *  - Stock for priced products is a placeholder (STARTER_STOCK) until the real count is entered in Admin → Inventory.
 *  - Pictures live in apps/web/public/catalog/ (products/<slug>/main.webp + gallery-*.webp, categories/, brands/).
 *  - Re-running never overwrites anything edited in the admin (existing slugs are left alone).
 */

const STARTER_STOCK = 10;
const PUBLIC_DIR = path.resolve(__dirname, '../../../web/public/catalog');

/** Public URL of a catalog picture if the file exists, else null. */
function file(rel: string): string | null {
  return existsSync(path.join(PUBLIC_DIR, rel)) ? `/catalog/${rel.replace(/\\/g, '/')}` : null;
}

function productImages(slug: string): string[] {
  const dir = path.join(PUBLIC_DIR, 'products', slug);
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir).filter((n) => /\.(webp|png|jpe?g)$/i.test(n));
  const main = names.filter((n) => /^main\./i.test(n));
  const rest = names.filter((n) => !/^main\./i.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return [...main, ...rest].map((n) => `/catalog/products/${slug}/${n}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Categories
// ─────────────────────────────────────────────────────────────────────────────

interface CategorySeed {
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  parent?: string;
  icon: string;
  /** 1-based position in the homepage "Shop by Category" grid. */
  home?: number;
  /** Picture file name (without extension) in public/catalog/categories/. */
  image?: string;
}

const CATEGORIES: CategorySeed[] = [
  { slug: 'smartphones', icon: 'smartphone', home: 1, image: 'smartphones', name: L('Smartphones', 'Telemóvel', 'Smartphones', 'Ponsel Pintar'), description: L('Samsung, Redmi and Mintt smartphones for every budget.', 'Smartphone Samsung, Redmi no Mintt ba orsamentu hotu-hotu.', 'Smartphones Samsung, Redmi e Mintt para todos os orçamentos.', 'Ponsel Samsung, Redmi, dan Mintt untuk semua anggaran.') },
  { slug: 'audio', icon: 'headphones', image: 'headphones', name: L('Audio', 'Audiu', 'Áudio', 'Audio'), description: L('Speakers, earbuds and headphones.', 'Alto-voz, earbuds no headphone.', 'Colunas, auriculares e headphones.', 'Speaker, earbud, dan headphone.') },
  { slug: 'wearables', icon: 'watch', image: 'wearables', name: L('Wearables', 'Wearable', 'Wearables', 'Perangkat Wearable'), description: L('Smartwatches and connected gadgets.', 'Relójiu matenek no gadjet konektadu.', 'Smartwatches e gadgets ligados.', 'Jam tangan pintar dan gadget terhubung.') },
  { slug: 'speakers', parent: 'audio', icon: 'speaker', home: 2, image: 'speakers', name: L('Speakers', 'Alto-Voz', 'Colunas', 'Speaker'), description: L('Portable and party Bluetooth speakers.', 'Alto-voz Bluetooth portátil no ba festa.', 'Colunas Bluetooth portáteis e de festa.', 'Speaker Bluetooth portabel dan pesta.') },
  { slug: 'earbuds', parent: 'audio', icon: 'earbuds', home: 3, image: 'earbuds', name: L('Earbuds', 'Fone Tilun', 'Auriculares', 'Earbud'), description: L('True wireless earbuds.', 'Earbuds wireless.', 'Auriculares totalmente sem fios.', 'Earbud nirkabel sejati.') },
  { slug: 'headphones', parent: 'audio', icon: 'headphones', home: 4, image: 'headphones', name: L('Headphones', 'Headphone', 'Auscultadores', 'Headphone'), description: L('Headphones for immersive sound.', 'Headphone ba som imersivu.', 'Auscultadores para som imersivo.', 'Headphone untuk suara imersif.') },
  { slug: 'smartwatches', parent: 'wearables', icon: 'watch', home: 5, image: 'wearables', name: L('Smartwatches', 'Relójiu Matenek', 'Smartwatches', 'Jam Tangan Pintar'), description: L('Calls, notifications and health on your wrist.', 'Xamada, notifikasaun no saúde iha ita-nia liman.', 'Chamadas, notificações e saúde no pulso.', 'Panggilan, notifikasi, dan kesehatan di pergelangan tangan.') },
  { slug: 'accessories', icon: 'accessories', home: 6, image: 'accessories', name: L('Accessories', 'Asesóriu', 'Acessórios', 'Aksesori'), description: L('Handy gadgets and everyday accessories.', 'Gadjet útil no asesóriu loron-loron nian.', 'Gadgets práticos e acessórios do dia a dia.', 'Gadget praktis dan aksesori sehari-hari.') },
];

// ─────────────────────────────────────────────────────────────────────────────
// Brands
// ─────────────────────────────────────────────────────────────────────────────

const BRANDS = [
  { slug: 'samsung', name: 'Samsung' },
  { slug: 'mintt', name: 'Mintt' },
  { slug: 'xiaomi', name: 'Xiaomi' },
  { slug: 'apple', name: 'Apple' },
  { slug: 'jbl', name: 'JBL' },
  { slug: 'hoco', name: 'hoco' },
];

// ─────────────────────────────────────────────────────────────────────────────
// Products
// ─────────────────────────────────────────────────────────────────────────────

const SPEC = {
  display: L('Display', 'Ekran', 'Ecrã', 'Layar'),
  processor: L('Processor', 'Prosesadór', 'Processador', 'Prosesor'),
  memory: L('Memory', 'Memória', 'Memória', 'Memori'),
  storage: L('Storage', 'Armazenamentu', 'Armazenamento', 'Penyimpanan'),
  camera: L('Camera', 'Kámara', 'Câmara', 'Kamera'),
  software: L('Software', 'Software', 'Software', 'Perangkat lunak'),
  water: L('Water resistance', 'Rezisténsia ba bee', 'Resistência à água', 'Ketahanan air'),
  colours: L('Colours', 'Kór sira', 'Cores', 'Warna'),
  features: L('Highlights', 'Aspetu prinsipál', 'Destaques', 'Keunggulan'),
  support: L('Updates', 'Atualizasaun', 'Atualizações', 'Pembaruan'),
  charging: L('Charging', 'Karregamentu', 'Carregamento', 'Pengisian daya'),
  battery: L('Battery', 'Bateria', 'Bateria', 'Baterai'),
  frontCamera: L('Front camera', 'Kámara oin', 'Câmara frontal', 'Kamera depan'),
  weight: L('Weight', 'Todan', 'Peso', 'Berat'),
  connectivity: L('Connectivity', 'Konektividade', 'Conectividade', 'Konektivitas'),
  extras: L('In the box', 'Iha kaixa laran', 'Na caixa', 'Dalam kotak'),
};

const spec = (label: LocalizedText, value: string | LocalizedText): ProductSpec => ({ label, value: typeof value === 'string' ? same(value) : value });

interface ProductSeed {
  slug: string;
  sku: string;
  category: string;
  brand: string;
  name: string;
  short: LocalizedText;
  /** Printed on the poster. Omit when the poster shows no price: the product is then created as a DRAFT. */
  price?: number;
  /** Opening stock when the real count is known; otherwise priced products start with STARTER_STOCK. */
  stock?: number;
  isNew?: boolean;
  featured?: boolean;
  specs: ProductSpec[];
  tags: string[];
  attributes?: VariantAttributes;
  /** Several priced options (e.g. RAM + storage). The first one is the default; `sku` / `price` above are then unused. */
  variants?: Array<{ sku: string; name: string; price: number; attributes: VariantAttributes; stock?: number }>;
}

const PRODUCTS: ProductSeed[] = [
  // ── Mintt (prices from the posters) ───────────────────────────────────────
  {
    slug: 'mintt-niu-2', sku: 'FH-MNT-NIU2', category: 'smartphones', brand: 'mintt', name: 'Mintt NIU 2', price: 115, isNew: true, featured: true,
    short: L('8GB RAM (4GB + 4GB virtual) and 64GB storage at a friendly price.', 'RAM 8GB (4GB + 4GB virtual) no armazenamentu 64GB ho folin di’ak.', 'RAM de 8GB (4GB + 4GB virtual) e 64GB de armazenamento a um preço amigável.', 'RAM 8GB (4GB + 4GB virtual) dan penyimpanan 64GB dengan harga bersahabat.'),
    specs: [spec(SPEC.memory, '8GB (4GB RAM + 4GB virtual)'), spec(SPEC.storage, '64GB')],
    tags: ['mintt', 'smartphone', '64gb'], attributes: { storage: '64GB' },
  },
  {
    slug: 'mintt-p26', sku: 'FH-MNT-P26', category: 'smartphones', brand: 'mintt', name: 'Mintt P26', price: 104, isNew: true, featured: true,
    short: L('6GB RAM (3GB + 3GB virtual) and 32GB storage, a triple-camera design.', 'RAM 6GB (3GB + 3GB virtual) no armazenamentu 32GB, dezeñu ho kámara tolu.', 'RAM de 6GB (3GB + 3GB virtual) e 32GB de armazenamento, com design de câmara tripla.', 'RAM 6GB (3GB + 3GB virtual) dan penyimpanan 32GB, desain kamera tiga.'),
    specs: [spec(SPEC.memory, '6GB (3GB RAM + 3GB virtual)'), spec(SPEC.storage, '32GB')],
    tags: ['mintt', 'smartphone', '32gb'], attributes: { storage: '32GB' },
  },
  {
    slug: 'mintt-m6-se', sku: 'FH-MNT-M6SE', category: 'smartphones', brand: 'mintt', name: 'Mintt M6 SE', price: 99, isNew: true, featured: true,
    short: L('3GB RAM and 32GB storage: an easy first smartphone.', 'RAM 3GB no armazenamentu 32GB: smartphone dahuluk ne’ebé fásil.', 'RAM de 3GB e 32GB de armazenamento: um primeiro smartphone descomplicado.', 'RAM 3GB dan penyimpanan 32GB: ponsel pertama yang mudah.'),
    specs: [spec(SPEC.memory, '3GB'), spec(SPEC.storage, '32GB')],
    tags: ['mintt', 'smartphone', '32gb'], attributes: { storage: '32GB' },
  },
  {
    slug: 'mintt-rival-4', sku: 'FH-MNT-RIV4', category: 'smartphones', brand: 'mintt', name: 'Mintt Rival 4', price: 133, isNew: true, featured: true,
    short: L('8GB RAM (4GB + 4GB virtual) and 128GB storage with an AI camera.', 'RAM 8GB (4GB + 4GB virtual) no armazenamentu 128GB ho kámara AI.', 'RAM de 8GB (4GB + 4GB virtual) e 128GB de armazenamento com câmara AI.', 'RAM 8GB (4GB + 4GB virtual) dan penyimpanan 128GB dengan kamera AI.'),
    specs: [spec(SPEC.memory, '8GB (4GB RAM + 4GB virtual)'), spec(SPEC.storage, '128GB')],
    tags: ['mintt', 'smartphone', '128gb'], attributes: { storage: '128GB' },
  },

  // ── Samsung / Redmi (no price on the posters → draft) ─────────────────────
  {
    slug: 'samsung-galaxy-a27-5g', sku: 'FH-SAM-A27', category: 'smartphones', brand: 'samsung', name: 'Samsung Galaxy A27 5G', isNew: true,
    short: L('5G smartphone made to last, with IP64 water and dust resistance.', 'Smartphone 5G ne’ebé dura, ho rezisténsia IP64 ba bee no rai-ahu.', 'Smartphone 5G feito para durar, com resistência IP64 à água e ao pó.', 'Ponsel 5G yang awet dengan ketahanan air dan debu IP64.'),
    specs: [spec(SPEC.water, 'IP64'), spec(SPEC.connectivity, '5G'), spec(SPEC.colours, 'Pink, Navy, Black')],
    tags: ['samsung', 'galaxy', '5g', 'ip64'],
  },
  {
    slug: 'samsung-galaxy-a17-5g', sku: 'FH-SAM-A17', category: 'smartphones', brand: 'samsung', name: 'Samsung Galaxy A17 5G', isNew: true,
    short: L('Steady video and brighter night photos with OIS.', 'Vídeu estavel no foto kalan ne’ebé naroman liu ho OIS.', 'Vídeo estável e fotos noturnas mais brilhantes com OIS.', 'Video stabil dan foto malam lebih terang dengan OIS.'),
    specs: [spec(SPEC.camera, 'OIS (optical image stabilisation)'), spec(SPEC.connectivity, '5G')],
    tags: ['samsung', 'galaxy', '5g', 'ois'],
  },
  {
    slug: 'samsung-galaxy-a37-5g', sku: 'FH-SAM-A37', category: 'smartphones', brand: 'samsung', name: 'Samsung Galaxy A37 5G', isNew: true,
    short: L('Performance with more power and less lag.', 'Dezempeñu ho forsa liu no lag menus.', 'Desempenho com mais potência e menos lag.', 'Performa dengan tenaga lebih besar dan lag lebih sedikit.'),
    specs: [spec(SPEC.connectivity, '5G'), spec(SPEC.colours, 'Lilac')],
    tags: ['samsung', 'galaxy', '5g'],
  },
  {
    slug: 'samsung-galaxy-a07s', sku: 'FH-SAM-A07S', category: 'smartphones', brand: 'samsung', name: 'Samsung Galaxy A07s', isNew: true,
    short: L('6.7" HD+ 90 Hz screen, Helio G99+ processor and 6 years of updates.', 'Ekran 6.7" HD+ 90 Hz, prosesadór Helio G99+ no atualizasaun tinan 6.', 'Ecrã de 6,7" HD+ a 90 Hz, processador Helio G99+ e 6 anos de atualizações.', 'Layar 6,7" HD+ 90 Hz, prosesor Helio G99+, dan pembaruan 6 tahun.'),
    specs: [
      spec(SPEC.display, '6.7" HD+ TFT, 90 Hz'),
      spec(SPEC.processor, 'MediaTek Helio G99+ (6nm)'),
      spec(SPEC.software, 'One UI 8, Android 16'),
      spec(SPEC.support, 'Up to 6 generations of upgrades, 6 years of updates'),
      spec(SPEC.water, 'IP54'),
      spec(SPEC.colours, 'Lavender, Green, Black'),
    ],
    tags: ['samsung', 'galaxy', 'a07s'],
  },
  {
    slug: 'redmi-17', sku: 'FH-RDM-17', category: 'smartphones', brand: 'xiaomi', name: 'Redmi 17', isNew: true,
    short: L('50MP AI camera and the first Redmi with a Dynamic RGB charging light.', 'Kámara AI 50MP no Redmi dahuluk ho naroman RGB dinámiku bainhira karega.', 'Câmara AI de 50MP e o primeiro Redmi com luz RGB dinâmica de carregamento.', 'Kamera AI 50MP dan Redmi pertama dengan lampu RGB dinamis saat mengisi daya.'),
    specs: [spec(SPEC.camera, '50MP AI camera'), spec(SPEC.charging, 'Dynamic RGB charging light'), spec(SPEC.software, 'Xiaomi HyperOS')],
    tags: ['redmi', 'xiaomi', 'hyperos'],
  },
  {
    slug: 'redmi-15c', sku: 'FH-RDM-15C', category: 'smartphones', brand: 'xiaomi', name: 'Redmi 15C', isNew: true, featured: true,
    short: L('Massive 6000mAh (typ) battery and an immersive 6.9" display.', 'Bateria 6000mAh (tip.) boot no ekran 6.9" ne’ebé imersivu.', 'Bateria enorme de 6000mAh (típ.) e ecrã imersivo de 6,9".', 'Baterai besar 6000mAh (tipikal) dan layar imersif 6,9".'),
    specs: [
      spec(SPEC.display, '6.9" display'),
      spec(SPEC.battery, '6000mAh (typ)'),
      spec(SPEC.memory, '4GB / 6GB / 8GB RAM'),
      spec(SPEC.storage, '128GB / 256GB'),
      spec(SPEC.colours, 'Blue, Peach, Mint, Black'),
    ],
    tags: ['redmi', 'xiaomi', '15c', '6000mah'],
    variants: [
      { sku: 'FH-RDM-15C-4-128', name: '4GB + 128GB', price: 129, attributes: { memory: '4GB', storage: '128GB' } },
      { sku: 'FH-RDM-15C-6-128', name: '6GB + 128GB', price: 139, attributes: { memory: '6GB', storage: '128GB' } },
      { sku: 'FH-RDM-15C-8-256', name: '8GB + 256GB', price: 169, attributes: { memory: '8GB', storage: '256GB' } },
    ],
  },
  {
    slug: 'iphone-18-pro', sku: 'FH-APL-IP18P', category: 'smartphones', brand: 'apple', name: 'iPhone 18 Pro', isNew: true, featured: true,
    short: L('6.3-inch Super Retina XDR display with 120Hz ProMotion, the A20 Pro chip and a 48MP Pro Fusion camera system.', 'Ekran Super Retina XDR 6.3-inch ho ProMotion 120Hz, xip A20 Pro no sistema kámara Pro Fusion 48MP.', 'Ecrã Super Retina XDR de 6,3 polegadas com ProMotion a 120Hz, chip A20 Pro e sistema de câmaras Pro Fusion de 48MP.', 'Layar Super Retina XDR 6,3 inci dengan ProMotion 120Hz, chip A20 Pro, dan sistem kamera Pro Fusion 48MP.'),
    specs: [
      spec(SPEC.display, '6.3-inch Super Retina XDR OLED, up to 120Hz ProMotion'),
      spec(SPEC.processor, 'A20 Pro chip'),
      spec(SPEC.camera, '48MP Pro Fusion camera system'),
      spec(SPEC.frontCamera, '18MP Center Stage front camera'),
      spec(SPEC.storage, '256GB, with options up to 2TB'),
      spec(SPEC.weight, '211 g'),
      spec(SPEC.colours, 'Burgundy, Glacier, Silver, Black'),
    ],
    tags: ['apple', 'iphone', 'iphone 18 pro', 'a20 pro'],
    variants: [
      { sku: 'FH-APL-IP18P-256', name: '256GB', price: 1465.62, stock: 4, attributes: { storage: '256GB' } },
    ],
  },

  // ── JBL (six prices from the "Gift ideas" poster) ─────────────────────────
  {
    slug: 'jbl-sense-lite', sku: 'FH-JBL-SENSELITE', category: 'earbuds', brand: 'jbl', name: 'JBL Sense Lite', price: 110, featured: true,
    short: L('Open-ear wireless earbuds in black or white.', 'Earbuds wireless “open-ear” ho kór metin ka mutin.', 'Auriculares sem fios open-ear em preto ou branco.', 'Earbud nirkabel open-ear warna hitam atau putih.'),
    specs: [spec(SPEC.colours, 'Black, White')], tags: ['jbl', 'earbuds', 'open-ear'],
  },
  {
    slug: 'jbl-soundgear-clips', sku: 'FH-JBL-CLIPS', category: 'earbuds', brand: 'jbl', name: 'JBL Soundgear Clips', price: 129, featured: true,
    short: L('Clip-on open-ear earbuds with a see-through charging case.', 'Earbuds “clip-on” open-ear ho kaixa karregamentu transparente.', 'Auriculares clip-on open-ear com estojo de carregamento transparente.', 'Earbud clip-on open-ear dengan casing pengisi daya transparan.'),
    specs: [spec(SPEC.colours, 'Black, White')], tags: ['jbl', 'earbuds', 'clip'],
  },
  {
    slug: 'jbl-sense-pro', sku: 'FH-JBL-SENSEPRO', category: 'earbuds', brand: 'jbl', name: 'JBL Sense Pro', price: 159, featured: true,
    short: L('Premium open-ear wireless earbuds in black or white.', 'Earbuds wireless premium “open-ear” ho kór metin ka mutin.', 'Auriculares sem fios open-ear premium em preto ou branco.', 'Earbud nirkabel open-ear premium warna hitam atau putih.'),
    specs: [spec(SPEC.colours, 'Black, White')], tags: ['jbl', 'earbuds', 'open-ear'],
  },
  {
    slug: 'jbl-endurance-pace', sku: 'FH-JBL-PACE', category: 'headphones', brand: 'jbl', name: 'JBL Endurance Pace', price: 89, featured: true,
    short: L('Open-ear sports headphones in black or white.', 'Headphone desportu “open-ear” ho kór metin ka mutin.', 'Auscultadores desportivos open-ear em preto ou branco.', 'Headphone olahraga open-ear warna hitam atau putih.'),
    specs: [spec(SPEC.colours, 'Black, White')], tags: ['jbl', 'headphones', 'sport'],
  },
  {
    slug: 'jbl-endurance-peak-4', sku: 'FH-JBL-PEAK4', category: 'earbuds', brand: 'jbl', name: 'JBL Endurance Peak 4', price: 129, featured: true,
    short: L('Secure-fit sports earbuds with ear hooks, in black or white.', 'Earbuds desportu ho gancho ba tilun, kór metin ka mutin.', 'Auriculares desportivos com gancho para a orelha, em preto ou branco.', 'Earbud olahraga dengan pengait telinga, warna hitam atau putih.'),
    specs: [spec(SPEC.colours, 'Black, White')], tags: ['jbl', 'earbuds', 'sport'],
  },
  {
    slug: 'jbl-endurance-zone', sku: 'FH-JBL-ZONE', category: 'earbuds', brand: 'jbl', name: 'JBL Endurance Zone', price: 129, featured: true,
    short: L('Sports earbuds with ear hooks and a charging case, in black or white.', 'Earbuds desportu ho gancho ba tilun no kaixa karregamentu, kór metin ka mutin.', 'Auriculares desportivos com gancho e estojo de carregamento, em preto ou branco.', 'Earbud olahraga dengan pengait telinga dan casing pengisi daya, warna hitam atau putih.'),
    specs: [spec(SPEC.colours, 'Black, White')], tags: ['jbl', 'earbuds', 'sport'],
  },

  // ── JBL / Samsung / hoco (no price on the posters → draft) ────────────────
  {
    slug: 'jbl-charge-essential-3-se', sku: 'FH-JBL-CHARGE3SE', category: 'speakers', brand: 'jbl', name: 'JBL Charge Essential 3 SE',
    short: L('Bold JBL sound in a rugged portable Bluetooth speaker.', 'Som JBL forte iha alto-voz Bluetooth portátil ne’ebé rezistente.', 'Som JBL poderoso numa coluna Bluetooth portátil resistente.', 'Suara JBL yang bertenaga dalam speaker Bluetooth portabel yang tangguh.'),
    specs: [spec(SPEC.connectivity, 'Bluetooth')], tags: ['jbl', 'speaker', 'portable'],
  },
  {
    slug: 'jbl-flip-essential-3-se', sku: 'FH-JBL-FLIP3SE', category: 'speakers', brand: 'jbl', name: 'JBL Flip Essential 3 SE',
    short: L('Portable Bluetooth speaker with the signature JBL sound.', 'Alto-voz Bluetooth portátil ho som JBL ne’ebé karakterístiku.', 'Coluna Bluetooth portátil com o som inconfundível da JBL.', 'Speaker Bluetooth portabel dengan suara khas JBL.'),
    specs: [spec(SPEC.connectivity, 'Bluetooth')], tags: ['jbl', 'speaker', 'portable'],
  },
  {
    slug: 'jbl-partybox-330', sku: 'FH-JBL-PB330', category: 'speakers', brand: 'jbl', name: 'JBL PartyBox 330',
    short: L('Big party speaker with a light show and a pull-out handle with wheels.', 'Alto-voz boot ba festa ho naroman no kabun ho roda.', 'Coluna de festa com espetáculo de luzes e pega extensível com rodas.', 'Speaker pesta besar dengan lampu dan gagang tarik beroda.'),
    specs: [spec(SPEC.features, 'Light show, trolley handle and wheels')], tags: ['jbl', 'partybox', 'party'],
  },
  {
    slug: 'jbl-partybox-on-the-go-2-plus', sku: 'FH-JBL-PBOTG2P', category: 'speakers', brand: 'jbl', name: 'JBL PartyBox On-the-Go 2 Plus',
    short: L('Portable party speaker with light show and two wireless microphones.', 'Alto-voz festa portátil ho naroman no mikrofone sein kabu rua.', 'Coluna de festa portátil com luzes e dois microfones sem fios.', 'Speaker pesta portabel dengan lampu dan dua mikrofon nirkabel.'),
    specs: [spec(SPEC.features, 'Light show, shoulder strap'), spec(SPEC.extras, '2 wireless microphones')], tags: ['jbl', 'partybox', 'karaoke'],
  },
  {
    slug: 'jbl-live-beam-4', sku: 'FH-JBL-BEAM4', category: 'earbuds', brand: 'jbl', name: 'JBL Live Beam 4', isNew: true,
    short: L('Wireless earbuds with a smart touch-screen charging case.', 'Earbuds wireless ho kaixa karregamentu ho ekran-toke matenek.', 'Auriculares sem fios com estojo de carregamento com ecrã tátil.', 'Earbud nirkabel dengan casing pengisi daya layar sentuh pintar.'),
    specs: [spec(SPEC.features, 'Smart display charging case')], tags: ['jbl', 'earbuds', 'live'],
  },
  {
    slug: 'jbl-live-680nc', sku: 'FH-JBL-LIVE680NC', category: 'headphones', brand: 'jbl', name: 'JBL Live 680NC',
    short: L('On-ear wireless headphones with noise cancelling.', 'Headphone wireless “on-ear” ho kansela ruídu.', 'Auscultadores sem fios on-ear com cancelamento de ruído.', 'Headphone nirkabel on-ear dengan peredam bising.'),
    specs: [spec(SPEC.features, 'Noise cancelling (NC)')], tags: ['jbl', 'headphones', 'nc'],
  },
  {
    slug: 'samsung-galaxy-buds4-pro', sku: 'FH-SAM-BUDS4PRO', category: 'earbuds', brand: 'samsung', name: 'Samsung Galaxy Buds4 Pro', isNew: true,
    short: L('Premium Galaxy earbuds with a brushed-metal stem design.', 'Earbuds Galaxy premium ho dezeñu metál “brushed”.', 'Auriculares Galaxy premium com design de haste em metal escovado.', 'Earbud Galaxy premium dengan desain tangkai logam brushed.'),
    specs: [spec(SPEC.connectivity, 'Bluetooth')], tags: ['samsung', 'galaxy', 'earbuds'],
  },
  {
    slug: 'hoco-eq2-earbuds', sku: 'FH-HOCO-EQ2', category: 'earbuds', brand: 'hoco', name: 'hoco EQ2 Thought True Wireless Headset',
    short: L('True wireless Bluetooth headset with app support.', 'Headset Bluetooth wireless ho suporta aplikasaun.', 'Headset Bluetooth totalmente sem fios com suporte para app.', 'Headset Bluetooth nirkabel sejati dengan dukungan aplikasi.'),
    specs: [spec(SPEC.connectivity, 'Bluetooth, companion app')], tags: ['hoco', 'earbuds', 'tws'],
  },
  {
    slug: 'hoco-y41-smart-watch', sku: 'FH-HOCO-Y41', category: 'smartwatches', brand: 'hoco', name: 'hoco Y41 Smart Watch (Call Version)',
    short: L('Smart watch with Bluetooth calling and a bright colour display.', 'Relójiu matenek ho xamada Bluetooth no ekran kór naroman.', 'Smartwatch com chamadas Bluetooth e ecrã a cores brilhante.', 'Jam tangan pintar dengan panggilan Bluetooth dan layar warna cerah.'),
    specs: [spec(SPEC.features, 'Bluetooth calling (call version)')], tags: ['hoco', 'smartwatch', 'calls'],
  },
  {
    slug: 'hoco-hx602-foldable-fan', sku: 'FH-HOCO-HX602', category: 'accessories', brand: 'hoco', name: 'hoco HX602 Transparent Foldable Fan',
    short: L('Foldable handheld fan with a transparent body and digital display.', 'Ventilador liman nian ne’ebé bele dobra, ho isin transparente no ekran dijitál.', 'Ventoinha de mão dobrável com corpo transparente e visor digital.', 'Kipas genggam lipat dengan bodi transparan dan layar digital.'),
    specs: [spec(SPEC.features, 'Foldable, transparent body, digital display')], tags: ['hoco', 'fan', 'gadget'],
  },

  // ── hoco (price and stock supplied by the shop) ───────────────────────────
  {
    slug: 'hoco-y25-smart-sports-watch', sku: 'FH-HOCO-Y25', category: 'smartwatches', brand: 'hoco', name: 'hoco Y25 Smart Sports Watch', price: 85, stock: 12, isNew: true,
    short: L('Smart sports watch with a colour display and a soft black silicone strap.', 'Relójiu matenek desportu ho ekran kór no tali silikón metin ne’ebé nakloke.', 'Smartwatch desportivo com ecrã a cores e pulseira de silicone preta macia.', 'Jam tangan pintar olahraga dengan layar warna dan tali silikon hitam yang lembut.'),
    specs: [spec(SPEC.features, 'Smart sports watch, colour display'), spec(SPEC.colours, 'Black')], tags: ['hoco', 'smartwatch', 'sport', 'y25'],
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Seeding
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Creates the starter categories, brands and products. Anything that already exists (by slug / SKU) is left untouched, so
 * re-running the seed never overwrites prices, stock or translations edited in the admin.
 * Returns product ids by slug for the content seed (hero slides).
 */
export async function seedCatalog(prisma: PrismaClient): Promise<Map<string, string>> {
  // Categories — parents first so children can reference them.
  const categoryId = new Map<string, string>();
  const ordered = [...CATEGORIES.filter((c) => !c.parent), ...CATEGORIES.filter((c) => c.parent)];
  let sort = 0;
  for (const c of ordered) {
    const row = await prisma.category.upsert({
      where: { slug: c.slug },
      update: {},
      create: {
        slug: c.slug,
        name: json(c.name),
        description: json(c.description),
        imageUrl: c.image ? file(`categories/${c.image}.webp`) : null,
        iconKey: c.icon,
        parentId: c.parent ? categoryId.get(c.parent) : null,
        sortOrder: sort++,
        showOnHome: c.home !== undefined,
        homeOrder: c.home ?? 0,
      },
    });
    categoryId.set(c.slug, row.id);
  }

  // Brands
  const brandId = new Map<string, string>();
  let brandSort = 0;
  for (const b of BRANDS) {
    const row = await prisma.brand.upsert({
      where: { slug: b.slug },
      update: {},
      create: { slug: b.slug, name: b.name, logoUrl: file(`brands/${b.slug}.png`) ?? file(`brands/${b.slug}.svg`), sortOrder: brandSort++ },
    });
    brandId.set(b.slug, row.id);
  }

  // Products
  const productId = new Map<string, string>();
  let created = 0;
  let drafts = 0;
  for (const p of PRODUCTS) {
    const existing = await prisma.product.findUnique({ where: { slug: p.slug }, select: { id: true } });
    if (existing) {
      productId.set(p.slug, existing.id);
      continue;
    }
    const catId = categoryId.get(p.category);
    const brId = brandId.get(p.brand);
    if (!catId || !brId) throw new Error(`Product ${p.slug}: unknown category "${p.category}" or brand "${p.brand}"`);

    const options = p.variants ?? [];
    const priced = p.price !== undefined || options.length > 0;
    const prices = options.length > 0 ? options.map((v) => v.price) : [p.price ?? 0];
    const price = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    if (!priced) drafts++;
    const brandName = BRANDS.find((b) => b.slug === p.brand)?.name ?? '';
    const searchText = [p.name, brandName, p.sku, ...p.tags].join(' ').toLowerCase();
    const images = productImages(p.slug);
    if (images.length === 0) console.warn(`  ! no pictures found for ${p.slug} in public/catalog/products/`);

    const product = await prisma.product.create({
      data: {
        slug: p.slug,
        name: json(same(p.name)),
        shortDescription: json(p.short),
        description: json(p.short),
        categoryId: catId,
        brandId: brId,
        status: priced ? 'ACTIVE' : 'DRAFT',
        isFeatured: priced && (p.featured ?? false),
        isNewArrival: p.isNew ?? false,
        minPrice: price,
        maxPrice,
        ratingAvg: 0,
        ratingCount: 0,
        soldCount: 0,
        specs: json(p.specs),
        tags: p.tags,
        searchText,
        publishedAt: priced ? new Date() : null,
        variants: {
          create:
            options.length > 0
              ? options.map((v, i) => ({
                  sku: v.sku,
                  name: json(same(v.name)),
                  attributes: json(v.attributes),
                  price: v.price,
                  stock: v.stock ?? STARTER_STOCK,
                  lowStockThreshold: 3,
                  isDefault: i === 0,
                  sortOrder: i,
                }))
              : [
                  {
                    sku: p.sku,
                    attributes: json(p.attributes ?? {}),
                    price,
                    stock: priced ? (p.stock ?? STARTER_STOCK) : 0,
                    lowStockThreshold: 3,
                    isDefault: true,
                    sortOrder: 0,
                  },
                ],
        },
        images: {
          create: images.map((url, i) => ({ url, alt: json(same(p.name)), sortOrder: i, isPrimary: i === 0 })),
        },
      },
    });
    productId.set(p.slug, product.id);
    created++;
  }

  console.log(`  ${categoryId.size} categories, ${brandId.size} brands, ${PRODUCTS.length} products (${created} new, ${drafts} drafts waiting for a price)`);
  return productId;
}
