#!/usr/bin/env node
/**
 * Copy the PUBLIC product catalog of a running shop (categories, brands, products with variants, specs, tags, SEO and
 * pictures, in all four languages) into another installation, over HTTP. No database or SSH access to either server is
 * needed: it reads what the storefront already shows to every visitor and writes through the target's admin API.
 *
 *   SOURCE_URL=https://shop.fonehaus.tl \
 *   TARGET_URL=https://demo.fonehaus.tl TARGET_EMAIL=admin@... TARGET_PASSWORD=... \
 *   node infra/scripts/clone-catalog.mjs
 *
 * Needs Node 20+ (no packages). Without Node on the server, run it in Docker:
 *   docker run --rm -e SOURCE_URL -e TARGET_URL -e TARGET_EMAIL -e TARGET_PASSWORD \
 *     -v "$PWD/infra/scripts:/s:ro" node:22-alpine node /s/clone-catalog.mjs
 *
 * Options (environment): DRY_RUN=1 (read the source and report, write nothing; no target needed),
 *   DEMO_STOCK=25 (stock given to every variant that is in stock on the source; the real quantity is never public),
 *   READ_DELAY_MS=250 (pause between requests to the source), WRITE_DELAY_MS=100.
 *
 * What comes across: what a visitor can see. What does not: real stock quantities, cost prices, barcodes and weights, ratings and
 * sales figures, anything of customers or orders. Prices are the regular prices (a running flash sale's discount is undone).
 * Pictures stored on the source (/uploads/...) are downloaded and uploaded to the target; https:// pictures are linked as they are;
 * built-in placeholders (/seed/...) are skipped. Re-running is safe: categories, brands and products whose slug already exists on
 * the target are left alone.
 */
const LOCALES = ['en', 'tet', 'pt', 'id'];
const env = process.env;
const SOURCE = (env.SOURCE_URL ?? '').replace(/\/$/, '');
const TARGET = (env.TARGET_URL ?? '').replace(/\/$/, '');
const DRY = env.DRY_RUN === '1';
const DEMO_STOCK = Number(env.DEMO_STOCK ?? 25);
const READ_DELAY = Number(env.READ_DELAY_MS ?? 250);
const WRITE_DELAY = Number(env.WRITE_DELAY_MS ?? 100);

const fail = (msg) => { console.error(`✖ ${msg}`); process.exit(1); };
if (!SOURCE) fail('Set SOURCE_URL (e.g. https://shop.fonehaus.tl)');
if (!DRY && (!TARGET || !env.TARGET_EMAIL || !env.TARGET_PASSWORD)) fail('Set TARGET_URL, TARGET_EMAIL and TARGET_PASSWORD (or DRY_RUN=1)');
if (!DRY && new URL(SOURCE).host === new URL(TARGET).host) fail('SOURCE_URL and TARGET_URL are the same site');
if (!DRY && /^http:\/\//.test(TARGET) && !/localhost|127\.0\.0\.1/.test(TARGET)) fail('TARGET_URL must be https:// (the admin password is sent to it)');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = { categories: 0, brands: 0, products: 0, images: 0, skipped: 0, failed: [] };
const log = (...a) => console.log(...a);

/** fetch with politeness: waits out 429s, retries transient network errors. */
async function request(url, init = {}, delay = 0, tries = 4) {
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, { ...init, headers: { 'User-Agent': 'fonehaus-catalog-clone/1', ...(init.headers ?? {}) } });
    } catch (error) {
      if (attempt >= tries) throw error;
      await sleep(1000 * attempt);
      continue;
    }
    if (res.status === 429 && attempt < tries) {
      const wait = Math.min(60, Number(res.headers.get('retry-after')) || 20);
      log(`  (rate limited, waiting ${wait}s)`);
      await sleep(wait * 1000);
      continue;
    }
    if (delay) await sleep(delay);
    return res;
  }
}

// ── source (public, read-only) ─────────────────────────────────────────────
async function read(path, locale) {
  const sep = path.includes('?') ? '&' : '?';
  const res = await request(`${SOURCE}/api${path}${sep}locale=${locale}`, { headers: { Accept: 'application/json', 'X-Locale': locale } }, READ_DELAY);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return res.json();
}
/** {en,tet,pt,id} from four per-language strings. Missing translations equal the English text, so they are left out. */
function loc(byLocale) {
  const en = (byLocale.en ?? '').trim();
  const out = { en };
  for (const l of LOCALES.slice(1)) {
    const v = (byLocale[l] ?? '').trim();
    if (v && v !== en) out[l] = v;
  }
  return en || Object.keys(out).length > 1 ? out : undefined;
}
const locOf = (perLocale, pick) => loc(Object.fromEntries(LOCALES.map((l) => [l, perLocale[l] ? pick(perLocale[l]) : '']))) ;

