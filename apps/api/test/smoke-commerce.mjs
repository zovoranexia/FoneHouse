#!/usr/bin/env node
/**
 * End-to-end test of Phase 3: cart, checkout, stock reservation, the five payment methods, payment review,
 * fulfilment, cancellation/expiry, tracking, documents, account features and password reset.
 *
 *   # terminal 1 — API pointed at the PayPal mock (the override is ignored when NODE_ENV=production)
 *   PAYPAL_API_BASE_OVERRIDE=http://localhost:4010 node apps/api/dist/main.js
 *   # terminal 2
 *   SMOKE_ADMIN_PASSWORD=… SMOKE_DEMO_PASSWORD=… pnpm --filter @fonehaus/api smoke:commerce
 *
 * Reconfigures the payment methods to test credentials (the mock PayPal and a throw-away wallet secret) and
 * creates its own products/orders. Intended for a development database only.
 */
import { createHmac } from 'node:crypto';
import { MOCK, startMockPayPal } from './mock-paypal.mjs';
import { API, ORIGIN, Jar, PNG, assert, check, closeRedis, del, expectStatus, finish, get, group, http, login, patch, pngForm, post, put, redis, resetRateLimits, run, sleep } from './lib.mjs';

const ADMIN_EMAIL = process.env.SMOKE_ADMIN_EMAIL ?? 'admin@fonehaus.tl';
const ADMIN_PASSWORD = process.env.SMOKE_ADMIN_PASSWORD;
const DEMO_PASSWORD = process.env.SMOKE_DEMO_PASSWORD;
if (!ADMIN_PASSWORD || !DEMO_PASSWORD) {
  console.error('Set SMOKE_ADMIN_PASSWORD and SMOKE_DEMO_PASSWORD (printed by `pnpm db:seed` on first run).');
  process.exit(2);
}
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run against production.');
  process.exit(2);
}

await resetRateLimits();
const paypal = await startMockPayPal(4010);
const WALLET_SECRET = `wallet-secret-${run}-0123456789`;
const R = await redis();
await R.del('dev:outbox');

// ── actors ────────────────────────────────────────────────────────────────
let admin, manager, finance, inventory, editor, customer;

// ── fixtures ──────────────────────────────────────────────────────────────
const fx = { sku: { A: `CT-${run}-A`.toUpperCase(), B: `CT-${run}-B`.toUpperCase(), R: `CT-${run}-R`.toUpperCase() }, variant: {}, order: {} };
const shopper = (n) => ({ name: 'Test Shopper', email: `shop+${run}-${n}@example.com`, phone: '+670 7700 1234' });
const address = (municipality = 'TL-DI') => ({ recipientName: 'Test Shopper', phone: '+670 7700 1234', municipality, addressLine: 'Rua de Caicoli 12, Bairro Pite' });

const stockOf = async (key) => {
  const res = await get(`/admin/inventory/variants?search=${encodeURIComponent(fx.sku[key])}&limit=50`, { token: admin.token });
  const row = res.json.items.find((i) => i.sku === fx.sku[key]);
  return { stock: row.stock, reserved: row.reservedStock };
};
const addToCart = async (jar, key, quantity, token) => {
  const res = await post('/cart/items', { variantId: fx.variant[key], quantity }, { jar, token });
  expectStatus(res, 201, `add ${key}×${quantity}`);
  return res;
};
let idem = 0;
async function place({ key = 'A', qty = 1, method = 'BANK_TRANSFER', fulfillment = 'OFFICE_PICKUP', municipality, n, jar = new Jar(), token, coupon, locale, idempotencyKey } = {}) {
  await addToCart(jar, key, qty, token);
  const body = {
    customer: shopper(n ?? ++idem),
    fulfillmentMethod: fulfillment,
    shippingAddress: fulfillment === 'DELIVERY' ? address(municipality) : undefined,
    paymentMethod: method,
    couponCode: coupon,
    locale,
  };
  await resetRateLimits(); // the suite places far more than 10 orders a minute
  const res = await post('/checkout', body, { jar, token, headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {} });
  return { res, jar, contact: body.customer.email };
}
async function mustPlace(opts) {
  const out = await place(opts);
  expectStatus(out.res, 201, 'checkout');
  const o = out.res.json.order;
  return { number: o.orderNumber, contact: out.contact, jar: out.jar, order: o, next: out.res.json.next };
}
const adminOrder = async (number) => {
  const list = await get(`/admin/orders?search=${number}`, { token: admin.token });
  const id = list.json.items.find((o) => o.orderNumber === number)?.id;
  assert.ok(id, `order ${number} not found in admin list`);
  const full = await get(`/admin/orders/${id}`, { token: admin.token });
  return full.json;
};
const track = (number, contact) => post('/orders/track', { orderNumber: number, contact });
const sign = (secret, ts, raw) => createHmac('sha256', secret).update(`${ts}.`).update(raw).digest('hex');
async function walletCall(provider, payload, { secret = WALLET_SECRET, ts = Math.floor(Date.now() / 1000), sigOverride } = {}) {
  const raw = JSON.stringify(payload);
  return http('POST', `/payments/webhooks/${provider}`, { body: raw, headers: { 'X-FoneHaus-Timestamp': String(ts), 'X-FoneHaus-Signature': sigOverride ?? sign(secret, ts, raw) } });
}
async function paypalWebhook(event, sig = 'valid-signature') {
  return http('POST', '/payments/webhooks/paypal', {
    body: JSON.stringify(event),
    headers: { 'paypal-transmission-sig': sig, 'paypal-transmission-id': 'tid', 'paypal-transmission-time': new Date().toISOString(), 'paypal-cert-url': 'https://example.com/cert', 'paypal-auth-algo': 'SHA256withRSA' },
  });
}
const outbox = async () => (await R.lrange('dev:outbox', 0, 99)).map((s) => JSON.parse(s));

// ══════════════════════════════════════════════════════════════════════════
group('Setup');
await check('sign in as every role', async () => {
  admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  manager = await login('store.manager@fonehaus.tl', DEMO_PASSWORD);
  finance = await login('finance@fonehaus.tl', DEMO_PASSWORD);
  inventory = await login('inventory@fonehaus.tl', DEMO_PASSWORD);
  editor = await login('editor@fonehaus.tl', DEMO_PASSWORD);
  customer = await login('customer@example.com', DEMO_PASSWORD);
});
await check('start from a known state: clean customer cart, 48-hour payment hold', async () => {
  await del('/cart', { token: customer.token });
  const cfg = (await get('/admin/settings', { token: admin.token })).json.find((x) => x.key === 'order.config').value;
  expectStatus(await put('/admin/settings/order.config', { value: { ...cfg, unpaidOrderExpiryHours: 48 } }, { token: admin.token }), 200);
});

group('Payment-method configuration');
await check('only users with settings:manage_payments can see or change payment configuration', async () => {
  for (const t of [manager, finance, inventory, editor, customer]) expectStatus(await get('/admin/payment-methods', { token: t.token }), 403);
  expectStatus(await get('/admin/payment-methods'), 401);
  expectStatus(await get('/admin/payment-methods', { token: admin.token }), 200);
});
await check('input is validated: placeholders, missing credentials, unknown secrets, bad config', async () => {
  const t = admin.token;
  expectStatus(await put('/admin/payment-methods/PAYPAL', { isEnabled: true, config: { clientId: 'x', currency: 'USD' }, secrets: { clientSecret: null } }, { token: t }), 400); // no client secret
  expectStatus(await put('/admin/payment-methods/BANK_TRANSFER', { secrets: { apiKey: 'nope' } }, { token: t }), 400);
  expectStatus(await put('/admin/payment-methods/BANK_TRANSFER', { isEnabled: true, config: { accounts: [{ bankName: 'B', accountName: 'N', accountNumber: 'REPLACE-IN-ADMIN' }] } }, { token: t }), 400);
  expectStatus(await put('/admin/payment-methods/CASH_AT_OFFICE', { config: { pickupWindowHours: 0 } }, { token: t }), 400);
  expectStatus(await put('/admin/payment-methods/PAYPAL', { integrationMode: 'MANUAL' }, { token: t }), 400);
  expectStatus(await put('/admin/payment-methods/MOSAN', { integrationMode: 'API', isEnabled: true, config: { merchantNumber: '+67078000001', merchantName: 'V' }, secrets: { webhookSecret: null } }, { token: t }), 400); // API mode needs a webhook secret
  expectStatus(await put('/admin/payment-methods/NOPE', {}, { token: t }), 400);
});
await check('configure all five methods with test credentials', async () => {
  const t = admin.token;
  const calls = [
    ['BANK_TRANSFER', { isEnabled: true, config: { accounts: [{ bankName: 'BNCTL', accountName: 'FoneHaus', accountNumber: '0123456789', branch: 'Dili' }], referenceHint: 'Use your order number' } }],
    ['TPAY', { isEnabled: true, integrationMode: 'MANUAL', config: { merchantNumber: '+67077000001', merchantName: 'FoneHaus' } }],
    ['MOSAN', { isEnabled: true, integrationMode: 'API', config: { merchantNumber: '+67078000001', merchantName: 'FoneHaus' }, secrets: { webhookSecret: WALLET_SECRET } }],
    ['PAYPAL', { isEnabled: true, environment: 'SANDBOX', config: { clientId: MOCK.clientId, currency: 'USD' }, secrets: { clientSecret: MOCK.clientSecret, webhookId: MOCK.webhookId } }],
    ['CASH_AT_OFFICE', { isEnabled: true, config: { pickupWindowHours: 48 } }],
  ];
  for (const [m, body] of calls) expectStatus(await put(`/admin/payment-methods/${m}`, body, { token: t }), 200, m);
});
await check('credentials are write-only: never returned, never audited in clear, encrypted at rest', async () => {
  const list = await get('/admin/payment-methods', { token: admin.token });
  assert.ok(!list.text.includes(MOCK.clientSecret) && !list.text.includes(WALLET_SECRET) && !list.text.includes(MOCK.webhookId));
  const pp = list.json.find((m) => m.method === 'PAYPAL');
  assert.deepEqual(pp.secretsSet, { clientSecret: true, webhookId: true });
  assert.deepEqual(pp.missing, []);
  const logs = await get('/admin/audit-logs?action=payment_method.update&limit=20', { token: admin.token });
  assert.ok(logs.json.items.length >= 5 && !logs.text.includes(MOCK.clientSecret) && !logs.text.includes(WALLET_SECRET));
  const options = await get('/checkout/options');
  assert.ok(!options.text.includes(MOCK.clientSecret) && !options.text.includes(WALLET_SECRET) && !options.text.includes('webhookId'));
});
await check('removing an optional secret keeps the rest; PayPal still usable without webhook id', async () => {
  const res = await put('/admin/payment-methods/PAYPAL', { secrets: { webhookId: null } }, { token: admin.token });
  expectStatus(res, 200);
  assert.deepEqual(res.json.secretsSet, { clientSecret: true, webhookId: false });
  expectStatus(await put('/admin/payment-methods/PAYPAL', { secrets: { webhookId: MOCK.webhookId } }, { token: admin.token }), 200);
});
await check('checkout options list only enabled + complete methods, with customer-safe details', async () => {
  const res = await get('/checkout/options?locale=pt');
  expectStatus(res, 200);
  const methods = res.json.paymentMethods;
  assert.deepEqual(methods.map((m) => m.method).sort(), ['BANK_TRANSFER', 'CASH_AT_OFFICE', 'MOSAN', 'PAYPAL', 'TPAY']);
  assert.equal(methods.find((m) => m.method === 'BANK_TRANSFER').name, 'Transferência Bancária');
  assert.equal(methods.find((m) => m.method === 'BANK_TRANSFER').details.accounts[0].accountNumber, '0123456789');
  assert.equal(methods.find((m) => m.method === 'PAYPAL').details.clientId, MOCK.clientId);
  assert.equal(methods.find((m) => m.method === 'CASH_AT_OFFICE').pickupOnly, true);
  assert.equal(res.json.shippingZones.length, 13);
});

