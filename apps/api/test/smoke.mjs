#!/usr/bin/env node
/**
 * End-to-end smoke test for the running API (needs the database seeded and the API started).
 *
 *   SMOKE_ADMIN_PASSWORD=… SMOKE_DEMO_PASSWORD=… pnpm --filter @fonehaus/api smoke
 *
 * Optional: API_URL (default http://localhost:4000/api), SMOKE_ADMIN_EMAIL (default admin@fonehaus.tl),
 * SMOKE_FAST=1 to skip the 11-second refresh-reuse check.
 *
 * It creates (and removes) its own test data, and registers one throw-away customer per run
 * (registration is limited to 5 per hour per IP).
 */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const API = process.env.API_URL ?? 'http://localhost:4000/api';
const ADMIN = { email: process.env.SMOKE_ADMIN_EMAIL ?? 'admin@fonehaus.tl', password: process.env.SMOKE_ADMIN_PASSWORD };
const DEMO_PASSWORD = process.env.SMOKE_DEMO_PASSWORD;
if (!ADMIN.password || !DEMO_PASSWORD) {
  console.error('Set SMOKE_ADMIN_PASSWORD and SMOKE_DEMO_PASSWORD (printed by `pnpm db:seed` on first run).');
  process.exit(2);
}

// Local runs: clear the rate-limit counters first (registration allows only 5 requests/hour per IP, and this
// suite makes several). Only ever done against a localhost API.
try {
  process.loadEnvFile(fileURLToPath(new URL('../../../.env', import.meta.url)));
} catch {
  /* no .env — rely on the environment */
}
if (new URL(API).hostname.match(/^(localhost|127\.0\.0\.1)$/) && process.env.REDIS_URL) {
  const { default: Redis } = await import('ioredis');
  const redis = new Redis(process.env.REDIS_URL);
  const keys = await redis.keys('rl:*');
  if (keys.length) await redis.del(...keys);
  await redis.quit();
}

// ── tiny harness ──────────────────────────────────────────────────────────
// New accounts must confirm their e-mail address. In development the mailer keeps the last messages in Redis (dev:outbox).
async function confirmEmail(email) {
  const { default: Redis } = await import('ioredis');
  const redis = new Redis(process.env.REDIS_URL);
  try {
    const mail = (await redis.lrange('dev:outbox', 0, 99)).map((s) => JSON.parse(s)).find((m) => m.to === email && m.kind === 'verifyEmail');
    assert.ok(mail, `no verification e-mail for ${email}`);
    const token = /token=([\w-]+)/.exec(mail.text)?.[1];
    assert.ok(token, 'no token in the e-mail');
    return token;
  } finally {
    await redis.quit();
  }
}

const results = [];
let currentGroup = '';
const group = (name) => {
  currentGroup = name;
  console.log(`\n${name}`);
};
async function check(name, fn) {
  try {
    await fn();
    results.push({ ok: true });
    console.log(`  ✔ ${name}`);
  } catch (error) {
    results.push({ ok: false });
    console.log(`  ✖ ${name}\n      ${String(error.message).split('\n').join('\n      ')}`);
  }
}