// ── target (admin API) ─────────────────────────────────────────────────────
let token = '';
async function login() {
  const res = await request(`${TARGET}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: env.TARGET_EMAIL, password: env.TARGET_PASSWORD }) });
  if (!res.ok) fail(`Could not sign in to ${TARGET} as ${env.TARGET_EMAIL} (HTTP ${res.status}). Check the e-mail and password, and that the account is a staff account.`);
  token = (await res.json()).accessToken;
}
async function write(method, path, body, form) {
  const go = () => request(`${TARGET}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(form ? {} : { 'Content-Type': 'application/json' }) },
    body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
  }, WRITE_DELAY);
  let res = await go();
  if (res.status === 401) { await login(); res = await go(); } // access tokens last 15 minutes
  const text = await res.text();
  let json; try { json = text ? JSON.parse(text) : undefined; } catch { /* not json */ }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${Array.isArray(json?.message) ? json.message.join('; ') : (json?.message ?? text.slice(0, 160))}`);
  return json;
}
async function listAll(path) { // admin lists are either arrays or {items, meta}
  const first = await write('GET', path.includes('?') ? `${path}&page=1&limit=100` : `${path}`);
  if (Array.isArray(first)) return first;
  const items = [...first.items];
  for (let p = 2; p <= first.meta.totalPages; p++) items.push(...(await write('GET', `${path}${path.includes('?') ? '&' : '?'}page=${p}&limit=100`)).items);
  return items;
}

// ── pictures ───────────────────────────────────────────────────────────────
const mirrored = new Map();
/** Returns the URL to store on the target, or null when the picture cannot be carried over. */
async function mirror(url, kind) {
  if (!url) return null;
  if (/^https:\/\//.test(url)) return url;
  if (!url.startsWith('/uploads/')) return null; // /seed/* placeholders and anything unknown
  if (DRY) return url;
  if (mirrored.has(url)) return mirrored.get(url);
  let result = null;
  try {
    const res = await request(`${SOURCE}${url}`, {}, READ_DELAY);
    if (!res.ok) throw new Error(`download HTTP ${res.status}`);
    const blob = new Blob([await res.arrayBuffer()], { type: res.headers.get('content-type') ?? 'application/octet-stream' });
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', blob, url.split('/').pop());
    result = (await write('POST', '/admin/uploads/image', undefined, form)).url;
    stats.images++;
  } catch (error) {
    log(`  ! picture ${url}: ${error.message}`);
  }
  mirrored.set(url, result);
  return result;
}

// ── run ────────────────────────────────────────────────────────────────────
log(`Reading ${SOURCE} ...`);
const trees = {};
for (const l of LOCALES) trees[l] = (await read('/categories', l)) ?? [];
const homeOrder = new Map(((await read('/categories?home=true', 'en')) ?? []).map((c, i) => [c.slug, i]));
const brandsBy = {};
for (const l of LOCALES) brandsBy[l] = (await read('/brands', l)) ?? [];

const slugs = [];
for (let page = 1; ; page++) {
  const res = await read(`/products?page=${page}&limit=48`, 'en');
  if (!res?.items?.length) break;
  slugs.push(...res.items.map((p) => p.slug));
  if (page >= (res.meta?.totalPages ?? 1)) break;
}
const flat = (nodes) => nodes.flatMap((n) => [n, ...flat(n.children ?? [])]);
log(`  ${flat(trees.en).length} categories, ${brandsBy.en.length} brands, ${slugs.length} products`);
if (slugs.length === 0) fail('The source shows no products (wrong SOURCE_URL, or the catalog is empty).');

if (!DRY) {
  await login();
  log(`Signed in to ${TARGET}.`);
}

// categories (parents before children)
const categoryId = new Map();
const existingCats = DRY ? [] : await listAll('/admin/categories');
for (const c of existingCats) categoryId.set(c.slug, c.id);
async function makeCategories(nodes, parentSlug) {
  for (const [index, node] of nodes.entries()) {
    const byLoc = Object.fromEntries(LOCALES.map((l) => [l, flat(trees[l]).find((n) => n.slug === node.slug)]));
    if (categoryId.has(node.slug)) { stats.skipped++; }
    else if (DRY) { stats.categories++; categoryId.set(node.slug, `dry-${node.slug}`); }
    else {
      try {
        const created = await write('POST', '/admin/categories', {
          name: locOf(byLoc, (n) => n.name),
          description: locOf(byLoc, (n) => n.description ?? ''),
          slug: node.slug,
          parentId: parentSlug ? categoryId.get(parentSlug) ?? null : null,
          imageUrl: (await mirror(node.imageUrl, 'category')) ?? undefined,
          iconKey: node.iconKey ?? undefined,
          sortOrder: index,
          isActive: true,
          showOnHome: !!node.showOnHome,
          homeOrder: homeOrder.get(node.slug) ?? 0,
        });
        categoryId.set(node.slug, created.id);
        stats.categories++;
      } catch (error) {
        stats.failed.push(`category ${node.slug}: ${error.message}`);
        continue;
      }
    }
    await makeCategories(node.children ?? [], node.slug);
  }
}
log('Categories ...');
await makeCategories(trees.en, null);

// brands
const brandId = new Map();
const existingBrands = DRY ? [] : await listAll('/admin/brands');
for (const b of existingBrands) brandId.set(b.slug, b.id);
log('Brands ...');
for (const [index, b] of brandsBy.en.entries()) {
  if (brandId.has(b.slug)) { stats.skipped++; continue; }
  if (DRY) { stats.brands++; brandId.set(b.slug, `dry-${b.slug}`); continue; }
  try {
    const byLoc = Object.fromEntries(LOCALES.map((l) => [l, brandsBy[l].find((x) => x.slug === b.slug)]));
    const created = await write('POST', '/admin/brands', {
      name: b.name, slug: b.slug, sortOrder: index, isActive: true,
      logoUrl: (await mirror(b.logoUrl, 'brand')) ?? undefined,
      description: locOf(byLoc, (x) => x.description ?? ''),
      website: b.website ?? undefined,
    });
    brandId.set(b.slug, created.id);
    stats.brands++;
  } catch (error) {
    stats.failed.push(`brand ${b.slug}: ${error.message}`);
  }
}

// products
const existingProducts = new Set(DRY ? [] : (await listAll('/admin/products?')).map((p) => p.slug));
log('Products ...');
for (const [n, slug] of slugs.entries()) {
  if (existingProducts.has(slug)) { stats.skipped++; continue; }
  const d = {};
  for (const l of LOCALES) d[l] = await read(`/products/${encodeURIComponent(slug)}`, l);
  if (!d.en) { stats.failed.push(`product ${slug}: disappeared from the source`); continue; }
  if (!categoryId.has(d.en.category.slug)) { stats.failed.push(`product ${slug}: its category ${d.en.category.slug} was not copied`); continue; }

  const specs = d.en.specs.map((_, i) => ({ label: locOf(d, (x) => x.specs[i]?.label ?? ''), value: locOf(d, (x) => x.specs[i]?.value ?? '') }));
  const skuById = new Map(d.en.variants.map((v) => [v.id, v.sku]));
  const variants = d.en.variants.map((v, i) => {
    const flash = !!v.flashSale; // the public price already includes a running flash sale: go back to the regular price
    return {
      sku: v.sku,
      name: locOf(d, (x) => x.variants[i]?.name ?? ''),
      attributes: v.attributes && Object.keys(v.attributes).length ? v.attributes : undefined,
      price: flash ? (v.compareAtPrice ?? v.price) : v.price,
      compareAtPrice: flash ? undefined : (v.compareAtPrice ?? undefined),
      stock: v.inStock ? DEMO_STOCK : 0,
      isDefault: !!v.isDefault,
      isActive: true,
      sortOrder: i,
    };
  });
  if (DRY) { stats.products++; if (n < 3) log(`  e.g. ${slug}: ${variants.length} variant(s), ${d.en.images.length} picture(s), from ${variants[0].price}`); continue; }

  try {
    const images = [];
    for (const [i, img] of d.en.images.entries()) {
      const url = await mirror(img.url, 'product');
      if (!url) continue;
      images.push({ url, alt: locOf(d, (x) => x.images[i]?.alt ?? ''), sortOrder: images.length, isPrimary: images.length === 0, ...(img.variantId && skuById.get(img.variantId) ? { variantSku: skuById.get(img.variantId) } : {}) });
    }
    const seo = d.en.seo ? { title: locOf(d, (x) => x.seo?.title ?? ''), description: locOf(d, (x) => x.seo?.description ?? '') } : undefined;
    await write('POST', '/admin/products', {
      name: locOf(d, (x) => x.name),
      shortDescription: locOf(d, (x) => x.shortDescription ?? ''),
      description: locOf(d, (x) => x.description ?? ''),
      slug,
      categoryId: categoryId.get(d.en.category.slug),
      brandId: d.en.brand ? brandId.get(d.en.brand.slug) ?? null : null,
      status: 'ACTIVE',
      isFeatured: !!d.en.badges.isFeatured, isSpotlight: !!d.en.badges.isSpotlight, isNewArrival: !!d.en.badges.isNew, isHot: !!d.en.badges.isHot,
      specs, tags: d.en.tags ?? [], seo, variants, images,
    });
    stats.products++;
    if ((n + 1) % 10 === 0) log(`  ${n + 1}/${slugs.length}`);
  } catch (error) {
    stats.failed.push(`product ${slug}: ${error.message}`);
  }
}

log(`\n${DRY ? 'Dry run (nothing written). Would create' : 'Created'}: ${stats.categories} categories, ${stats.brands} brands, ${stats.products} products${DRY ? '' : `, ${stats.images} pictures uploaded`}. Already there (skipped): ${stats.skipped}.`);
if (stats.failed.length) {
  log(`\n${stats.failed.length} problem(s):`);
  for (const f of stats.failed) log(`  - ${f}`);
  process.exit(2);
}