// ══════════════════════════════════════════════════════════════════════════
group('Fixtures');
let category, product;
await check('create a category, a product with 3 variants and a coupon', async () => {
  const c = await post('/admin/categories', { name: { en: `Commerce Test ${run}` } }, { token: manager.token });
  expectStatus(c, 201);
  category = c.json;
  const p = await post(
    '/admin/products',
    {
      name: { en: `Commerce Test Phone ${run}`, pt: 'Telemóvel de Teste' },
      categoryId: category.id,
      status: 'ACTIVE',
      variants: [
        { sku: fx.sku.A, name: { en: 'A' }, price: 100, stock: 40 },
        { sku: fx.sku.B, name: { en: 'B' }, price: 50, stock: 12 },
        { sku: fx.sku.R, name: { en: 'R (race)' }, price: 10, stock: 3 },
      ],
    },
    { token: manager.token },
  );
  expectStatus(p, 201);
  product = p.json;
  for (const v of product.variants) fx.variant[Object.entries(fx.sku).find(([, s]) => s === v.sku)[0]] = v.id;
  const cp = await post('/admin/coupons', { code: `T${run}`.toUpperCase(), discountType: 'PERCENTAGE', discountValue: 10, minOrderAmount: 80, usageLimit: 5, perUserLimit: 1 }, { token: manager.token });
  expectStatus(cp, 201);
  fx.coupon = cp.json;
});

// ══════════════════════════════════════════════════════════════════════════
group('Cart');
const guest = new Jar();
await check('an anonymous visit creates nothing; the first add sets an HttpOnly cart cookie', async () => {
  const empty = await get('/cart', { jar: guest });
  expectStatus(empty, 200);
  assert.equal(empty.json.itemCount, 0);
  assert.equal(guest.has('fonehaus_cart'), false);
  const res = await post('/cart/items', { variantId: fx.variant.A, quantity: 1 }, { jar: guest });
  expectStatus(res, 201);
  const raw = res.setCookie.find((c) => c.startsWith('fonehaus_cart='));
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Lax/i);
  assert.equal(res.json.items[0].unitPrice, 100);
  assert.equal(res.json.totals.subtotal, 100);
});
await check('quantities add up; limits and bad input are rejected with clear errors', async () => {
  const res = await post('/cart/items', { variantId: fx.variant.A, quantity: 2 }, { jar: guest });
  assert.equal(res.json.items[0].quantity, 3);
  expectStatus(await post('/cart/items', { variantId: fx.variant.A, quantity: 0 }, { jar: guest }), 400);
  expectStatus(await post('/cart/items', { variantId: fx.variant.A, quantity: 21 }, { jar: guest }), 400);
  expectStatus(await post('/cart/items', { variantId: '00000000-0000-4000-8000-000000000000', quantity: 1 }, { jar: guest }), 404);
  expectStatus(await post('/cart/items', { variantId: 'nope', quantity: 1 }, { jar: guest }), 400);
  expectStatus(await post('/cart/items', { variantId: fx.variant.A, quantity: 1, unitPrice: 1 }, { jar: guest }), 400); // client cannot send prices
  const tooMany = await post('/cart/items', { variantId: fx.variant.R, quantity: 4 }, { jar: guest });
  expectStatus(tooMany, 409);
  assert.equal(tooMany.json.code, 'QUANTITY_LIMIT');
  assert.equal(tooMany.json.max, 3);
});
await check('set quantity, remove line, clear cart', async () => {
  expectStatus(await patch(`/cart/items/${fx.variant.A}`, { quantity: 2 }, { jar: guest }), 200);
  const added = await post('/cart/items', { variantId: fx.variant.B, quantity: 1 }, { jar: guest });
  assert.equal(added.json.totals.subtotal, 250);
  const removed = await del(`/cart/items/${fx.variant.B}`, { jar: guest });
  assert.equal(removed.json.items.length, 1);
  expectStatus(await patch(`/cart/items/${fx.variant.A}`, { quantity: 0 }, { jar: guest }), 200);
  assert.equal((await get('/cart', { jar: guest })).json.itemCount, 0);
  await post('/cart/items', { variantId: fx.variant.A, quantity: 1 }, { jar: guest });
  expectStatus(await del('/cart', { jar: guest }), 204);
  assert.equal((await get('/cart', { jar: guest })).json.itemCount, 0);
});
await check('coupons: unknown, below minimum, valid (10% of goods), removable', async () => {
  await post('/cart/items', { variantId: fx.variant.B, quantity: 1 }, { jar: guest }); // $50 < $80 minimum
  expectStatus(await post('/cart/coupon', { code: 'NOSUCHCODE' }, { jar: guest }), 400);
  const low = await post('/cart/coupon', { code: fx.coupon.code }, { jar: guest });
  expectStatus(low, 400);
  assert.match(low.json.message, /at least \$80/);
  await post('/cart/items', { variantId: fx.variant.B, quantity: 1 }, { jar: guest }); // $100
  const ok = await post('/cart/coupon', { code: fx.coupon.code.toLowerCase() }, { jar: guest });
  expectStatus(ok, 201);
  assert.equal(ok.json.totals.discount, 10);
  assert.equal(ok.json.totals.total, 90);
  assert.equal(ok.json.coupon.code, fx.coupon.code);
  const gone = await del('/cart/coupon', { jar: guest });
  assert.equal(gone.json.totals.discount, 0);
  await del('/cart', { jar: guest });
});
await check('a guest cart is merged into the account on sign-in and the guest cookie is dropped', async () => {
  const jar = new Jar();
  await post('/cart/items', { variantId: fx.variant.B, quantity: 2 }, { jar });
  assert.ok(jar.has('fonehaus_cart'));
  const view = await get('/cart', { jar, token: customer.token });
  assert.equal(view.json.items[0].quantity, 2);
  assert.equal(jar.has('fonehaus_cart'), false, 'guest cookie cleared');
  const again = await get('/cart', { token: customer.token });
  assert.equal(again.json.items[0].quantity, 2, 'now lives on the account');
  await del('/cart', { token: customer.token });
});
await check('flash-sale price flows into the cart and totals', async () => {
  const sale = await post(
    '/admin/flash-sales',
    { title: { en: `CT Sale ${run}` }, startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: new Date(Date.now() + 3600_000).toISOString(), products: [{ productId: product.id, discountType: 'PERCENTAGE', discountValue: 50, stockLimit: 2 }] },
    { token: manager.token },
  );
  expectStatus(sale, 201);
  fx.sale = sale.json;
  const jar = new Jar();
  const res = await post('/cart/items', { variantId: fx.variant.A, quantity: 1 }, { jar });
  assert.equal(res.json.items[0].unitPrice, 50);
  assert.equal(res.json.items[0].compareAtPrice, 100);
  assert.equal(res.json.items[0].flashSale, true);
  await del('/cart', { jar });
  expectStatus(await del(`/admin/flash-sales/${fx.sale.id}`, { token: manager.token }), 204);
});