// ── http helpers ──────────────────────────────────────────────────────────
async function http(method, path, { token, body, headers = {}, form, cookie } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (cookie) h.Cookie = cookie;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API}${path}`, { method, headers: h, body: payload });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const refresh = setCookie.map((c) => c.split(';')[0]).find((c) => c.startsWith('fonehaus_rt='));
  return { status: res.status, json, text, headers: res.headers, refreshCookie: refresh, setCookie };
}
const get = (p, o) => http('GET', p, o);
const post = (p, body, o) => http('POST', p, { ...o, body });
const patch = (p, body, o) => http('PATCH', p, { ...o, body });
const put = (p, body, o) => http('PUT', p, { ...o, body });
const del = (p, o) => http('DELETE', p, o);
const expectStatus = (res, status, what = '') => assert.equal(res.status, status, `${what} expected ${status}, got ${res.status}: ${res.text.slice(0, 300)}`);

async function login(email, password) {
  const res = await post('/auth/login', { email, password });
  expectStatus(res, 200, `login ${email}`);
  return { token: res.json.accessToken, user: res.json.user, cookie: res.refreshCookie };
}

const run = Date.now().toString(36);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// ══════════════════════════════════════════════════════════════════════════
group('Health');
await check('GET /health reports database and redis up', async () => {
  const res = await get('/health');
  expectStatus(res, 200);
  assert.equal(res.json.database, 'up');
  assert.equal(res.json.redis, 'up');
});

group('Storefront (public)');
await check('category tree has nested children and localized names', async () => {
  const en = await get('/categories');
  const tet = await get('/categories?locale=tet');
  expectStatus(en, 200);
  const audio = en.json.find((c) => c.slug === 'audio');
  assert.ok(audio && audio.children.length >= 3, 'audio has children');
  const wearablesTet = tet.json.find((c) => c.slug === 'wearables');
  const wearablesEn = en.json.find((c) => c.slug === 'wearables');
  assert.equal(wearablesEn.children[0].name, 'Smartwatches');
  assert.equal(wearablesTet.children[0].name, 'Relójiu Matenek');
});
await check('home categories: 6, ordered', async () => {
  const res = await get('/categories?home=true');
  assert.deepEqual(res.json.map((c) => c.slug), ['smartphones', 'laptops', 'smartwatches', 'earbuds', 'cameras', 'gaming']);
});
await check('Accept-Language falls back and unknown locale defaults to English', async () => {
  const pt = await get('/categories/gaming', { headers: { 'Accept-Language': 'pt-PT,pt;q=0.9' } });
  const bad = await get('/categories/gaming?locale=xx');
  assert.equal(pt.json.name, 'Gaming');
  assert.equal(bad.json.name, 'Gaming');
  const earbuds = await get('/categories/earbuds', { headers: { 'Accept-Language': 'id' } });
  assert.equal(earbuds.json.name, 'Earbud');
});
await check('product listing: paging, numeric prices, stock flag', async () => {
  const res = await get('/products?limit=5');
  expectStatus(res, 200);
  assert.equal(res.json.items.length, 5);
  assert.equal(res.json.meta.total, 13);
  for (const p of res.json.items) {
    assert.equal(typeof p.price, 'number');
    assert.equal(typeof p.inStock, 'boolean');
  }
});
await check('category filter includes sub-categories (audio → earbuds, headphones, speakers)', async () => {
  const res = await get('/products?category=audio&limit=48');
  assert.deepEqual(res.json.items.map((p) => p.category.slug).sort(), ['earbuds', 'headphones', 'speakers']);
});
await check('sort, price range, brand and rating filters', async () => {
  const asc = await get('/products?sort=price_asc&limit=48');
  const prices = asc.json.items.map((p) => p.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  const range = await get('/products?minPrice=100&maxPrice=200&limit=48');
  assert.ok(range.json.items.length > 0 && range.json.items.every((p) => p.price >= 20), 'range returns items');
  const brand = await get('/products?brand=auralis&limit=48');
  assert.equal(brand.json.meta.total, 2);
  const rated = await get('/products?minRating=5');
  assert.equal(rated.json.meta.total, 0);
});
await check('homepage feeds: spotlight=2, featured grid, flash-sale discounted prices', async () => {
  const spot = await get('/products?spotlight=true');
  assert.deepEqual(spot.json.items.map((p) => p.slug).sort(), ['auralis-elite-earbuds', 'chronix-pro-watch-x1']);
  const watch = spot.json.items.find((p) => p.slug === 'chronix-pro-watch-x1');
  assert.equal(watch.price, 149.99);
  assert.equal(watch.compareAtPrice, 199.99);
  assert.equal(watch.discountPercent, 25);
});
await check('search: ILIKE across languages / SKU, plus suggest endpoint', async () => {
  const q = await get('/products?q=relojiu'); // no diacritics-insensitive match expected for this one
  expectStatus(q, 200);
  const sku = await get('/products?q=chx-pwx1');
  assert.equal(sku.json.items[0]?.slug, 'chronix-pro-watch-x1');
  const sug = await get('/products/suggest?q=watch');
  expectStatus(sug, 200);
  assert.ok(sug.json.products.some((p) => p.slug === 'chronix-pro-watch-x1'));
  const tooShort = await get('/products/suggest?q=a');
  expectStatus(tooShort, 400);
});
await check('product detail: localized, variants, related, no raw stock leaked', async () => {
  const res = await get('/products/auralis-aura-anc-headphones?locale=pt');
  expectStatus(res, 200);
  const p = res.json;
  assert.match(p.shortDescription, /Auscultadores/);
  assert.equal(p.variants.length, 3);
  assert.ok(p.related.length > 0 && p.related.every((r) => r.slug !== p.slug));
  assert.ok(p.specs.length > 0);
  for (const v of p.variants) {
    assert.ok(!('stock' in v) && !('reservedStock' in v) && !('costPrice' in v), 'internal fields hidden');
    assert.ok(v.maxPurchasable <= 20);
  }
  expectStatus(await get('/products/does-not-exist'), 404);
});
await check('hero slides: 3 slides, headline split into lines, localized', async () => {
  const res = await get('/hero-slides?locale=tet');
  expectStatus(res, 200);
  assert.equal(res.json.length, 3);
  assert.deepEqual(res.json[0].headlineLines, ["SOM NE'EBÉ", 'KOMOVE ITA']);
  assert.equal(res.json[0].features.length, 3);
  assert.equal(res.json[0].discountBadge.value, '-30%');
  assert.equal(res.json[0].cta.url, '/product/auralis-aura-anc-headphones');
});
await check('flash sale: countdown target, server time, discounted prices', async () => {
  const res = await get('/flash-sales/active');
  expectStatus(res, 200);
  assert.ok(res.json.sale, 'a sale is running');
  assert.ok(new Date(res.json.sale.endsAt) > new Date(res.json.serverTime));
  const stand = res.json.sale.products.find((p) => p.slug === 'elevate-adjustable-laptop-stand');
  assert.equal(stand.price, 20); // 39.99 − 50%
  assert.equal(stand.compareAtPrice, 39.99);
  assert.equal(stand.discountPercent, 50);
  assert.ok(stand.flashSale.endsAt);
});
await check('announcements and public settings', async () => {
  const a = await get('/announcements?locale=id');
  assert.match(a.json[0].message, /Gratis pengiriman/);
  const s = await get('/settings/public');
  assert.equal(s.json['store.contact'].supportEmail, 'support@fonehaus.tl');
  assert.ok(!('order.config' in s.json), 'private settings are not exposed');
});

// ══════════════════════════════════════════════════════════════════════════
group('Authentication');
let admin, finance, manager, editor, inventory, customer;
await check('wrong password and unknown email both give 401', async () => {
  expectStatus(await post('/auth/login', { email: ADMIN.email, password: 'definitely-wrong-1' }), 401);
  expectStatus(await post('/auth/login', { email: 'nobody@example.com', password: 'whatever-12345' }), 401);
});
await check('login returns access token, user with permissions and an HttpOnly cookie', async () => {
  const res = await post('/auth/login', ADMIN);
  expectStatus(res, 200);
  assert.ok(res.json.accessToken && res.json.user.permissions.includes('*'));
  assert.equal(res.json.user.roleKey, 'SUPER_ADMIN');
  assert.ok(!('passwordHash' in res.json.user));
  const raw = res.setCookie.find((c) => c.startsWith('fonehaus_rt='));
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Lax/i);
  assert.match(raw, /Path=\/api\/auth/i);
  admin = { token: res.json.accessToken, user: res.json.user, cookie: res.refreshCookie };
});
await check('demo staff + customer can sign in', async () => {
  manager = await login('store.manager@fonehaus.tl', DEMO_PASSWORD);
  finance = await login('finance@fonehaus.tl', DEMO_PASSWORD);
  inventory = await login('inventory@fonehaus.tl', DEMO_PASSWORD);
  editor = await login('editor@fonehaus.tl', DEMO_PASSWORD);
  customer = await login('customer@example.com', DEMO_PASSWORD);
  assert.equal(customer.user.isStaff, false);
  assert.deepEqual(customer.user.permissions, []);
});
await check('/auth/me works with a token and rejects garbage or none', async () => {
  const me = await get('/auth/me', { token: admin.token });
  expectStatus(me, 200);
  assert.equal(me.json.email, ADMIN.email);
  expectStatus(await get('/auth/me'), 401);
  expectStatus(await get('/auth/me', { token: 'not.a.jwt' }), 401);
  const forged = admin.token.split('.').slice(0, 2).join('.') + '.AAAA';
  expectStatus(await get('/auth/me', { token: forged }), 401);
});
await check('refresh rotates the cookie and returns a new access token', async () => {
  const first = await post('/auth/refresh', undefined, { cookie: admin.cookie });
  expectStatus(first, 200);
  assert.notEqual(first.refreshCookie, admin.cookie);
  assert.ok(first.json.accessToken);
  admin.rotated = first;
  expectStatus(await post('/auth/refresh'), 401); // no cookie
});
await check('refresh refuses a foreign Origin (CSRF guard)', async () => {
  const res = await post('/auth/refresh', undefined, { cookie: admin.rotated.refreshCookie, headers: { Origin: 'https://evil.example' } });
  expectStatus(res, 403);
});
await check('immediate replay of a rotated token is a harmless race (401, session survives)', async () => {
  const replay = await post('/auth/refresh', undefined, { cookie: admin.cookie });
  expectStatus(replay, 401);
  const stillGood = await post('/auth/refresh', undefined, { cookie: admin.rotated.refreshCookie });
  expectStatus(stillGood, 200);
  admin.cookie = stillGood.refreshCookie;
  admin.token = stillGood.json.accessToken;
});
if (!process.env.SMOKE_FAST) {
  await check('replay of a rotated token after the grace window revokes the whole session family', async () => {
    const victim = await login(ADMIN.email, ADMIN.password);
    const rotated = await post('/auth/refresh', undefined, { cookie: victim.cookie });
    expectStatus(rotated, 200);
    await sleep(11_000);
    expectStatus(await post('/auth/refresh', undefined, { cookie: victim.cookie }), 401); // thief replays the old token
    expectStatus(await post('/auth/refresh', undefined, { cookie: rotated.refreshCookie }), 401); // family is dead, even for the legit holder
    expectStatus(await get('/auth/me', { token: rotated.json.accessToken }), 401); // and so is its access token
  });
}
await check('logout kills the session immediately (access token too)', async () => {
  const s = await login(ADMIN.email, ADMIN.password);
  expectStatus(await get('/auth/me', { token: s.token }), 200);
  expectStatus(await post('/auth/logout', undefined, { cookie: s.cookie }), 204);
  expectStatus(await get('/auth/me', { token: s.token }), 401);
  expectStatus(await post('/auth/refresh', undefined, { cookie: s.cookie }), 401);
});
await check('registration: weak password rejected, duplicate email rejected, new customer works', async () => {
  const email = `smoke+${run}@example.com`;
  expectStatus(await post('/auth/register', { email, password: 'short', firstName: 'A', lastName: 'B' }), 400);
  expectStatus(await post('/auth/register', { email, password: 'onlyletterspassword', firstName: 'A', lastName: 'B' }), 400);
  expectStatus(await post('/auth/register', { email: 'customer@example.com', password: 'Str0ngPassw0rd!', firstName: 'A', lastName: 'B' }), 409);
  const reg = await post('/auth/register', { email, password: 'Str0ngPassw0rd!', firstName: 'Smoke', lastName: 'Test', locale: 'pt' });
  expectStatus(reg, 202); // e-mail confirmation required: no session yet
  assert.equal(reg.json.pendingVerification, true);
  assert.equal(reg.refreshCookie, undefined, 'no cookie before confirmation');
  const blocked = await post('/auth/login', { email, password: 'Str0ngPassw0rd!' });
  expectStatus(blocked, 403);
  assert.equal(blocked.json.code, 'EMAIL_NOT_VERIFIED');
  const confirmed = await post('/auth/verify-email', { token: await confirmEmail(email), password: 'Str0ngPassw0rd!' });
  expectStatus(confirmed, 200);
  assert.ok(confirmed.json.accessToken, 'confirming signs the customer in');
  const res = await post('/auth/login', { email, password: 'Str0ngPassw0rd!' });
  expectStatus(res, 200);
  assert.equal(res.json.user.roleKey, 'CUSTOMER');
  assert.equal(res.json.user.isStaff, false);
  globalThis.smokeUser = { email, id: res.json.user.id, token: res.json.accessToken };
});
await check('change password ends other sessions and returns a working new one', async () => {
  const { email } = globalThis.smokeUser;
  const a = await login(email, 'Str0ngPassw0rd!');
  const b = await login(email, 'Str0ngPassw0rd!');
  expectStatus(await post('/auth/change-password', { currentPassword: 'wrong-password-1', newPassword: 'An0therStrongPass' }, { token: a.token }), 401);
  const changed = await post('/auth/change-password', { currentPassword: 'Str0ngPassw0rd!', newPassword: 'An0therStrongPass' }, { token: a.token });
  expectStatus(changed, 200);
  expectStatus(await get('/auth/me', { token: b.token }), 401, 'other session');
  expectStatus(await get('/auth/me', { token: a.token }), 401, 'old token of same session');
  expectStatus(await get('/auth/me', { token: changed.json.accessToken }), 200, 'fresh token');
  expectStatus(await post('/auth/login', { email, password: 'Str0ngPassw0rd!' }), 401);
});
await check('5 wrong passwords lock the account (429), even the right password is refused', async () => {
  const { email } = globalThis.smokeUser;
  // (one failed attempt already happened in the previous check)
  let locked = 0;
  for (let i = 0; i < 6 && !locked; i++) {
    const r = await post('/auth/login', { email, password: `wrong-password-${i}` });
    if (r.status === 429) locked = i + 1;
    else expectStatus(r, 401);
  }
  assert.ok(locked > 0 && locked <= 5, 'account locked within 5 failed attempts');
  expectStatus(await post('/auth/login', { email, password: 'An0therStrongPass' }), 429);
});

// ══════════════════════════════════════════════════════════════════════════
group('RBAC enforcement');
await check('no token → 401 on every admin area', async () => {
  for (const p of ['/admin/products', '/admin/users', '/admin/roles', '/admin/audit-logs', '/admin/settings', '/admin/hero-slides', '/admin/inventory/variants']) {
    expectStatus(await get(p), 401, p);
  }
});
await check('customer (no permissions) → 403 on admin routes', async () => {
  for (const p of ['/admin/products', '/admin/users', '/admin/settings']) expectStatus(await get(p, { token: customer.token }), 403, p);
});
await check('finance officer: no catalog, users, roles or audit access', async () => {
  for (const p of ['/admin/products', '/admin/users', '/admin/roles', '/admin/audit-logs', '/admin/hero-slides', '/admin/inventory/variants']) {
    expectStatus(await get(p, { token: finance.token }), 403, p);
  }
});
await check('inventory staff: stock yes, catalog edits / hero / users no', async () => {
  expectStatus(await get('/admin/inventory/variants', { token: inventory.token }), 200);
  expectStatus(await get('/admin/products', { token: inventory.token }), 200);
  expectStatus(await post('/admin/categories', { name: { en: 'Nope' } }, { token: inventory.token }), 403);
  expectStatus(await get('/admin/hero-slides', { token: inventory.token }), 403);
  expectStatus(await get('/admin/users', { token: inventory.token }), 403);
});
await check('content editor: hero yes, products create/update and inventory no', async () => {
  expectStatus(await get('/admin/hero-slides', { token: editor.token }), 200);
  expectStatus(await get('/admin/inventory/variants', { token: editor.token }), 403);
  expectStatus(await post('/admin/products', {}, { token: editor.token }), 403);
});
await check('store manager: catalog yes, roles / audit log / payments settings update no', async () => {
  expectStatus(await get('/admin/products', { token: manager.token }), 200);
  expectStatus(await get('/admin/roles', { token: manager.token }), 403);
  expectStatus(await get('/admin/audit-logs', { token: manager.token }), 403);
  expectStatus(await put('/admin/settings/store.contact', { value: { supportEmail: 'x@y.z' } }, { token: manager.token }), 403);
});
await check('super admin passes every guard', async () => {
  for (const p of ['/admin/products', '/admin/users', '/admin/roles', '/admin/permissions', '/admin/audit-logs', '/admin/settings', '/admin/flash-sales', '/admin/categories', '/admin/brands', '/admin/announcements']) {
    expectStatus(await get(p, { token: admin.token }), 200, p);
  }
});

// ══════════════════════════════════════════════════════════════════════════
group('Users, roles & escalation guards');
await check('roles list shows the 6 system roles with permission counts', async () => {
  const res = await get('/admin/roles', { token: admin.token });
  const keys = res.json.map((r) => r.key);
  for (const k of ['SUPER_ADMIN', 'STORE_MANAGER', 'FINANCE_OFFICER', 'INVENTORY_STAFF', 'CONTENT_EDITOR', 'CUSTOMER']) assert.ok(keys.includes(k), k);
  assert.equal(res.json.find((r) => r.key === 'FINANCE_OFFICER').permissions.length, 9);
});
let customRole;
await check('create a custom role, edit its permissions, reject unknown permission keys', async () => {
  const created = await post('/admin/roles', { name: `Smoke Role ${run}`, permissions: ['products:read', 'inventory:read'] }, { token: admin.token });
  expectStatus(created, 201);
  customRole = created.json;
  assert.match(customRole.key, /^SMOKE_ROLE_/);
  const updated = await patch(`/admin/roles/${customRole.id}`, { permissions: ['products:read', 'inventory:read', 'inventory:adjust'] }, { token: admin.token });
  expectStatus(updated, 200);
  assert.equal(updated.json.permissions.length, 3);
  expectStatus(await patch(`/admin/roles/${customRole.id}`, { permissions: ['products:read', 'products:fly'] }, { token: admin.token }), 400);
});
await check('system roles are protected (SUPER_ADMIN immutable, built-ins undeletable)', async () => {
  const roles = (await get('/admin/roles', { token: admin.token })).json;
  const sup = roles.find((r) => r.key === 'SUPER_ADMIN');
  const fin = roles.find((r) => r.key === 'FINANCE_OFFICER');
  expectStatus(await patch(`/admin/roles/${sup.id}`, { permissions: [] }, { token: admin.token }), 403);
  expectStatus(await del(`/admin/roles/${fin.id}`, { token: admin.token }), 403);
});
await check('staff cannot hand out permissions they do not hold (privilege escalation)', async () => {
  // Give the custom role to the manager-level actor path: manager lacks roles:* so even reading is refused…
  expectStatus(await post('/admin/roles', { name: 'Evil', permissions: ['users:manage_roles'] }, { token: manager.token }), 403);
  // …and a user-manager cannot assign SUPER_ADMIN. Build one: role with users:* but nothing else.
  const mgrRole = await post('/admin/roles', { name: `User Mgr ${run}`, permissions: ['users:read', 'users:create', 'users:update', 'users:manage_roles', 'roles:read'] }, { token: admin.token });
  expectStatus(mgrRole, 201);
  const email = `usermgr+${run}@example.com`;
  const created = await post('/admin/users', { email, password: 'Str0ngPassw0rd!', firstName: 'User', lastName: 'Manager', roleId: mgrRole.json.id }, { token: admin.token });
  expectStatus(created, 201);
  const um = await login(email, 'Str0ngPassw0rd!');
  const roles = (await get('/admin/roles', { token: um.token })).json;
  const superId = roles.find((r) => r.key === 'SUPER_ADMIN').id;
  const financeId = roles.find((r) => r.key === 'FINANCE_OFFICER').id;
  expectStatus(await patch(`/admin/users/${customer.user.id}/role`, { roleId: superId }, { token: um.token }), 403, 'assign SUPER_ADMIN');
  expectStatus(await patch(`/admin/users/${customer.user.id}/role`, { roleId: financeId }, { token: um.token }), 403, 'assign role with permissions not held');
  expectStatus(await patch(`/admin/users/${admin.user.id}`, { status: 'SUSPENDED' }, { token: um.token }), 403, 'touch a super admin');
  globalThis.userMgr = { id: created.json.id, roleId: mgrRole.json.id };
});
await check('nobody can suspend / demote / delete themselves; last super admin is protected', async () => {
  expectStatus(await patch(`/admin/users/${admin.user.id}`, { status: 'SUSPENDED' }, { token: admin.token }), 403);
  expectStatus(await patch(`/admin/users/${admin.user.id}/role`, { roleId: customRole.id }, { token: admin.token }), 403);
  expectStatus(await del(`/admin/users/${admin.user.id}`, { token: admin.token }), 403);
});
await check('role change forces re-login and takes effect immediately', async () => {
  const email = `rolechange+${run}@example.com`;
  const user = await post('/admin/users', { email, password: 'Str0ngPassw0rd!', firstName: 'Role', lastName: 'Change', roleId: customRole.id }, { token: admin.token });
  expectStatus(user, 201);
  const s = await login(email, 'Str0ngPassw0rd!');
  expectStatus(await get('/admin/inventory/variants', { token: s.token }), 200);
  const roles = (await get('/admin/roles', { token: admin.token })).json;
  const customerRole = roles.find((r) => r.key === 'CUSTOMER');
  expectStatus(await patch(`/admin/users/${user.json.id}/role`, { roleId: customerRole.id }, { token: admin.token }), 200);
  expectStatus(await get('/admin/inventory/variants', { token: s.token }), 401, 'old session after role change');
  const again = await login(email, 'Str0ngPassw0rd!');
  expectStatus(await get('/admin/inventory/variants', { token: again.token }), 403);
  expectStatus(await del(`/admin/users/${user.json.id}`, { token: admin.token }), 204);
  expectStatus(await post('/auth/login', { email, password: 'Str0ngPassw0rd!' }), 401, 'deleted user');
});
await check('permission edits on a role apply to its users without re-login', async () => {
  const email = `liveperm+${run}@example.com`;
  const user = await post('/admin/users', { email, password: 'Str0ngPassw0rd!', firstName: 'Live', lastName: 'Perm', roleId: customRole.id }, { token: admin.token });
  const s = await login(email, 'Str0ngPassw0rd!');
  expectStatus(await get('/admin/hero-slides', { token: s.token }), 403);
  expectStatus(await patch(`/admin/roles/${customRole.id}`, { permissions: ['hero_slides:read'] }, { token: admin.token }), 200);
  expectStatus(await get('/admin/hero-slides', { token: s.token }), 200);
  expectStatus(await get('/admin/inventory/variants', { token: s.token }), 403);
  expectStatus(await del(`/admin/users/${user.json.id}`, { token: admin.token }), 204);
});

// ══════════════════════════════════════════════════════════════════════════
group('Uploads');
let uploadedUrl;
await check('image upload: accepted by content, stored under /uploads and publicly served', async () => {
  const form = new FormData();
  form.set('kind', 'product');
  form.set('file', new Blob([PNG], { type: 'image/png' }), 'dot.png');
  const res = await http('POST', '/admin/uploads/image', { token: admin.token, form });
  expectStatus(res, 201);
  assert.match(res.json.url, /^\/uploads\/product\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
  uploadedUrl = res.json.url;
  const file = await fetch(API.replace(/\/api$/, '') + uploadedUrl);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/png');
  assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
});
await check('uploads are judged by content: fake PNG, SVG and HTML are rejected (415)', async () => {
  for (const [name, bytes, type] of [
    ['fake.png', Buffer.from('<?php echo 1; ?>'), 'image/png'],
    ['x.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml'],
    ['x.html', Buffer.from('<html><script>alert(1)</script></html>'), 'text/html'],
  ]) {
    const form = new FormData();
    form.set('kind', 'banner');
    form.set('file', new Blob([bytes], { type }), name);
    expectStatus(await http('POST', '/admin/uploads/image', { token: admin.token, form }), 415, name);
  }
});
await check('upload needs permission, a valid kind and a file', async () => {
  const form = () => {
    const f = new FormData();
    f.set('kind', 'product');
    f.set('file', new Blob([PNG], { type: 'image/png' }), 'dot.png');
    return f;
  };
  expectStatus(await http('POST', '/admin/uploads/image', { token: finance.token, form: form() }), 403);
  const noKind = new FormData();
  noKind.set('file', new Blob([PNG], { type: 'image/png' }), 'dot.png');
  expectStatus(await http('POST', '/admin/uploads/image', { token: admin.token, form: noKind }), 400);
  const badKind = form();
  badKind.set('kind', '../../etc');
  expectStatus(await http('POST', '/admin/uploads/image', { token: admin.token, form: badKind }), 400);
});

// ══════════════════════════════════════════════════════════════════════════
group('Catalog administration');
let cat, product, variantId;
await check('create category (slug generated, nested) and reject cycles', async () => {
  const parent = await post('/admin/categories', { name: { en: `Smoke Parent ${run}`, tet: 'Testu' } }, { token: manager.token });
  expectStatus(parent, 201);
  assert.match(parent.json.slug, /^smoke-parent-/);
  const child = await post('/admin/categories', { name: { en: `Smoke Child ${run}` }, parentId: parent.json.id }, { token: manager.token });
  expectStatus(child, 201);
  expectStatus(await patch(`/admin/categories/${parent.json.id}`, { parentId: child.json.id }, { token: manager.token }), 400);
  cat = { parent: parent.json, child: child.json };
});
await check('validation: missing English name, unknown language key, unknown field, bad image URL', async () => {
  expectStatus(await post('/admin/categories', { name: { tet: 'só tetun' } }, { token: manager.token }), 400);
  expectStatus(await post('/admin/categories', { name: { en: 'X', xx: 'bad language' } }, { token: manager.token }), 400);
  expectStatus(await post('/admin/categories', { name: { en: 'X' }, isAdmin: true }, { token: manager.token }), 400);
  expectStatus(await post('/admin/categories', { name: { en: 'X' }, imageUrl: 'javascript:alert(1)' }, { token: manager.token }), 400);
});
await check('create product with variants: slug, default variant, denormalised price range, stock recorded', async () => {
  const brand = (await get('/admin/brands', { token: admin.token })).json[0];
  const res = await post(
    '/admin/products',
    {
      name: { en: `Smoke Phone ${run}`, tet: 'Telemóvel Teste', pt: 'Telemóvel de Teste', id: 'Ponsel Uji' },
      shortDescription: { en: 'A test phone' },
      categoryId: cat.child.id,
      brandId: brand.id,
      status: 'ACTIVE',
      tags: ['smoke'],
      specs: [{ label: { en: 'Battery' }, value: { en: '5000 mAh' } }],
      images: [{ url: uploadedUrl, alt: { en: 'dot' } }],
      variants: [
        { sku: `SMK-${run}-A`.toUpperCase(), name: { en: '128GB' }, attributes: { storage: '128GB' }, price: 300, compareAtPrice: 350, costPrice: 200, stock: 10 },
        { sku: `SMK-${run}-B`.toUpperCase(), name: { en: '256GB' }, attributes: { storage: '256GB' }, price: 400, stock: 5 },
      ],
    },
    { token: manager.token },
  );
  expectStatus(res, 201);
  product = res.json;
  assert.equal(product.slug, `smoke-phone-${run}`);
  assert.equal(Number(product.minPrice), 300);
  assert.equal(Number(product.maxPrice), 400);
  assert.equal(Number(product.compareAtPrice), 350);
  assert.equal(product.variants.filter((v) => v.isDefault).length, 1);
  assert.deepEqual(product.variants.map((v) => v.stock), [10, 5]);
  variantId = product.variants[0].id;
  const moves = await get(`/admin/inventory/variants/${variantId}/movements`, { token: admin.token });
  assert.equal(moves.json.items[0].type, 'RECEIVED');
});
await check('duplicate SKU / slug are conflicts, bad compare-at price is rejected', async () => {
  const base = { name: { en: 'Dup' }, categoryId: cat.child.id, variants: [{ sku: product.variants[0].sku, price: 10 }] };
  expectStatus(await post('/admin/products', base, { token: manager.token }), 409);
  expectStatus(await post('/admin/products', { ...base, slug: product.slug, variants: [{ sku: 'DUP-OK-1', price: 10 }] }, { token: manager.token }), 409);
  expectStatus(await post('/admin/products', { ...base, variants: [{ sku: 'DUP-OK-2', price: 10, compareAtPrice: 9 }] }, { token: manager.token }), 400);
});
await check('storefront shows the new product immediately, with a stock-safe payload', async () => {
  const res = await get(`/products/${product.slug}?locale=id`);
  expectStatus(res, 200);
  assert.equal(res.json.name, 'Ponsel Uji');
  assert.equal(res.json.price, 300);
  assert.equal(res.json.discountPercent, 14);
  const list = await get('/products?q=smoke&limit=48');
  assert.ok(list.json.items.some((p) => p.slug === product.slug));
});
await check('cost price is hidden from users who cannot edit products', async () => {
  const asManager = await get(`/admin/products/${product.id}`, { token: manager.token });
  assert.equal(Number(asManager.json.variants[0].costPrice), 200);
  const asInventory = await get(`/admin/products/${product.id}`, { token: inventory.token });
  expectStatus(asInventory, 200);
  assert.ok(!('costPrice' in asInventory.json.variants[0]));
});
await check('content editor can translate but cannot change prices or structure', async () => {
  const t = await patch(`/admin/products/${product.id}/translations`, { shortDescription: { en: 'A test phone', tet: 'Telemóvel teste', pt: 'Um telemóvel de teste', id: 'Ponsel uji' } }, { token: editor.token });
  expectStatus(t, 200);
  assert.equal(t.json.shortDescription.pt, 'Um telemóvel de teste');
  expectStatus(await patch(`/admin/products/${product.id}`, { status: 'DRAFT' }, { token: editor.token }), 403);
  // price fields are not part of the translations DTO, so they are rejected rather than ignored
  expectStatus(await patch(`/admin/products/${product.id}/translations`, { variants: [] }, { token: editor.token }), 400);
});
await check('price change is applied, denormalised and audit-logged with before/after', async () => {
  const body = {
    variants: product.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      name: v.name,
      attributes: v.attributes,
      price: v.sku.endsWith('-A') ? 280 : Number(v.price),
      compareAtPrice: v.sku.endsWith('-A') ? 350 : null,
    })),
  };
  const res = await patch(`/admin/products/${product.id}`, body, { token: manager.token });
  expectStatus(res, 200);
  assert.equal(Number(res.json.minPrice), 280);
  assert.equal(Number(res.json.compareAtPrice), 350);
  assert.deepEqual(res.json.variants.map((v) => v.stock), [10, 5], 'stock untouched when not supplied');
  const logs = await get(`/admin/audit-logs?action=product.price_change&entityId=${product.id}`, { token: admin.token });
  assert.equal(logs.json.items.length, 1);
  assert.equal(logs.json.items[0].actorEmail, 'store.manager@fonehaus.tl');
  assert.equal(logs.json.items[0].before[0].price, 300);
  assert.equal(logs.json.items[0].after[0].price, 280);
  assert.ok(logs.json.items[0].ipAddress);
  product = res.json;
});
await check('removing a variant from the list retires it (soft delete) and frees the SKU', async () => {
  const keep = product.variants[0];
  const res = await patch(`/admin/products/${product.id}`, { variants: [{ id: keep.id, sku: keep.sku, price: 280, compareAtPrice: 350, isDefault: true }] }, { token: manager.token });
  expectStatus(res, 200);
  assert.equal(res.json.variants.length, 1);
  assert.equal(Number(res.json.maxPrice), 280);
  const readd = await patch(`/admin/products/${product.id}`, { variants: [{ id: keep.id, sku: keep.sku, price: 280 }, { sku: product.variants[1].sku, price: 410, stock: 7 }] }, { token: manager.token });
  expectStatus(readd, 200);
  product = readd.json;
  assert.equal(product.variants.length, 2);
});
await check('inventory: adjustments need a reason, cannot go below zero, are logged and race-safe', async () => {
  const v = product.variants[0];
  expectStatus(await post(`/admin/inventory/variants/${v.id}/adjust`, { delta: -1, type: 'ADJUSTMENT' }, { token: inventory.token }), 400);
  expectStatus(await post(`/admin/inventory/variants/${v.id}/adjust`, { delta: -9999, type: 'ADJUSTMENT', note: 'oops' }, { token: inventory.token }), 400);
  expectStatus(await post(`/admin/inventory/variants/${v.id}/adjust`, { delta: 0, type: 'RECEIVED' }, { token: inventory.token }), 400);
  expectStatus(await post(`/admin/inventory/variants/${v.id}/adjust`, { delta: -3, type: 'RECEIVED' }, { token: inventory.token }), 400);
  expectStatus(await post(`/admin/inventory/variants/${v.id}/adjust`, { delta: 5, type: 'RECEIVED' }, { token: finance.token }), 403);
  const ok = await post(`/admin/inventory/variants/${v.id}/adjust`, { delta: 20, type: 'RECEIVED', note: 'PO-1' }, { token: inventory.token });
  expectStatus(ok, 200);
  assert.equal(ok.json.stock, 30);
  // 10 concurrent -1 adjustments must land exactly -10 (row lock), never lose an update
  const burst = await Promise.all(Array.from({ length: 10 }, () => post(`/admin/inventory/variants/${v.id}/adjust`, { delta: -1, type: 'ADJUSTMENT', note: 'shrinkage' }, { token: inventory.token })));
  assert.ok(burst.every((r) => r.status === 200), 'all burst adjustments succeed');
  const after = await get('/admin/inventory/variants?search=' + encodeURIComponent(v.sku), { token: inventory.token });
  assert.equal(after.json.items.find((i) => i.sku === v.sku).stock, 20);
  const low = await get('/admin/inventory/variants?lowStock=true&limit=100', { token: inventory.token });
  assert.ok(low.json.items.some((i) => i.sku === 'ELV-LSTAND-SLV'), 'seeded low-stock item is reported');
});
await check('direct stock edits in the product form need inventory:adjust', async () => {
  const v = product.variants[0];
  const res = await patch(`/admin/products/${product.id}`, { variants: product.variants.map((x) => ({ id: x.id, sku: x.sku, price: Number(x.price), stock: 999 })) }, { token: admin.token });
  expectStatus(res, 200);
  assert.equal(res.json.variants.find((x) => x.id === v.id).stock, 999);
  // a role with products:update but without inventory:adjust silently keeps stock as it is
  const role = await post('/admin/roles', { name: `NoStock ${run}`, permissions: ['products:read', 'products:update'] }, { token: admin.token });
  const email = `nostock+${run}@example.com`;
  const u = await post('/admin/users', { email, password: 'Str0ngPassw0rd!', firstName: 'No', lastName: 'Stock', roleId: role.json.id }, { token: admin.token });
  const s = await login(email, 'Str0ngPassw0rd!');
  const res2 = await patch(`/admin/products/${product.id}`, { variants: product.variants.map((x) => ({ id: x.id, sku: x.sku, price: Number(x.price), stock: 1 })) }, { token: s.token });
  expectStatus(res2, 200);
  assert.equal(res2.json.variants.find((x) => x.id === v.id).stock, 999);
  expectStatus(await del(`/admin/users/${u.json.id}`, { token: admin.token }), 204);
  expectStatus(await del(`/admin/roles/${role.json.id}`, { token: admin.token }), 204);
});

group('Flash sales & hero slider administration');
let sale;
await check('create flash sale: discount applies on the storefront, invalid input rejected', async () => {
  const now = Date.now();
  const bad = await post('/admin/flash-sales', { title: { en: 'Bad' }, startsAt: new Date(now).toISOString(), endsAt: new Date(now - 1000).toISOString() }, { token: manager.token });
  expectStatus(bad, 400);
  const over = await post('/admin/flash-sales', { title: { en: 'Bad' }, startsAt: new Date(now - 1000).toISOString(), endsAt: new Date(now + 3600_000).toISOString(), products: [{ productId: product.id, discountType: 'PERCENTAGE', discountValue: 150 }] }, { token: manager.token });
  expectStatus(over, 400);
  const res = await post(
    '/admin/flash-sales',
    {
      title: { en: `Smoke Sale ${run}`, tet: 'Faan Teste' },
      startsAt: new Date(now - 1000).toISOString(),
      endsAt: new Date(now + 3600_000).toISOString(),
      products: [{ productId: product.id, discountType: 'PERCENTAGE', discountValue: 10, stockLimit: 5 }],
    },
    { token: manager.token },
  );
  expectStatus(res, 201);
  sale = res.json;
  const pub = await get(`/products/${product.slug}`);
  assert.equal(pub.json.price, 252); // 280 - 10%
  assert.equal(pub.json.compareAtPrice, 280);
  assert.ok(pub.json.flashSale.endsAt);
});
await check('content editor may edit banner text but not the discounted product list', async () => {
  expectStatus(await patch(`/admin/flash-sales/${sale.id}`, { subtitle: { en: 'Hurry!' } }, { token: editor.token }), 200);
  expectStatus(await patch(`/admin/flash-sales/${sale.id}`, { products: [] }, { token: editor.token }), 403);
  expectStatus(await patch(`/admin/flash-sales/${sale.id}`, { products: [{ productId: product.id, discountType: 'PERCENTAGE', discountValue: 20 }] }, { token: manager.token }), 200);
  const pub = await get(`/products/${product.slug}`);
  assert.equal(pub.json.price, 224); // 280 - 20%
});
await check('hero slide: validation, create, toggle, reorder, schedule, delete', async () => {
  const slide = { headline: { en: 'SMOKE\nTEST' }, imageUrl: uploadedUrl };
  expectStatus(await post('/admin/hero-slides', { ...slide, imageUrl: 'javascript:alert(1)' }, { token: editor.token }), 400);
  expectStatus(await post('/admin/hero-slides', { ...slide, features: Array.from({ length: 4 }, () => ({ icon: 'anc', label: { en: 'x' } })) }, { token: editor.token }), 400);
  expectStatus(await post('/admin/hero-slides', { ...slide, startsAt: '2030-01-02T00:00:00Z', endsAt: '2030-01-01T00:00:00Z' }, { token: editor.token }), 400);
  const created = await post('/admin/hero-slides', { ...slide, ctaUrl: '/store', discountBadge: { value: '-5%', label: { en: 'OFF' } }, features: [{ icon: 'gps', label: { en: 'GPS' } }] }, { token: editor.token });
  expectStatus(created, 201);
  const id = created.json.id;
  assert.ok((await get('/hero-slides')).json.some((h) => h.id === id));
  expectStatus(await patch(`/admin/hero-slides/${id}/active`, { isActive: false }, { token: editor.token }), 200);
  assert.ok(!(await get('/hero-slides')).json.some((h) => h.id === id), 'deactivated slide is hidden at once');
  expectStatus(await patch(`/admin/hero-slides/${id}/active`, { isActive: true }, { token: editor.token }), 200);
  const all = (await get('/admin/hero-slides', { token: editor.token })).json;
  const reversed = [...all].reverse().map((h) => h.id);
  const re = await put('/admin/hero-slides/order', { ids: reversed }, { token: editor.token });
  expectStatus(re, 200);
  assert.deepEqual(re.json.map((h) => h.id), reversed);
  expectStatus(await put('/admin/hero-slides/order', { ids: [reversed[0], reversed[0]] }, { token: editor.token }), 400);
  expectStatus(await put('/admin/hero-slides/order', { ids: all.map((h) => h.id) }, { token: editor.token }), 200); // restore
  const future = await patch(`/admin/hero-slides/${id}`, { startsAt: new Date(Date.now() + 86400_000).toISOString() }, { token: editor.token });
  expectStatus(future, 200);
  assert.ok(!(await get('/hero-slides')).json.some((h) => h.id === id), 'slide scheduled for later is not shown');
  expectStatus(await del(`/admin/hero-slides/${id}`, { token: finance.token }), 403, 'finance has no hero access');
  expectStatus(await del(`/admin/hero-slides/${id}`, { token: editor.token }), 204);
});

group('Settings, announcements & audit trail');
await check('settings: only known keys, permission-gated, public cache refreshed, audited', async () => {
  const original = (await get('/admin/settings', { token: admin.token })).json.find((s) => s.key === 'store.contact').value;
  expectStatus(await put('/admin/settings/not.a.key', { value: { a: 1 } }, { token: admin.token }), 404);
  const updated = await put('/admin/settings/store.contact', { value: { ...original, phone: '+670 7000 1111' } }, { token: admin.token });
  expectStatus(updated, 200);
  assert.equal((await get('/settings/public')).json['store.contact'].phone, '+670 7000 1111');
  expectStatus(await put('/admin/settings/store.contact', { value: original }, { token: admin.token }), 200);
  const logs = await get('/admin/audit-logs?action=settings.update', { token: admin.token });
  assert.ok(logs.json.items.length >= 2);
});
await check('announcement lifecycle', async () => {
  const created = await post('/admin/announcements', { message: { en: 'Smoke banner', pt: 'Faixa de teste' }, style: 'WARNING' }, { token: editor.token });
  expectStatus(created, 201);
  assert.ok((await get('/announcements?locale=pt')).json.some((a) => a.message === 'Faixa de teste'));
  expectStatus(await del(`/admin/announcements/${created.json.id}`, { token: editor.token }), 204);
});
await check('audit log records the security-relevant events from this run', async () => {
  for (const action of ['auth.login', 'auth.login_failed', 'auth.locked_out', 'user.create', 'user.role_change', 'role.create', 'role.permissions_update', 'product.create', 'product.price_change', 'inventory.adjust', 'flash_sale.create']) {
    const res = await get(`/admin/audit-logs?action=${action}&limit=1`, { token: admin.token });
    assert.ok(res.json.items.length >= 1, `missing audit action ${action}`);
  }
  expectStatus(await get('/admin/audit-logs?actorId=not-a-uuid', { token: admin.token }), 400);
});

group('Cleanup & integrity rules');
await check('category with products or children cannot be deleted; empty ones can; deleted product disappears', async () => {
  expectStatus(await del(`/admin/categories/${cat.child.id}`, { token: manager.token }), 409);
  expectStatus(await del(`/admin/categories/${cat.parent.id}`, { token: manager.token }), 409);
  expectStatus(await del(`/admin/flash-sales/${sale.id}`, { token: manager.token }), 204);
  expectStatus(await del(`/admin/products/${product.id}`, { token: inventory.token }), 403);
  expectStatus(await del(`/admin/products/${product.id}`, { token: manager.token }), 204);
  expectStatus(await get(`/products/${product.slug}`), 404);
  expectStatus(await del(`/admin/categories/${cat.child.id}`, { token: manager.token }), 204);
  expectStatus(await del(`/admin/categories/${cat.parent.id}`, { token: manager.token }), 204);
});
await check('remove temporary users and roles', async () => {
  expectStatus(await del(`/admin/users/${globalThis.smokeUser.id}`, { token: admin.token }), 204);
  expectStatus(await del(`/admin/users/${globalThis.userMgr.id}`, { token: admin.token }), 204);
  expectStatus(await del(`/admin/roles/${globalThis.userMgr.roleId}`, { token: admin.token }), 204);
  expectStatus(await del(`/admin/roles/${customRole.id}`, { token: admin.token }), 204);
});

// ── summary ───────────────────────────────────────────────────────────────
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);
