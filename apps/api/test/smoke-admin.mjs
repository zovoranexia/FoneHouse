#!/usr/bin/env node
/**
 * Backoffice API checks: dashboard, sales report, CSV exports and per-permission access.
 * Needs the database seeded and the API running.
 *
 *   SMOKE_ADMIN_PASSWORD=… pnpm --filter @fonehaus/api smoke:admin
 *
 * SMOKE_ADMIN_PASSWORD falls back to SEED_ADMIN_PASSWORD from the repo .env. It creates (and removes) one
 * throw-away role and staff user.
 */
import { API, assert, check, finish, group, run } from './lib.mjs';

const ADMIN = { email: process.env.SMOKE_ADMIN_EMAIL ?? process.env.SEED_ADMIN_EMAIL ?? 'admin@fonehaus.tl', password: process.env.SMOKE_ADMIN_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD };
if (!ADMIN.password) {
  console.error('Set SMOKE_ADMIN_PASSWORD (or SEED_ADMIN_PASSWORD in .env).');
  process.exit(2);
}

async function http(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : undefined; } catch { /* not json */ }
  return { status: res.status, json, text, headers: res.headers };
}
const status = (res, expected, what) => assert.equal(res.status, expected, `${what}: expected ${expected}, got ${res.status} ${res.text.slice(0, 200)}`);
const login = async (email, password) => {
  const res = await http('POST', '/auth/login', { body: { email, password } });
  status(res, 200, `login ${email}`);
  return res.json.accessToken;
};

const admin = await login(ADMIN.email, ADMIN.password);
let roleId;
let userId;

group('Dashboard & reports');
await check('anonymous callers are rejected', async () => {
  for (const p of ['/admin/dashboard', '/admin/reports/sales', '/admin/exports/orders.csv']) status(await http('GET', p), 401, p);
});
await check('dashboard returns KPIs, queues and a 30-day series', async () => {
  const r = await http('GET', '/admin/dashboard', { token: admin });
  status(r, 200, 'dashboard');
  const d = r.json;
  assert.equal(d.series.length, 30);
  for (const k of ['revenueToday', 'revenue30d', 'orders30d', 'averageOrderValue30d', 'newCustomers30d']) assert.equal(typeof d.kpis[k], 'number', k);
  for (const k of ['paymentReview', 'awaitingPayment', 'toFulfil', 'lowStock', 'outOfStock', 'pendingReviews']) assert.equal(typeof d.queues[k], 'number', k);
  assert.ok(Array.isArray(d.topProducts) && Array.isArray(d.recentOrders) && Array.isArray(d.paymentMethodBreakdown));
});
await check('sales report totals equal the sum of its rows', async () => {
  const r = await http('GET', '/admin/reports/sales?groupBy=day', { token: admin });
  status(r, 200, 'sales');
  const sum = r.json.rows.reduce((n, x) => n + x.revenue, 0);
  assert.ok(Math.abs(sum - r.json.totals.revenue) < 0.011, `${sum} vs ${r.json.totals.revenue}`);
  status(await http('GET', '/admin/reports/sales?from=2025-01-01&to=2025-01-31&groupBy=month', { token: admin }), 200, 'month report');
});
await check('invalid report parameters are rejected', async () => {
  status(await http('GET', '/admin/reports/sales?groupBy=year', { token: admin }), 400, 'groupBy');
  status(await http('GET', '/admin/reports/sales?foo=1', { token: admin }), 400, 'unknown param');
});
await check('CSV exports are text/csv attachments starting with a BOM and a header row', async () => {
  for (const [p, head] of [['sales.csv', 'Period,'], ['orders.csv', 'Order,'], ['newsletter.csv', 'E-mail,']]) {
    const r = await http('GET', `/admin/exports/${p}`, { token: admin });
    status(r, 200, p);
    const raw = Buffer.from(await (await fetch(`${API}/admin/exports/${p}`, { headers: { Authorization: `Bearer ${admin}` } })).arrayBuffer());
    assert.deepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${p} lacks the UTF-8 BOM`);
    assert.match(r.headers.get('content-type') ?? '', /^text\/csv/);
    assert.match(r.headers.get('content-disposition') ?? '', /attachment; filename=/);
    assert.ok(r.text.startsWith(head), `${p} starts with ${JSON.stringify(r.text.slice(0, 20))}`);
  }
});
await check('exports are written to the audit log', async () => {
  const r = await http('GET', '/admin/audit-logs?action=export.sales&limit=5', { token: admin });
  status(r, 200, 'audit');
  assert.ok(r.json.items.length > 0);
});
await check('newsletter list accepts the active filter', async () => {
  status(await http('GET', '/admin/newsletter?active=true', { token: admin }), 200, 'active=true');
  status(await http('GET', '/admin/newsletter?active=maybe', { token: admin }), 400, 'active=maybe');
});

group('Per-permission access');
const email = `qa-viewer-${run}@fonehaus.test`;
const password = `Qa-${run}-Passw0rd!`;
try {
  await check('a custom role with two permissions can be created', async () => {
    const r = await http('POST', '/admin/roles', { token: admin, body: { name: `QA viewer ${run}`, permissions: ['dashboard:view', 'orders:read'] } });
    status(r, 201, 'create role');
    roleId = r.json.id;
  });
  await check('a staff user can be created on that role', async () => {
    const r = await http('POST', '/admin/users', { token: admin, body: { email, password, firstName: 'QA', lastName: 'Viewer', roleId } });
    status(r, 201, 'create user');
    userId = r.json.id;
  });
  if (roleId && userId) {
    const t = await login(email, password);
    await check('the viewer can open the dashboard and the order list', async () => {
      status(await http('GET', '/admin/dashboard', { token: t }), 200, 'dashboard');
      status(await http('GET', '/admin/orders', { token: t }), 200, 'orders');
    });
    await check('the viewer is refused everything else', async () => {
      for (const p of ['/admin/products', '/admin/reports/sales', '/admin/exports/orders.csv', '/admin/exports/newsletter.csv', '/admin/roles', '/admin/users', '/admin/audit-logs', '/admin/settings', '/admin/payment-methods', '/admin/inventory/variants']) status(await http('GET', p, { token: t }), 403, p);
    });
  }
} finally {
  if (userId) await http('DELETE', `/admin/users/${userId}`, { token: admin });
  if (roleId) await http('DELETE', `/admin/roles/${roleId}`, { token: admin });
}

finish();