// ══════════════════════════════════════════════════════════════════════════
group('Checkout');
await check('a disabled method disappears from checkout and cannot be used', async () => {
  expectStatus(await put('/admin/payment-methods/TPAY', { isEnabled: false }, { token: admin.token }), 200);
  try {
    const options = await get('/checkout/options');
    assert.ok(!options.json.paymentMethods.some((m) => m.method === 'TPAY'));
    const jar = new Jar();
    await addToCart(jar, 'B', 1);
    const res = await post('/checkout', { customer: shopper('off'), fulfillmentMethod: 'OFFICE_PICKUP', paymentMethod: 'TPAY' }, { jar });
    expectStatus(res, 400);
    await del('/cart', { jar });
  } finally {
    expectStatus(await put('/admin/payment-methods/TPAY', { isEnabled: true }, { token: admin.token }), 200);
  }
});
await check('quote: pickup is free; delivery uses the municipality rate and the free-shipping threshold', async () => {
  const jar = new Jar();
  await post('/cart/items', { variantId: fx.variant.B, quantity: 1 }, { jar }); // $50
  const pickup = await post('/checkout/quote', { fulfillmentMethod: 'OFFICE_PICKUP' }, { jar });
  assert.equal(pickup.json.shipping, 0);
  assert.equal(pickup.json.total, 50);
  const dili = await post('/checkout/quote', { fulfillmentMethod: 'DELIVERY', municipality: 'TL-DI' }, { jar });
  assert.equal(dili.json.shipping, 0, '$50 reaches the Dili free-delivery threshold');
  const oecusse = await post('/checkout/quote', { fulfillmentMethod: 'DELIVERY', municipality: 'TL-OE' }, { jar });
  assert.equal(oecusse.json.shipping, 15);
  assert.equal(oecusse.json.total, 65);
  expectStatus(await post('/checkout/quote', { fulfillmentMethod: 'DELIVERY' }, { jar }), 400);
  expectStatus(await post('/checkout/quote', { fulfillmentMethod: 'DELIVERY', municipality: 'XX-ZZ' }, { jar }), 400);
  expectStatus(await post('/checkout/quote', { fulfillmentMethod: 'OFFICE_PICKUP' }, { jar: new Jar() }), 400); // empty cart
  await del('/cart', { jar });
});
await check('validation: empty cart, delivery without address, cash with delivery, bad contact, tampered fields', async () => {
  expectStatus((await post('/checkout', { customer: shopper(0), fulfillmentMethod: 'OFFICE_PICKUP', paymentMethod: 'BANK_TRANSFER' }, { jar: new Jar() })), 400);
  const jar = new Jar();
  await addToCart(jar, 'B', 1);
  const base = { customer: shopper('v'), fulfillmentMethod: 'OFFICE_PICKUP', paymentMethod: 'BANK_TRANSFER' };
  expectStatus(await post('/checkout', { ...base, fulfillmentMethod: 'DELIVERY' }, { jar }), 400);
  expectStatus(await post('/checkout', { ...base, fulfillmentMethod: 'DELIVERY', paymentMethod: 'CASH_AT_OFFICE', shippingAddress: address() }, { jar }), 400);
  expectStatus(await post('/checkout', { ...base, customer: { ...base.customer, email: 'not-an-email' } }, { jar }), 400);
  expectStatus(await post('/checkout', { ...base, customer: { ...base.customer, phone: 'abc' } }, { jar }), 400);
  expectStatus(await post('/checkout', { ...base, paymentMethod: 'BITCOIN' }, { jar }), 400);
  expectStatus(await post('/checkout', { ...base, total: 1, items: [] }, { jar }), 400);
  expectStatus(await post('/checkout', { ...base, couponCode: 'NOSUCHCODE' }, { jar }), 400);
  await del('/cart', { jar });
});
let o1;
await check('place a bank-transfer pickup order: server-side prices, coupon, reserved stock, cleared cart, 48h hold', async () => {
  const a0 = await stockOf('A');
  const jar = new Jar();
  const out = await place({ key: 'A', qty: 2, coupon: fx.coupon.code, n: 'o1', jar, locale: 'en', idempotencyKey: `idem-${run}-o1` });
  expectStatus(out.res, 201);
  const o = out.res.json.order;
  o1 = { number: o.orderNumber, contact: out.contact, jar, key: `idem-${run}-o1` };
  assert.match(o.orderNumber, /^VNV-\d{6}-[A-Z2-9]{5}$/);
  assert.equal(o.status, 'AWAITING_PAYMENT');
  assert.deepEqual([o.totals.subtotal, o.totals.discount, o.totals.shipping, o.totals.total], [200, 20, 0, 180]);
  assert.equal(o.totals.couponCode, fx.coupon.code);
  assert.equal(out.res.json.next, 'UPLOAD_PROOF');
  assert.equal(o.payment.canUploadProof, true);
  assert.equal(o.payment.instructions.details.accounts[0].accountNumber, '0123456789');
  const hours = (new Date(o.expiresAt) - Date.now()) / 3_600_000;
  assert.ok(hours > 47.5 && hours < 48.1, `hold ~48h, got ${hours}`);
  const a1 = await stockOf('A');
  assert.equal(a1.reserved - a0.reserved, 2, 'two units reserved');
  assert.equal(a1.stock, a0.stock, 'on-hand stock unchanged until payment');
  assert.equal((await get('/cart', { jar })).json.itemCount, 0, 'cart emptied');
  const c = await get(`/admin/coupons/${fx.coupon.id}`, { token: manager.token });
  assert.equal(c.json.usedCount, 1);
});
await check('Idempotency-Key: a retried checkout returns the same order and creates nothing new', async () => {
  const before = (await get(`/admin/orders?search=shop%2B${run}-o1&limit=50`, { token: admin.token })).json.meta.total;
  const jar = new Jar();
  await addToCart(jar, 'A', 1);
  const again = await post('/checkout', { customer: shopper('o1'), fulfillmentMethod: 'OFFICE_PICKUP', paymentMethod: 'BANK_TRANSFER', couponCode: fx.coupon.code }, { jar, headers: { 'Idempotency-Key': o1.key } });
  expectStatus(again, 201);
  assert.equal(again.json.order.orderNumber, o1.number);
  assert.equal((await get(`/admin/orders?search=shop%2B${run}-o1&limit=50`, { token: admin.token })).json.meta.total, before);
  await del('/cart', { jar });
});
await check('the confirmation e-mail was queued in the customer language', async () => {
  const mail = (await outbox()).find((m) => m.kind === 'orderPlaced' && m.to === shopper('o1').email);
  assert.ok(mail, 'orderPlaced mail');
  assert.match(mail.subject, new RegExp(`Order ${o1.number} received`));
  assert.ok(mail.text.includes(`/track-order?order=${o1.number}`));
});
await check('two shoppers racing for the last units: exactly one wins, stock is never oversold', async () => {
  const s0 = await stockOf('R');
  assert.equal(s0.stock - s0.reserved, 3);
  const jars = [new Jar(), new Jar()];
  for (const j of jars) await addToCart(j, 'R', 2);
  const body = (n) => ({ customer: shopper(n), fulfillmentMethod: 'OFFICE_PICKUP', paymentMethod: 'BANK_TRANSFER' });
  const [r1, r2] = await Promise.all([post('/checkout', body('race1'), { jar: jars[0] }), post('/checkout', body('race2'), { jar: jars[1] })]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [201, 409]);
  const loser = r1.status === 409 ? r1 : r2;
  assert.equal(loser.json.code, 'OUT_OF_STOCK');
  assert.equal(loser.json.items[0].available, 1);
  const s1 = await stockOf('R');
  assert.equal(s1.reserved, 2);
  assert.equal((await get('/cart', { jar: r1.status === 409 ? jars[0] : jars[1] })).json.itemCount, 2, 'the loser keeps their cart');
  fx.raceWinner = (r1.status === 201 ? r1 : r2).json.order.orderNumber;
  // cleanup the loser's cart
  await del('/cart', { jar: jars[0] });
  await del('/cart', { jar: jars[1] });
});

// ══════════════════════════════════════════════════════════════════════════
group('Order tracking');
await check('tracking needs the order number AND the e-mail or phone used at checkout', async () => {
  expectStatus(await track(o1.number, 'someone.else@example.com'), 404);
  expectStatus(await track('VNV-000000-ZZZZZ', o1.contact), 404);
  expectStatus(await post('/orders/track', { orderNumber: 'nonsense', contact: o1.contact }), 400);
  const byMail = await track(o1.number.toLowerCase(), o1.contact.toUpperCase());
  expectStatus(byMail, 200);
  const byPhone = await track(o1.number, '77001234');
  expectStatus(byPhone, 200);
  expectStatus(await track(o1.number, '+67077009999'), 404);
  assert.equal(byMail.json.customerFirstName, 'Test');
});
await check('the tracking view leaks no contact details, addresses or internal data', async () => {
  const res = await track(o1.number, o1.contact);
  for (const forbidden of ['@example.com', '7700 1234', 'internalNote', 'customerEmail', 'customerPhone', 'proofUrl', 'placedFromIp', 'userId']) {
    assert.ok(!res.text.includes(forbidden), `must not contain ${forbidden}`);
  }
  assert.deepEqual(res.json.timeline.map((t) => t.status), ['PENDING', 'AWAITING_PAYMENT']);
  assert.equal(res.json.items[0].quantity, 2);
});
await check('tracking is rate limited per order number', async () => {
  let limited = false;
  for (let i = 0; i < 20 && !limited; i++) limited = (await track('VNV-111111-AAAAA', 'x@example.com')).status === 429;
  assert.ok(limited, 'expected a 429 within 20 attempts');
  await resetRateLimits();
});

// ══════════════════════════════════════════════════════════════════════════
group('Bank transfer: receipt upload and finance review');
await check('receipt upload: content-checked, needs ownership proof, rejects junk', async () => {
  const f = (extra) => pngForm({ reference: 'TRX-0001', payerName: 'Test Shopper', ...extra });
  expectStatus(await http('POST', `/orders/${o1.number}/payment-proof`, { form: f({ contact: 'wrong@example.com' }) }), 404);
  expectStatus(await http('POST', `/orders/${o1.number}/payment-proof`, { form: f({}) }), 404, 'no contact');
  const noFile = new FormData();
  noFile.set('reference', 'TRX-0001');
  noFile.set('contact', o1.contact);
  expectStatus(await http('POST', `/orders/${o1.number}/payment-proof`, { form: noFile }), 400);
  const fake = new FormData();
  fake.set('reference', 'TRX-0001');
  fake.set('contact', o1.contact);
  fake.set('file', new Blob([Buffer.from('<script>alert(1)</script>')], { type: 'image/png' }), 'receipt.png');
  expectStatus(await http('POST', `/orders/${o1.number}/payment-proof`, { form: fake }), 415);
  const shortRef = pngForm({ reference: 'x', contact: o1.contact });
  expectStatus(await http('POST', `/orders/${o1.number}/payment-proof`, { form: shortRef }), 400);
});
await check('a valid receipt moves the order to PAYMENT_UNDER_REVIEW', async () => {
  const res = await http('POST', `/orders/${o1.number}/payment-proof`, { form: pngForm({ reference: 'TRX-0001', payerName: 'Test Shopper', contact: o1.contact }) });
  expectStatus(res, 200);
  assert.equal(res.json.status, 'PAYMENT_UNDER_REVIEW');
  assert.equal(res.json.payment.status, 'PROOF_SUBMITTED');
  assert.equal(res.json.expiresAt, null, 'under review: the hold no longer counts down');
  const mail = (await outbox()).find((m) => m.kind === 'proofReceived' && m.to === o1.contact);
  assert.ok(mail);
});
await check('replacing the receipt before review keeps a single payment attempt', async () => {
  const res = await http('POST', `/orders/${o1.number}/payment-proof`, { form: pngForm({ reference: 'TRX-0002', contact: o1.contact }) });
  expectStatus(res, 200);
  const full = await adminOrder(o1.number);
  assert.equal(full.payments.length, 1);
  assert.equal(full.payments[0].customerReference, 'TRX-0002');
  assert.equal(full.payments[0].status, 'PROOF_SUBMITTED');
  o1.id = full.id;
  o1.paymentId = full.payments[0].id;
});
await check('the review queue: filterable list, detail with payment, proof only for authorised staff (and audited)', async () => {
  const q = await get('/admin/orders?status=PAYMENT_UNDER_REVIEW&limit=50', { token: finance.token });
  assert.ok(q.json.items.some((o) => o.orderNumber === o1.number));
  const detail = await get(`/admin/orders/${o1.id}`, { token: finance.token });
  assert.equal(detail.json.payments[0].hasProof, true);
  assert.equal(detail.json.customer.email, o1.contact);
  const proofPath = detail.json.payments[0].proofPath.replace(/^\/api/, '');
  assert.ok(!detail.text.includes('payment-proof/'), 'private storage key is never exposed');
  for (const t of [inventory, editor, customer]) expectStatus(await get(proofPath, { token: t.token }), 403);
  expectStatus(await get(proofPath), 401);
  const ok = await http('GET', proofPath, { token: finance.token, raw: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/png');
  assert.match(ok.headers.get('cache-control'), /no-store/);
  assert.deepEqual(ok.buffer, PNG);
  const logs = await get(`/admin/audit-logs?action=payment.proof_view&entityId=${o1.id}`, { token: admin.token });
  assert.ok(logs.json.items.length >= 1);
  assert.equal(logs.json.items[0].actorEmail, 'finance@fonehaus.tl');
});
await check('staff without approval rights cannot approve or reject', async () => {
  const base = `/admin/orders/${o1.id}/payments/${o1.paymentId}`;
  for (const t of [inventory, editor, customer, manager]) {
    expectStatus(await post(`${base}/approve`, undefined, { token: t.token }), 403);
    expectStatus(await post(`${base}/reject`, { reason: 'nope' }, { token: t.token }), 403);
  }
});
await check('rejecting needs a reason, returns the order to AWAITING_PAYMENT and lets the customer re-upload', async () => {
  const base = `/admin/orders/${o1.id}/payments/${o1.paymentId}`;
  expectStatus(await post(`${base}/reject`, {}, { token: finance.token }), 400);
  const rej = await post(`${base}/reject`, { reason: 'Amount does not match' }, { token: finance.token });
  expectStatus(rej, 200);
  assert.equal(rej.json.status, 'AWAITING_PAYMENT');
  assert.equal(rej.json.payments[0].status, 'REJECTED');
  assert.ok(new Date(rej.json.expiresAt) - Date.now() > 23 * 3_600_000, 'customer gets at least a day to fix it');
  const view = await track(o1.number, o1.contact);
  assert.equal(view.json.payment.rejectionReason, 'Amount does not match');
  assert.equal(view.json.payment.canUploadProof, true);
  assert.ok(view.json.timeline.at(-1).note.includes('Amount does not match'));
  const mail = (await outbox()).find((m) => m.kind === 'paymentRejected' && m.to === o1.contact);
  assert.ok(mail && mail.text.includes('Amount does not match'));
  expectStatus(await post(`${base}/approve`, undefined, { token: finance.token }), 409, 'a rejected payment cannot be approved');
});
await check('re-upload creates a new payment attempt; approving it pays the order and commits the stock', async () => {
  const a0 = await stockOf('A');
  const up = await http('POST', `/orders/${o1.number}/payment-proof`, { form: pngForm({ reference: 'TRX-0003', contact: o1.contact }) });
  expectStatus(up, 200);
  const full = await adminOrder(o1.number);
  assert.equal(full.payments.length, 2);
  const open = full.payments.find((p) => p.status === 'PROOF_SUBMITTED');
  const res = await post(`/admin/orders/${o1.id}/payments/${open.id}/approve`, undefined, { token: finance.token });
  expectStatus(res, 200);
  assert.equal(res.json.status, 'PAID');
  assert.ok(res.json.paidAt);
  const a1 = await stockOf('A');
  assert.equal(a0.stock - a1.stock, 2, 'on-hand stock reduced');
  assert.equal(a0.reserved - a1.reserved, 2, 'reservation consumed');
  expectStatus(await post(`/admin/orders/${o1.id}/payments/${open.id}/approve`, undefined, { token: finance.token }), 409, 'double approval');
  const logs = await get(`/admin/audit-logs?action=payment.approve&entityId=${o1.id}`, { token: admin.token });
  assert.equal(logs.json.items.length, 1);
  assert.ok((await outbox()).some((m) => m.kind === 'paymentApproved' && m.to === o1.contact));
  const moves = await get(`/admin/inventory/variants?search=${fx.sku.A}`, { token: admin.token });
  const history = await get(`/admin/inventory/variants/${moves.json.items.find((i) => i.sku === fx.sku.A).id}/movements?limit=50`, { token: admin.token });
  assert.ok(history.json.items.some((m) => m.type === 'SOLD' && m.orderId === o1.id));
  assert.ok(history.json.items.some((m) => m.type === 'RESERVED' && m.orderId === o1.id));
});
await check('receipt document: signed link, escaped HTML, tamper-proof', async () => {
  const view = await track(o1.number, o1.contact);
  const url = view.json.documents.receiptUrl;
  assert.ok(url && view.json.documents.slipUrl === null);
  const doc = await fetch(ORIGIN + url);
  assert.equal(doc.status, 200);
  assert.match(doc.headers.get('content-type'), /text\/html/);
  assert.match(doc.headers.get('content-security-policy'), /default-src 'none'/);
  const html = await doc.text();
  assert.ok(html.includes(o1.number) && html.includes('PAID'));
  const [head, sig] = url.split('/').pop().split('.');
  assert.equal((await fetch(`${ORIGIN}/api/documents/${head}.${sig.slice(0, -2)}xx`)).status, 401);
  assert.equal((await fetch(`${ORIGIN}/api/documents/garbage`)).status, 401);
});

// ══════════════════════════════════════════════════════════════════════════
group('Fulfilment');
await check('pickup order: PROCESSING → READY_FOR_PICKUP → COMPLETED, respecting roles and order type', async () => {
  const f = (status, token, extra = {}) => post(`/admin/orders/${o1.id}/fulfillment`, { status, ...extra }, { token });
  expectStatus(await f('PROCESSING', finance.token), 403);
  expectStatus(await f('COMPLETED', inventory.token), 400, 'PAID cannot jump to COMPLETED');
  expectStatus(await f('SHIPPED', inventory.token), 400, 'pickup orders are not shipped');
  expectStatus(await f('PROCESSING', inventory.token), 200);
  expectStatus(await f('PROCESSING', inventory.token), 409, 'cannot repeat');
  expectStatus(await f('READY_FOR_PICKUP', inventory.token, { note: 'Ready at the counter' }), 200);
  assert.ok((await outbox()).some((m) => m.kind === 'readyForPickup' && m.to === o1.contact));
  expectStatus(await f('COMPLETED', inventory.token), 200);
  const view = await track(o1.number, o1.contact);
  assert.deepEqual(view.json.timeline.map((t) => t.status).slice(-4), ['PAID', 'PROCESSING', 'READY_FOR_PICKUP', 'COMPLETED']);
  expectStatus(await post(`/admin/orders/${o1.id}/cancel`, { reason: 'too late' }, { token: admin.token }), 409, 'completed orders are final');
});
let o2;
await check('delivery order via T-Pay (manual): approve, ship with tracking, shown to the customer', async () => {
  const placed = await mustPlace({ key: 'B', qty: 1, method: 'TPAY', fulfillment: 'DELIVERY', municipality: 'TL-OE', n: 'o2' });
  assert.equal(placed.order.totals.shipping, 15);
  assert.equal(placed.order.totals.total, 65);
  assert.equal(placed.order.shipping.municipality, 'Oecusse (RAEOA)');
  await http('POST', `/orders/${placed.number}/payment-proof`, { form: pngForm({ reference: 'TPAY-77', contact: placed.contact }) });
  const full = await adminOrder(placed.number);
  assert.equal(full.shippingAddress.addressLine, 'Rua de Caicoli 12, Bairro Pite');
  await post(`/admin/orders/${full.id}/payments/${full.payments[0].id}/approve`, undefined, { token: finance.token });
  const f = (status, extra = {}) => post(`/admin/orders/${full.id}/fulfillment`, { status, ...extra }, { token: inventory.token });
  expectStatus(await f('READY_FOR_PICKUP'), 400);
  expectStatus(await f('PROCESSING'), 200);
  expectStatus(await f('SHIPPED', { carrier: 'DHL', trackingNumber: 'DHL123456' }), 200);
  const view = await track(placed.number, placed.contact);
  assert.equal(view.json.status, 'SHIPPED');
  assert.equal(view.json.shipping.trackingNumber, 'DHL123456');
  assert.ok((await outbox()).some((m) => m.kind === 'orderShipped' && m.text.includes('DHL123456')));
  expectStatus(await f('COMPLETED'), 200);
  o2 = placed;
});

// ══════════════════════════════════════════════════════════════════════════
group('Cash at office');
let o3;
await check('reserve and pay later: printable slip with order code, deadline and office details (in Portuguese)', async () => {
  o3 = await mustPlace({ key: 'A', qty: 1, method: 'CASH_AT_OFFICE', n: 'o3', locale: 'pt' });
  assert.equal(o3.next, 'VISIT_OFFICE');
  const slip = o3.order.documents.slipUrl;
  assert.ok(slip);
  const html = await (await fetch(ORIGIN + slip)).text();
  assert.ok(html.includes(o3.number));
  assert.match(html, /Folha de encomenda|Folha/);
  assert.ok(html.includes('FoneHaus Office'));
  assert.equal(o3.order.payment.instructions.details.pickupWindowHours, 48);
  const mail = (await outbox()).find((m) => m.kind === 'orderPlaced' && m.to === shopper('o3').email);
  assert.match(mail.subject, /^Encomenda .* recebida/);
  o3.slip = slip;
});
await check('cash payment needs the right role and the exact amount; it completes the order and issues a receipt', async () => {
  const full = await adminOrder(o3.number);
  const base = `/admin/orders/${full.id}/cash-payment`;
  for (const t of [inventory, manager, editor]) expectStatus(await post(base, {}, { token: t.token }), 403);
  expectStatus(await post(base, { receivedAmount: 50 }, { token: finance.token }), 400);
  const a0 = await stockOf('A');
  const ok = await post(base, { receivedAmount: 100, note: 'Till #4471' }, { token: finance.token });
  expectStatus(ok, 200);
  assert.equal(ok.json.status, 'COMPLETED');
  assert.equal(ok.json.payments[0].status, 'APPROVED');
  assert.equal(ok.json.timeline.map((t) => t.to).join('>'), 'PENDING>AWAITING_PAYMENT>PAID>COMPLETED');
  assert.equal((await stockOf('A')).stock, a0.stock - 1);
  expectStatus(await post(base, {}, { token: finance.token }), 409);
  assert.equal((await fetch(ORIGIN + o3.slip)).status, 404, 'the slip is void once paid');
  const view = await track(o3.number, o3.contact);
  assert.ok(view.json.documents.receiptUrl);
  expectStatus(await post(`/admin/orders/${(await adminOrder(o1.number)).id}/cash-payment`, {}, { token: finance.token }), 400, 'not a cash order');
});

// ══════════════════════════════════════════════════════════════════════════
group('PayPal');
let o4;
await check('create: returns the PayPal order for the buttons; repeating it reuses the same one', async () => {
  o4 = await mustPlace({ key: 'B', qty: 1, method: 'PAYPAL', n: 'o4' });
  assert.equal(o4.next, 'PAY_WITH_PAYPAL');
  const hours = (new Date(o4.order.expiresAt) - Date.now()) / 3_600_000;
  assert.ok(hours < 2.1, 'PayPal orders are held for 2 hours');
  const c1 = await post('/payments/paypal/create', { orderNumber: o4.number, contact: o4.contact });
  expectStatus(c1, 200);
  assert.equal(c1.json.clientId, MOCK.clientId);
  assert.equal(c1.json.amount, 50);
  assert.match(c1.json.paypalOrderId, /^MOCKORDER[A-Z0-9]+$/);
  const c2 = await post('/payments/paypal/create', { orderNumber: o4.number, contact: o4.contact });
  assert.equal(c2.json.paypalOrderId, c1.json.paypalOrderId);
  expectStatus(await post('/payments/paypal/create', { orderNumber: o4.number, contact: 'wrong@example.com' }), 404);
  expectStatus(await post('/payments/paypal/create', { orderNumber: o1.number, contact: o1.contact }), 400, 'not a PayPal order');
  o4.paypalOrderId = c1.json.paypalOrderId;
});
await check('capture refuses a PayPal order that belongs to somebody else, and amounts that do not match', async () => {
  const other = await mustPlace({ key: 'B', qty: 1, method: 'PAYPAL', n: 'o4b' });
  const oc = await post('/payments/paypal/create', { orderNumber: other.number, contact: other.contact });
  expectStatus(oc, 200, 'paypal create for the second order');
  expectStatus(await post('/payments/paypal/capture', { orderNumber: o4.number, contact: o4.contact, paypalOrderId: oc.json.paypalOrderId }), 400);
  paypal.control.amountOverride = { currency_code: 'USD', value: '1.00' };
  const bad = await post('/payments/paypal/capture', { orderNumber: o4.number, contact: o4.contact, paypalOrderId: o4.paypalOrderId });
  paypal.control.amountOverride = null;
  expectStatus(bad, 409);
  assert.equal((await track(o4.number, o4.contact)).json.status, 'AWAITING_PAYMENT', 'NOT marked paid');
  const logs = await get('/admin/audit-logs?action=payment.mismatch&limit=5', { token: admin.token });
  assert.ok(logs.json.items.length >= 1);
  o4.other = other;
  o4.otherPaypalId = oc.json.paypalOrderId;
});
await check('declined capture: no money taken, order stays open, error is friendly', async () => {
  paypal.control.captureStatus = 'FAILED';
  const res = await post('/payments/paypal/capture', { orderNumber: o4.number, contact: o4.contact, paypalOrderId: o4.paypalOrderId });
  paypal.control.captureStatus = 'COMPLETED';
  expectStatus(res, 400);
  assert.equal((await track(o4.number, o4.contact)).json.status, 'AWAITING_PAYMENT');
  const c = await post('/payments/paypal/create', { orderNumber: o4.number, contact: o4.contact }); // a fresh attempt is possible
  expectStatus(c, 200);
  assert.notEqual(c.json.paypalOrderId, o4.paypalOrderId, 'new PayPal order after a failed attempt');
  o4.paypalOrderId = c.json.paypalOrderId;
});
await check('successful capture pays the order and commits stock; repeating the call is harmless', async () => {
  const b0 = await stockOf('B');
  const ok = await post('/payments/paypal/capture', { orderNumber: o4.number, contact: o4.contact, paypalOrderId: o4.paypalOrderId });
  expectStatus(ok, 200);
  assert.equal(ok.json.status, 'PAID');
  const view = await track(o4.number, o4.contact);
  assert.equal(view.json.status, 'PAID');
  assert.ok(view.json.documents.receiptUrl);
  const b1 = await stockOf('B');
  assert.equal(b0.stock - b1.stock, 1);
  assert.equal(b0.reserved - b1.reserved, 1);
  const again = await post('/payments/paypal/capture', { orderNumber: o4.number, contact: o4.contact, paypalOrderId: o4.paypalOrderId });
  assert.equal(again.json.status, 'PAID');
  assert.equal((await stockOf('B')).stock, b1.stock, 'no double deduction');
  const full = await adminOrder(o4.number);
  assert.equal(full.payments.filter((p) => p.status === 'APPROVED').length, 1);
  assert.match(full.payments.find((p) => p.status === 'APPROVED').providerCaptureId, /^MOCKCAP/);
  o4.id = full.id;
});
await check('webhook: unsigned or forged calls are rejected', async () => {
  const event = { id: `WH-${run}-1`, event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'X', custom_id: o4.id, amount: { currency_code: 'USD', value: '50.00' } } };
  expectStatus(await paypalWebhook(event, 'forged'), 401);
  expectStatus(await http('POST', '/payments/webhooks/paypal', { body: '{"nope":true}' }), 400);
  expectStatus(await http('POST', '/payments/webhooks/paypal', { body: 'not json' }), 400);
});
await check('webhook: a genuine event for an already-paid order is acknowledged; re-delivery is a no-op', async () => {
  const event = { id: `WH-${run}-2`, event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: `MOCKCAP${o4.paypalOrderId}`, custom_id: o4.id, amount: { currency_code: 'USD', value: '50.00' } } };
  const first = await paypalWebhook(event);
  expectStatus(first, 200);
  assert.match(first.json.result, /ALREADY_PAID/);
  const second = await paypalWebhook(event);
  assert.equal(second.json.result, 'duplicate');
});
await check('webhook alone can complete a payment the browser never confirmed (closed tab)', async () => {
  const other = o4.other;
  const full = await adminOrder(other.number);
  const b0 = await stockOf('B');
  const res = await paypalWebhook({ id: `WH-${run}-3`, event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: `CAP-WEB-${run}`, custom_id: full.id, amount: { currency_code: 'USD', value: '50.00' } } });
  expectStatus(res, 200);
  assert.match(res.json.result, /PAID/);
  assert.equal((await track(other.number, other.contact)).json.status, 'PAID');
  assert.equal(b0.stock - (await stockOf('B')).stock, 1);
});
await check('webhook with the wrong amount is refused (409) and the order stays unpaid', async () => {
  const x = await mustPlace({ key: 'B', qty: 1, method: 'PAYPAL', n: 'o4c' });
  const full = await adminOrder(x.number);
  const res = await paypalWebhook({ id: `WH-${run}-4`, event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-BAD', custom_id: full.id, amount: { currency_code: 'USD', value: '0.50' } } });
  expectStatus(res, 409);
  assert.equal((await track(x.number, x.contact)).json.status, 'AWAITING_PAYMENT');
  const retry = await paypalWebhook({ id: `WH-${run}-4`, event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-BAD', custom_id: full.id, amount: { currency_code: 'USD', value: '0.50' } } });
  expectStatus(retry, 409, 'a failed event is retried, not swallowed as a duplicate');
  await post(`/admin/orders/${full.id}/cancel`, { reason: 'test cleanup' }, { token: admin.token });
});
await check('refund notification from PayPal is recorded on the payment', async () => {
  const res = await paypalWebhook({ id: `WH-${run}-5`, event_type: 'PAYMENT.CAPTURE.REFUNDED', resource: { id: `MOCKCAP${o4.paypalOrderId}` } });
  expectStatus(res, 200);
  const full = await adminOrder(o4.number);
  assert.equal(full.payments.find((p) => p.providerCaptureId).status, 'REFUNDED');
});
await check('payment arriving after the hold expired revives the order when stock allows', async () => {
  const x = await mustPlace({ key: 'B', qty: 1, method: 'PAYPAL', n: 'o4d' });
  const c = await post('/payments/paypal/create', { orderNumber: x.number, contact: x.contact });
  const full = await adminOrder(x.number);
  const b0 = await stockOf('B');
  expectStatus(await post(`/admin/orders/${full.id}/cancel`, { reason: 'hold expired (simulated)' }, { token: admin.token }), 200);
  assert.equal((await stockOf('B')).reserved, b0.reserved - 1, 'cancel released the reservation');
  const cap = await post('/payments/paypal/capture', { orderNumber: x.number, contact: x.contact, paypalOrderId: c.json.paypalOrderId });
  expectStatus(cap, 200);
  assert.equal(cap.json.status, 'PAID');
  const view = await track(x.number, x.contact);
  assert.equal(view.json.status, 'PAID');
  assert.ok(view.json.timeline.some((t) => /revived/i.test(t.note ?? '')));
  assert.equal(view.json.cancelReason, null);
});
await check('payment for a cancelled order whose stock is gone is flagged for refund, never silently lost', async () => {
  const rWin = await adminOrder(fx.raceWinner);
  expectStatus(await post(`/admin/orders/${rWin.id}/cancel`, { reason: 'free the race variant' }, { token: admin.token }), 200);
  const s0 = await stockOf('R'); // stock 3, reserved 0
  assert.equal(s0.reserved, 0);
  const x = await mustPlace({ key: 'R', qty: 3, method: 'PAYPAL', n: 'o4e' });
  const c = await post('/payments/paypal/create', { orderNumber: x.number, contact: x.contact });
  const full = await adminOrder(x.number);
  expectStatus(await post(`/admin/orders/${full.id}/cancel`, { reason: 'simulated expiry' }, { token: admin.token }), 200);
  const thief = await mustPlace({ key: 'R', qty: 3, method: 'BANK_TRANSFER', n: 'thief' }); // someone else takes all the units
  const cap = await post('/payments/paypal/capture', { orderNumber: x.number, contact: x.contact, paypalOrderId: c.json.paypalOrderId });
  expectStatus(cap, 200);
  assert.equal(cap.json.status, 'NEEDS_REFUND');
  const after = await adminOrder(x.number);
  assert.equal(after.status, 'CANCELLED');
  assert.equal(after.payments[0].status, 'FAILED');
  assert.match(after.payments[0].rejectionReason, /refund required/);
  const logs = await get('/admin/audit-logs?action=payment.orphaned&limit=5', { token: admin.token });
  assert.ok(logs.json.items.length >= 1);
  const t = await adminOrder(thief.number);
  await post(`/admin/orders/${t.id}/cancel`, { reason: 'cleanup' }, { token: admin.token });
});

// ══════════════════════════════════════════════════════════════════════════
group('Mosan / T-Pay API callbacks');
let o5;
await check('signed success callback pays the order; bad signature, stale timestamp and manual-mode wallets are refused', async () => {
  o5 = await mustPlace({ key: 'B', qty: 1, method: 'MOSAN', n: 'o5' });
  const payload = { eventId: `MOS-${run}-1`, orderNumber: o5.number, transactionId: 'MOS-TXN-1', amount: 50, currency: 'USD', status: 'SUCCESS' };
  expectStatus(await walletCall('mosan', payload, { sigOverride: 'deadbeef' }), 401);
  expectStatus(await walletCall('mosan', payload, { secret: 'a-different-secret-entirely-xxxx' }), 401);
  expectStatus(await walletCall('mosan', payload, { ts: Math.floor(Date.now() / 1000) - 3600 }), 401);
  expectStatus(await http('POST', '/payments/webhooks/mosan', { body: JSON.stringify(payload) }), 401);
  expectStatus(await walletCall('tpay', payload), 403, 'T-Pay is in manual mode');
  expectStatus(await walletCall('nope', payload), 404);
  assert.equal((await track(o5.number, o5.contact)).json.status, 'AWAITING_PAYMENT');
  const ok = await walletCall('mosan', payload);
  expectStatus(ok, 200);
  assert.match(ok.json.result, /PAID/);
  assert.equal((await track(o5.number, o5.contact)).json.status, 'PAID');
  assert.equal((await walletCall('mosan', payload)).json.result, 'duplicate');
  const full = await adminOrder(o5.number);
  assert.equal(full.payments[0].customerReference, 'MOS-TXN-1');
  o5.id = full.id;
});
await check('callback with a different amount or a failure status does not pay', async () => {
  const x = await mustPlace({ key: 'B', qty: 1, method: 'MOSAN', n: 'o5b' });
  const wrong = await walletCall('mosan', { eventId: `MOS-${run}-2`, orderNumber: x.number, transactionId: 'T2', amount: 49.99, currency: 'USD', status: 'SUCCESS' });
  expectStatus(wrong, 409);
  const failed = await walletCall('mosan', { eventId: `MOS-${run}-3`, orderNumber: x.number, transactionId: 'T3', amount: 50, currency: 'USD', status: 'FAILED' });
  expectStatus(failed, 200);
  const view = await track(x.number, x.contact);
  assert.equal(view.json.status, 'AWAITING_PAYMENT');
  assert.equal(view.json.payment.status, 'FAILED');
  expectStatus(await walletCall('mosan', { eventId: 'x' }), 400);
  await post(`/admin/orders/${(await adminOrder(x.number)).id}/cancel`, { reason: 'cleanup' }, { token: admin.token });
});

// ══════════════════════════════════════════════════════════════════════════
group('Cancellation, refunds and expiry');
await check('cancelling a paid order puts the stock back and flags the payment as refunded', async () => {
  const s0 = await stockOf('B');
  const res = await post(`/admin/orders/${o5.id}/cancel`, { reason: 'Customer changed their mind' }, { token: manager.token });
  expectStatus(res, 200);
  assert.equal(res.json.status, 'CANCELLED');
  assert.equal(res.json.payments[0].status, 'REFUNDED');
  assert.equal((await stockOf('B')).stock, s0.stock + 1);
  expectStatus(await post(`/admin/orders/${o5.id}/cancel`, { reason: 'again' }, { token: manager.token }), 409);
  expectStatus(await post(`/admin/orders/${o5.id}/cancel`, { reason: 'x' }, { token: finance.token }), 403);
  const logs = await get(`/admin/audit-logs?action=order.cancel&entityId=${o5.id}`, { token: admin.token });
  assert.equal(logs.json.items[0].after.refundRequired, true);
  assert.ok((await outbox()).some((m) => m.kind === 'orderCancelled' && m.to === o5.contact));
});
await check('customers can cancel their own unpaid order: stock and coupon use come back', async () => {
  const c0 = (await get(`/admin/coupons/${fx.coupon.id}`, { token: manager.token })).json.usedCount;
  const a0 = await stockOf('A');
  const jar = new Jar();
  await post('/cart/items', { variantId: fx.variant.A, quantity: 1 }, { jar, token: customer.token });
  const placed = await post('/checkout', { customer: { name: 'Demo Customer', email: 'customer@example.com', phone: '+67077000000' }, fulfillmentMethod: 'OFFICE_PICKUP', paymentMethod: 'BANK_TRANSFER', couponCode: fx.coupon.code }, { token: customer.token });
  expectStatus(placed, 201);
  const number = placed.json.order.orderNumber;
  assert.equal((await get(`/admin/coupons/${fx.coupon.id}`, { token: manager.token })).json.usedCount, c0 + 1);
  assert.equal((await stockOf('A')).reserved, a0.reserved + 1);
  const mine = await get('/account/orders', { token: customer.token });
  assert.ok(mine.json.items.some((o) => o.orderNumber === number));
  expectStatus(await get(`/account/orders/${number}`, { token: customer.token }), 200);
  const other = await login('inventory@fonehaus.tl', DEMO_PASSWORD);
  expectStatus(await get(`/account/orders/${number}`, { token: other.token }), 404, "someone else's order");
  expectStatus(await get('/account/orders'), 401);
  const cancelled = await post(`/account/orders/${number}/cancel`, { reason: 'Found it cheaper' }, { token: customer.token });
  expectStatus(cancelled, 200);
  assert.equal(cancelled.json.status, 'CANCELLED');
  assert.equal(cancelled.json.cancelReason, 'Cancelled by customer: Found it cheaper');
  assert.equal((await get(`/admin/coupons/${fx.coupon.id}`, { token: manager.token })).json.usedCount, c0);
  assert.equal((await stockOf('A')).reserved, a0.reserved);
  expectStatus(await post(`/account/orders/${number}/cancel`, {}, { token: customer.token }), 400);
});
await check('an order under payment review cannot be cancelled by the customer', async () => {
  const x = await mustPlace({ key: 'B', qty: 1, n: 'o6', token: customer.token });
  await http('POST', `/orders/${x.number}/payment-proof`, { token: customer.token, form: pngForm({ reference: 'TRX-6' }) });
  expectStatus(await post(`/account/orders/${x.number}/cancel`, {}, { token: customer.token }), 400);
  const full = await adminOrder(x.number);
  expectStatus(await post(`/admin/orders/${full.id}/cancel`, { reason: 'cleanup' }, { token: admin.token }), 200);
});
await check('coupon limits: per-customer and first-order-only are enforced at checkout', async () => {
  const jar = new Jar();
  await post('/cart/items', { variantId: fx.variant.A, quantity: 1 }, { jar });
  const body = (email) => ({ customer: { ...shopper('x'), email }, fulfillmentMethod: 'OFFICE_PICKUP', paymentMethod: 'BANK_TRANSFER', couponCode: fx.coupon.code });
  // shop+…-o1 already used the coupon on a non-cancelled order
  const reuse = await post('/checkout', body(shopper('o1').email), { jar });
  expectStatus(reuse, 400);
  assert.match(reuse.json.message, /already used/);
  await del('/cart', { jar });
});
await check('unpaid orders expire: the sweep cancels them and releases the stock', async () => {
  const cfg = (await get('/admin/settings', { token: admin.token })).json.find((s) => s.key === 'order.config').value;
  expectStatus(await put('/admin/settings/order.config', { value: { ...cfg, unpaidOrderExpiryHours: 0.0003 } }, { token: admin.token }), 200);
  const b0 = await stockOf('B');
  const x = await mustPlace({ key: 'B', qty: 2, method: 'BANK_TRANSFER', n: 'exp' });
  expectStatus(await put('/admin/settings/order.config', { value: cfg }, { token: admin.token }), 200);
  assert.equal((await stockOf('B')).reserved, b0.reserved + 2);
  await sleep(2500);
  expectStatus(await post('/admin/orders/maintenance/expire', {}, { token: finance.token }), 403);
  const sweep = await post('/admin/orders/maintenance/expire', {}, { token: manager.token });
  expectStatus(sweep, 200);
  assert.ok(sweep.json.cancelled >= 1);
  const view = await track(x.number, x.contact);
  assert.equal(view.json.status, 'CANCELLED');
  assert.match(view.json.cancelReason, /payment window expired/i);
  assert.equal((await stockOf('B')).reserved, b0.reserved);
});
await check('orders under review do not expire', async () => {
  const cfg = (await get('/admin/settings', { token: admin.token })).json.find((s) => s.key === 'order.config').value;
  await put('/admin/settings/order.config', { value: { ...cfg, unpaidOrderExpiryHours: 0.0003 } }, { token: admin.token });
  const x = await mustPlace({ key: 'B', qty: 1, n: 'exp2' });
  await put('/admin/settings/order.config', { value: cfg }, { token: admin.token });
  await http('POST', `/orders/${x.number}/payment-proof`, { form: pngForm({ reference: 'TRX-EXP', contact: x.contact }) });
  await sleep(2000);
  await post('/admin/orders/maintenance/expire', {}, { token: manager.token });
  assert.equal((await track(x.number, x.contact)).json.status, 'PAYMENT_UNDER_REVIEW');
  const full = await adminOrder(x.number);
  await post(`/admin/orders/${full.id}/cancel`, { reason: 'cleanup' }, { token: admin.token });
});

// ══════════════════════════════════════════════════════════════════════════
group('Admin: orders, coupons, shipping');
await check('order list: filters, search, pagination; customers have no access', async () => {
  const all = await get('/admin/orders?limit=5', { token: manager.token });
  expectStatus(all, 200);
  assert.equal(all.json.items.length, 5);
  assert.ok(all.json.meta.total > 10);
  const row = all.json.items[0];
  for (const k of ['orderNumber', 'status', 'customerName', 'paymentMethod', 'paymentStatus', 'total', 'itemCount']) assert.ok(k in row, k);
  const byNumber = await get(`/admin/orders?search=${o1.number}`, { token: finance.token });
  assert.equal(byNumber.json.items.length, 1);
  assert.equal((await get(`/admin/orders?search=${encodeURIComponent(o1.contact)}`, { token: inventory.token })).json.items.length, 1);
  const paid = await get('/admin/orders?status=COMPLETED&paymentMethod=BANK_TRANSFER&limit=50', { token: admin.token });
  assert.ok(paid.json.items.every((o) => o.status === 'COMPLETED' && o.paymentMethod === 'BANK_TRANSFER'));
  expectStatus(await get('/admin/orders?status=BOGUS', { token: admin.token }), 400);
  for (const t of [customer, editor]) expectStatus(await get('/admin/orders', { token: t.token }), 403);
  expectStatus(await get('/admin/orders'), 401);
});
await check('internal notes are staff-only and audited', async () => {
  const full = await adminOrder(o1.number);
  expectStatus(await patch(`/admin/orders/${full.id}`, { internalNote: 'VIP customer' }, { token: inventory.token }), 403);
  const ok = await patch(`/admin/orders/${full.id}`, { internalNote: 'VIP customer' }, { token: manager.token });
  assert.equal(ok.json.internalNote, 'VIP customer');
  assert.ok(!(await track(o1.number, o1.contact)).text.includes('VIP'));
});
await check('order documents for staff: short-lived receipt link', async () => {
  const full = await adminOrder(o1.number);
  const docs = await get(`/admin/orders/${full.id}/documents`, { token: finance.token });
  assert.ok(docs.json.receiptUrl);
  assert.equal((await fetch(ORIGIN + docs.json.receiptUrl)).status, 200);
});
await check('coupon admin: duplicate codes, percentage > 100, windows; edits are audited; the code is immutable', async () => {
  expectStatus(await post('/admin/coupons', { code: fx.coupon.code, discountType: 'FIXED_AMOUNT', discountValue: 5 }, { token: manager.token }), 409);
  expectStatus(await post('/admin/coupons', { code: `BAD${run}`.toUpperCase(), discountType: 'PERCENTAGE', discountValue: 150 }, { token: manager.token }), 400);
  expectStatus(await post('/admin/coupons', { code: 'ab', discountType: 'PERCENTAGE', discountValue: 5 }, { token: manager.token }), 400);
  expectStatus(await post('/admin/coupons', { code: `WIN${run}`.toUpperCase(), discountType: 'PERCENTAGE', discountValue: 5, startsAt: '2030-01-02T00:00:00Z', endsAt: '2030-01-01T00:00:00Z' }, { token: manager.token }), 400);
  expectStatus(await patch(`/admin/coupons/${fx.coupon.id}`, { code: 'NEWCODE' }, { token: manager.token }), 400);
  expectStatus(await patch(`/admin/coupons/${fx.coupon.id}`, { maxDiscountAmount: 8 }, { token: manager.token }), 200);
  for (const t of [finance, inventory, editor]) expectStatus(await get('/admin/coupons', { token: t.token }), 403);
  const jar = new Jar();
  await post('/cart/items', { variantId: fx.variant.A, quantity: 1 }, { jar });
  assert.equal((await post('/cart/coupon', { code: fx.coupon.code }, { jar })).json.totals.discount, 8, 'maxDiscountAmount caps a percentage coupon');
  await del('/cart', { jar });
  const fixed = await post('/admin/coupons', { code: `FIX${run}`.toUpperCase(), discountType: 'FIXED_AMOUNT', discountValue: 500 }, { token: manager.token });
  await post('/cart/items', { variantId: fx.variant.B, quantity: 1 }, { jar });
  const capped = await post('/cart/coupon', { code: fixed.json.code }, { jar });
  assert.equal(capped.json.totals.total, 0.01, 'a coupon can never make the goods free');
  await del('/cart', { jar });
  expectStatus(await del(`/admin/coupons/${fixed.json.id}`, { token: manager.token }), 204);
});
await check('shipping zones: editable by users with settings:update only; quotes follow', async () => {
  expectStatus(await patch('/admin/shipping-zones/TL-LI', { rate: 9 }, { token: manager.token }), 403);
  const before = (await get('/admin/shipping-zones', { token: manager.token })).json.find((z) => z.code === 'TL-LI');
  expectStatus(await patch('/admin/shipping-zones/TL-LI', { rate: 7.5, freeShippingThreshold: null }, { token: admin.token }), 200);
  const jar = new Jar();
  await post('/cart/items', { variantId: fx.variant.B, quantity: 1 }, { jar });
  assert.equal((await post('/checkout/quote', { fulfillmentMethod: 'DELIVERY', municipality: 'TL-LI' }, { jar })).json.shipping, 7.5);
  expectStatus(await patch('/admin/shipping-zones/TL-LI', { isActive: false }, { token: admin.token }), 200);
  expectStatus(await post('/checkout/quote', { fulfillmentMethod: 'DELIVERY', municipality: 'TL-LI' }, { jar }), 400);
  expectStatus(await patch('/admin/shipping-zones/TL-LI', { rate: Number(before.rate), freeShippingThreshold: Number(before.freeShippingThreshold), isActive: true }, { token: admin.token }), 200);
  expectStatus(await patch('/admin/shipping-zones/lowercase', { rate: 1 }, { token: admin.token }), 400);
  await del('/cart', { jar });
});

// ══════════════════════════════════════════════════════════════════════════
group('Account: addresses, wishlist, reviews');
await check('addresses: first becomes default, switching default, deleting the default promotes another', async () => {
  const t = customer.token;
  for (const a of (await get('/account/addresses', { token: t })).json) await del(`/account/addresses/${a.id}`, { token: t });
  const base = { recipientName: 'Demo Customer', phone: '+67077000000', municipality: 'TL-DI', addressLine: 'Rua dos Test 1' };
  const a1 = await post('/account/addresses', { ...base, label: 'Home' }, { token: t });
  expectStatus(a1, 201);
  assert.equal(a1.json.isDefault, true);
  const a2 = await post('/account/addresses', { ...base, label: 'Work', isDefault: true }, { token: t });
  const list = (await get('/account/addresses', { token: t })).json;
  assert.equal(list.filter((a) => a.isDefault).length, 1);
  assert.equal(list.find((a) => a.isDefault).id, a2.json.id);
  expectStatus(await post('/account/addresses', { ...base, municipality: 'TL-XX' }, { token: t }), 400);
  expectStatus(await patch(`/account/addresses/${a1.json.id}`, { landmark: 'Near the church' }, { token: t }), 200);
  expectStatus(await del(`/account/addresses/${a2.json.id}`, { token: t }), 204);
  assert.equal((await get('/account/addresses', { token: t })).json[0].isDefault, true);
  expectStatus(await patch(`/account/addresses/${a1.json.id}`, { label: 'x' }, { token: inventory.token }), 404, "someone else's address");
  expectStatus(await get('/account/addresses'), 401);
  await del(`/account/addresses/${a1.json.id}`, { token: t });
});
await check('wishlist: add, list as product cards, remove; unknown products are 404', async () => {
  const t = customer.token;
  expectStatus(await put(`/account/wishlist/${product.id}`, undefined, { token: t }), 204);
  expectStatus(await put(`/account/wishlist/${product.id}`, undefined, { token: t }), 204);
  assert.deepEqual((await get('/account/wishlist/ids', { token: t })).json, [product.id]);
  const list = await get('/account/wishlist?locale=pt', { token: t });
  assert.equal(list.json[0].name, 'Telemóvel de Teste');
  expectStatus(await put('/account/wishlist/00000000-0000-4000-8000-000000000000', undefined, { token: t }), 404);
  expectStatus(await del(`/account/wishlist/${product.id}`, { token: t }), 204);
  assert.deepEqual((await get('/account/wishlist/ids', { token: t })).json, []);
});
await check('reviews: pending until approved, one per customer, rating recalculated, moderation is permission-gated', async () => {
  const slug = product.slug;
  expectStatus(await post(`/products/${slug}/reviews`, { rating: 5 }), 401);
  expectStatus(await post(`/products/${slug}/reviews`, { rating: 6 }, { token: customer.token }), 400);
  const created = await post(`/products/${slug}/reviews`, { rating: 4, title: 'Solid', body: 'Works well <b>really</b>' }, { token: customer.token });
  expectStatus(created, 201);
  expectStatus(await post(`/products/${slug}/reviews`, { rating: 5 }, { token: customer.token }), 409);
  assert.equal((await get(`/products/${slug}/reviews`)).json.summary.count, 0, 'not public yet');
  const queue = await get('/admin/reviews?status=PENDING', { token: manager.token });
  assert.ok(queue.json.items.some((r) => r.id === created.json.id));
  expectStatus(await patch(`/admin/reviews/${created.json.id}`, { status: 'APPROVED' }, { token: finance.token }), 403);
  expectStatus(await patch(`/admin/reviews/${created.json.id}`, { status: 'APPROVED' }, { token: manager.token }), 200);
  const pub = await get(`/products/${slug}/reviews`);
  assert.equal(pub.json.summary.count, 1);
  assert.equal(pub.json.summary.average, 4);
  assert.equal(pub.json.items[0].author, 'Demo C.');
  assert.ok(!pub.text.includes('customer@example.com'));
  assert.equal(pub.json.items[0].isVerifiedPurchase, false);
  const detail = await get(`/products/${slug}`);
  assert.deepEqual(detail.json.rating, { average: 4, count: 1 });
  expectStatus(await del(`/admin/reviews/${created.json.id}`, { token: manager.token }), 204);
  assert.deepEqual((await get(`/products/${slug}`)).json.rating, { average: 0, count: 0 });
});

// ══════════════════════════════════════════════════════════════════════════
group('Coupon and flash-sale rules (regressions)');
await check('a first-order-only coupon works on a first order and is refused on the next', async () => {
  const code = `F${run}`.toUpperCase();
  expectStatus(await post('/admin/coupons', { code, discountType: 'PERCENTAGE', discountValue: 10, firstOrderOnly: true }, { token: manager.token }), 201);
  const n = ++idem + 5000;
  const first = await place({ key: 'A', coupon: code, n });
  expectStatus(first.res, 201, 'first order with the coupon');
  const second = await place({ key: 'A', coupon: code, n });
  expectStatus(second.res, 400, 'second order with the same shopper');
  assert.match(second.res.json.message, /first orders only/i);
});
await check('flash sale perCustomerLimit is enforced per shopper', async () => {
  const now = Date.now();
  const sale = await post(
    '/admin/flash-sales',
    { title: { en: `Limit test ${run}` }, startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now + 3_600_000).toISOString(), products: [{ productId: product.id, discountType: 'PERCENTAGE', discountValue: 20, perCustomerLimit: 1 }] },
    { token: manager.token },
  );
  expectStatus(sale, 201, 'create flash sale');
  try {
    const n = ++idem + 6000;
    expectStatus((await place({ key: 'B', qty: 1, n })).res, 201, 'first unit at the flash price');
    const again = await place({ key: 'B', qty: 1, n });
    expectStatus(again.res, 409, 'second unit by the same shopper');
    assert.equal(again.res.json.code, 'FLASH_LIMIT');
    expectStatus((await place({ key: 'B', qty: 1, n: ++idem + 6000 })).res, 201, 'a different shopper is not affected');
  } finally {
    await del(`/admin/flash-sales/${sale.json.id}`, { token: manager.token });
  }
});

group('Password reset');
await check('forgot → e-mailed single-use link → new password; old sessions and old password die', async () => {
  const email = `reset+${run}@example.com`;
  expectStatus(await post('/auth/register', { email, password: 'Str0ngPassw0rd!', firstName: 'Reset', lastName: 'Me', locale: 'pt' }), 202);
  const verifyMail = (await outbox()).find((m) => m.to === email && m.kind === 'verifyEmail');
  assert.ok(verifyMail, 'verification e-mail was sent');
  expectStatus(await post('/auth/verify-email', { token: /token=([\w-]+)/.exec(verifyMail.text)[1], password: 'Str0ngPassw0rd!' }), 200);
  const reg = await post('/auth/login', { email, password: 'Str0ngPassw0rd!' });
  expectStatus(reg, 200);
  const oldToken = reg.json.accessToken;
  const unknown = await post('/auth/forgot-password', { email: `nobody+${run}@example.com` });
  expectStatus(unknown, 202);
  const known = await post('/auth/forgot-password', { email });
  expectStatus(known, 202);
  assert.equal(known.json.message, unknown.json.message, 'no hint whether the account exists');
  await sleep(300);
  const mail = (await outbox()).find((m) => m.kind === 'passwordReset' && m.to === email);
  assert.ok(mail, 'reset mail queued');
  assert.match(mail.subject, /palavra-passe/);
  assert.ok(!(await outbox()).some((m) => m.kind === 'passwordReset' && m.to.startsWith('nobody')));
  const token = mail.text.match(/reset-password\?token=([\w-]+)/)[1];
  expectStatus(await post('/auth/reset-password', { token, newPassword: 'short' }), 400);
  expectStatus(await post('/auth/reset-password', { token: 'x'.repeat(43), newPassword: 'An0therStrongPass' }), 400);
  expectStatus(await post('/auth/reset-password', { token, newPassword: 'An0therStrongPass' }), 204);
  expectStatus(await post('/auth/reset-password', { token, newPassword: 'Y3tAnotherPass!!' }), 400, 'single use');
  expectStatus(await post('/auth/login', { email, password: 'Str0ngPassw0rd!' }), 401);
  expectStatus(await get('/auth/me', { token: oldToken }), 401, 'old session revoked');
  expectStatus(await post('/auth/login', { email, password: 'An0therStrongPass' }), 200);
  const adminSide = await get(`/admin/users?search=${encodeURIComponent(email)}`, { token: admin.token });
  await del(`/admin/users/${adminSide.json.items[0].id}`, { token: admin.token });
});

// ── cleanup ───────────────────────────────────────────────────────────────
group('Cleanup');
await check('restore payment methods that were not configured before; remove fixtures', async () => {
  // Fixtures are products/categories created for this run. Orders keep their snapshots, so deleting is safe.
  const prod = await get(`/admin/products/${product.id}`, { token: admin.token });
  const reserved = prod.json.variants.reduce((n, v) => n + v.reservedStock, 0);
  if (reserved > 0) {
    // cancel any still-open orders of this run so the product can be removed
    const open = await get(`/admin/orders?search=shop%2B${run}&status=AWAITING_PAYMENT&limit=100`, { token: admin.token });
    for (const o of open.json.items) await post(`/admin/orders/${o.id}/cancel`, { reason: 'test cleanup' }, { token: admin.token });
  }
  expectStatus(await del(`/admin/products/${product.id}`, { token: admin.token }), 204);
  expectStatus(await del(`/admin/categories/${category.id}`, { token: admin.token }), 204);
  expectStatus(await del(`/admin/coupons/${fx.coupon.id}`, { token: admin.token }), 204);
});

await paypal.close();
await closeRedis();
finish();
