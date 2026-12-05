#!/usr/bin/env node
/**
 * E-mail confirmation and account housekeeping. Needs the database seeded, Redis and the API running
 * (development mode: the mailer keeps messages in Redis `dev:outbox`).
 *
 *   SMOKE_ADMIN_PASSWORD=… pnpm --filter @fonehaus/api smoke:accounts
 *
 * SMOKE_ADMIN_PASSWORD falls back to SEED_ADMIN_PASSWORD from the repo .env. It creates throw-away customers and removes them.
 * Registration is limited to 5 per hour per IP; the suite clears the rate-limit counters first (localhost APIs only).
 */
import { createRequire } from 'node:module';
import { API, assert, check, finish, group, run } from './lib.mjs';

const require = createRequire(import.meta.url);
const { default: Redis } = await import('ioredis');
const { PrismaClient } = require('@prisma/client');

const ADMIN = { email: process.env.SMOKE_ADMIN_EMAIL ?? process.env.SEED_ADMIN_EMAIL ?? 'admin@fonehaus.tl', password: process.env.SMOKE_ADMIN_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD };
if (!ADMIN.password) {
  console.error('Set SMOKE_ADMIN_PASSWORD (or SEED_ADMIN_PASSWORD in .env).');
  process.exit(2);
}

const redis = new Redis(process.env.REDIS_URL);
const prisma = new PrismaClient();
const local = !!new URL(API).hostname.match(/^(localhost|127\.0\.0\.1)$/);
const clearLimits = async () => {
  if (!local) return;
  const keys = await redis.keys('rl:*');
  if (keys.length) await redis.del(...keys);
};
await clearLimits();

async function http(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : undefined; } catch { /* not json */ }
  return { status: res.status, json, text, cookie: res.headers.getSetCookie?.().find((c) => c.startsWith('fonehaus_rt=')) };
}
const status = (res, expected, what) => assert.equal(res.status, expected, `${what}: expected ${expected}, got ${res.status} ${res.text.slice(0, 200)}`);

const mails = async (email, kind) => (await redis.lrange('dev:outbox', 0, 99)).map((s) => JSON.parse(s)).filter((m) => m.to === email && m.kind === kind);
const tokenOf = (mail) => /token=([\w-]+)/.exec(mail.text)?.[1];
const PASSWORD = 'Str0ngPassw0rd!';
const created = [];

const adminLogin = await http('POST', '/auth/login', { body: { email: ADMIN.email, password: ADMIN.password } });
status(adminLogin, 200, 'admin login');
const admin = adminLogin.json.accessToken;

try {
  group('E-mail confirmation');
  const email = `verify+${run}@example.com`;
  created.push(email);
  let firstToken;
  let secondToken;
  await check('registering returns 202, no session, and mails a link', async () => {
    const r = await http('POST', '/auth/register', { body: { email, password: PASSWORD, firstName: 'Verify', lastName: 'Me', locale: 'tet' } });
    status(r, 202, 'register');
    assert.equal(r.json.pendingVerification, true);
    assert.equal(r.cookie, undefined, 'no refresh cookie');
    assert.equal(r.json.accessToken, undefined, 'no access token');
    const sent = await mails(email, 'verifyEmail');
    assert.equal(sent.length, 1);
    assert.match(sent[0].subject, /emaíl/i, 'sent in Tetun');
    firstToken = tokenOf(sent[0]);
    assert.ok(firstToken && firstToken.length >= 20);
  });
  await check('signing in before confirming is refused with a clear code', async () => {
    const r = await http('POST', '/auth/login', { body: { email, password: PASSWORD } });
    status(r, 403, 'login');
    assert.equal(r.json.code, 'EMAIL_NOT_VERIFIED');
    const wrong = await http('POST', '/auth/login', { body: { email, password: 'Wr0ngPassword!!' } });
    status(wrong, 401, 'wrong password stays a plain 401 (no hint without the password)');
  });
  await check('an unconfirmed account cannot use password reset', async () => {
    status(await http('POST', '/auth/forgot-password', { body: { email } }), 202, 'forgot');
    assert.equal((await mails(email, 'passwordReset')).length, 0);
  });
  await check('resend answers the same for known and unknown addresses, and mails only the unconfirmed one', async () => {
    const known = await http('POST', '/auth/resend-verification', { body: { email } });
    const unknown = await http('POST', '/auth/resend-verification', { body: { email: `nobody+${run}@example.com` } });
    status(known, 202, 'resend known');
    status(unknown, 202, 'resend unknown');
    assert.equal(known.json.message, unknown.json.message);
    const sent = await mails(email, 'verifyEmail');
    assert.equal(sent.length, 2);
    secondToken = tokenOf(sent[0]);
    assert.notEqual(secondToken, firstToken);
    assert.equal((await mails(`nobody+${run}@example.com`, 'verifyEmail')).length, 0);
  });
  await check('invalid, malformed and unknown tokens are rejected', async () => {
    status(await http('POST', '/auth/verify-email', { body: { token: 'x'.repeat(43), password: PASSWORD } }), 400, 'unknown token');
    status(await http('POST', '/auth/verify-email', { body: { token: 'short', password: PASSWORD } }), 400, 'too short');
    status(await http('POST', '/auth/verify-email', { body: {} }), 400, 'missing');
    status(await http('POST', '/auth/verify-email', { body: { token: secondToken } }), 400, 'a password is required');
  });
  await check('only the newest link works, and it needs the registration password', async () => {
    const stale = await http('POST', '/auth/verify-email', { body: { token: firstToken, password: PASSWORD } });
    status(stale, 400, 'older link');
    const wrong = await http('POST', '/auth/verify-email', { body: { token: secondToken, password: 'Wr0ngPassword!!' } });
    status(wrong, 400, 'wrong password');
    assert.equal(wrong.json.code, 'WRONG_PASSWORD');
    assert.equal((await prisma.user.findUnique({ where: { email }, select: { status: true } })).status, 'PENDING_VERIFICATION', 'still unconfirmed');
  });
  await check('the link confirms the address once, activates the account, signs in, and cannot be replayed', async () => {
    const r = await http('POST', '/auth/verify-email', { body: { token: secondToken, password: PASSWORD } });
    status(r, 200, 'verify');
    assert.ok(r.json.accessToken && r.cookie, 'a session is issued');
    status(await http('POST', '/auth/verify-email', { body: { token: secondToken, password: PASSWORD } }), 400, 'replay');
    const row = await prisma.user.findUnique({ where: { email }, select: { status: true, emailVerifiedAt: true } });
    assert.equal(row.status, 'ACTIVE');
    assert.ok(row.emailVerifiedAt);
  });
  await check('after confirming, sign-in works and registering the address again is a conflict', async () => {
    const r = await http('POST', '/auth/login', { body: { email, password: PASSWORD } });
    status(r, 200, 'login');
    assert.ok(r.cookie);
    status(await http('POST', '/auth/register', { body: { email, password: PASSWORD, firstName: 'Verify', lastName: 'Me' } }), 409, 'duplicate');
  });

  group('Retrying an unconfirmed registration');
  const retry = `retry+${run}@example.com`;
  created.push(retry);
  await check('registering again replaces the unconfirmed password and sends a fresh link', async () => {
    status(await http('POST', '/auth/register', { body: { email: retry, password: PASSWORD, firstName: 'Old', lastName: 'Owner' } }), 202, 'first');
    status(await http('POST', '/auth/register', { body: { email: retry, password: 'An0therStrongPass', firstName: 'Real', lastName: 'Owner' } }), 202, 'second');
    const sent = await mails(retry, 'verifyEmail');
    assert.equal(sent.length, 2);
    status(await http('POST', '/auth/verify-email', { body: { token: tokenOf(sent[1]), password: 'An0therStrongPass' } }), 400, 'the first registration link is retired');
    status(await http('POST', '/auth/verify-email', { body: { token: tokenOf(sent[0]), password: PASSWORD } }), 400, 'the replaced password no longer confirms');
    status(await http('POST', '/auth/verify-email', { body: { token: tokenOf(sent[0]), password: 'An0therStrongPass' } }), 200, 'newest link with the new password');
    status(await http('POST', '/auth/login', { body: { email: retry, password: PASSWORD } }), 401, 'the pre-registered password is gone');
    const ok = await http('POST', '/auth/login', { body: { email: retry, password: 'An0therStrongPass' } });
    status(ok, 200, 'new password works');
    assert.equal(ok.json.user.firstName, 'Real');
  });

  group('Administrators');
  const manual = `manual+${run}@example.com`;
  created.push(manual);
  await check('an admin can activate an unconfirmed account, which also marks the address confirmed', async () => {
    status(await http('POST', '/auth/register', { body: { email: manual, password: PASSWORD, firstName: 'Manual', lastName: 'Verify' } }), 202, 'register');
    const row = await prisma.user.findUnique({ where: { email: manual }, select: { id: true, status: true } });
    assert.equal(row.status, 'PENDING_VERIFICATION');
    const r = await http('PATCH', `/admin/users/${row.id}`, { token: admin, body: { status: 'ACTIVE' } });
    status(r, 200, 'activate');
    assert.equal(r.json.status, 'ACTIVE');
    assert.ok(r.json.emailVerifiedAt, 'emailVerifiedAt set');
    status(await http('POST', '/auth/login', { body: { email: manual, password: PASSWORD } }), 200, 'can sign in');
  });

  group('Housekeeping');
  await check('cleanup removes long-expired refresh tokens and stale unconfirmed accounts, and nothing else', async () => {
    await clearLimits(); // registration is capped at 5 per hour per IP and this suite registers more than that
    const stale = `stale+${run}@example.com`;
    const fresh = `fresh+${run}@example.com`;
    created.push(stale, fresh);
    status(await http('POST', '/auth/register', { body: { email: stale, password: PASSWORD, firstName: 'Stale', lastName: 'Account' } }), 202, 'stale');
    status(await http('POST', '/auth/register', { body: { email: fresh, password: PASSWORD, firstName: 'Fresh', lastName: 'Account' } }), 202, 'fresh');
    await prisma.user.update({ where: { email: stale }, data: { createdAt: new Date(Date.now() - 31 * 86_400_000) } });

    const holder = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    const old = await prisma.refreshToken.create({ data: { userId: holder.id, familyId: crypto.randomUUID(), tokenHash: `smoke-old-${run}`, expiresAt: new Date(Date.now() - 3 * 86_400_000) } });
    const recent = await prisma.refreshToken.create({ data: { userId: holder.id, familyId: crypto.randomUUID(), tokenHash: `smoke-recent-${run}`, expiresAt: new Date(Date.now() - 3_600_000) } });
    const live = await prisma.refreshToken.create({ data: { userId: holder.id, familyId: crypto.randomUUID(), tokenHash: `smoke-live-${run}`, expiresAt: new Date(Date.now() + 86_400_000) } });

    status(await http('POST', '/admin/users/maintenance/cleanup'), 401, 'needs a token');
    const r = await http('POST', '/admin/users/maintenance/cleanup', { token: admin });
    status(r, 200, 'cleanup');
    assert.ok(r.json.refreshTokens >= 1 && r.json.unverifiedAccounts >= 1, JSON.stringify(r.json));

    assert.equal(await prisma.refreshToken.findUnique({ where: { id: old.id } }), null, 'expired token removed');
    assert.ok(await prisma.refreshToken.findUnique({ where: { id: recent.id } }), 'token expired less than a day ago is kept');
    assert.ok(await prisma.refreshToken.findUnique({ where: { id: live.id } }), 'live token is kept');
    assert.equal(await prisma.user.findUnique({ where: { email: stale } }), null, 'stale unconfirmed account removed');
    assert.ok(await prisma.user.findUnique({ where: { email: fresh } }), 'recent unconfirmed account kept');
    assert.ok(await prisma.user.findUnique({ where: { email } }), 'confirmed account untouched');
    await prisma.refreshToken.deleteMany({ where: { tokenHash: { startsWith: `smoke-` } } });
  });
  await check('a user with the wrong permission cannot run the cleanup', async () => {
    const role = await http('POST', '/admin/roles', { token: admin, body: { name: `Accounts QA ${run}`, permissions: ['users:read'] } });
    status(role, 201, 'role');
    const staff = `qa-accounts+${run}@fonehaus.test`;
    const u = await http('POST', '/admin/users', { token: admin, body: { email: staff, password: PASSWORD, firstName: 'QA', lastName: 'Staff', roleId: role.json.id } });
    status(u, 201, 'user');
    const t = (await http('POST', '/auth/login', { body: { email: staff, password: PASSWORD } })).json.accessToken;
    status(await http('POST', '/admin/users/maintenance/cleanup', { token: t }), 403, 'cleanup');
    await http('DELETE', `/admin/users/${u.json.id}`, { token: admin });
    await http('DELETE', `/admin/roles/${role.json.id}`, { token: admin });
  });
} finally {
  await prisma.user.deleteMany({ where: { email: { in: created } } }).catch(() => undefined);
  await prisma.$disconnect();
  await redis.quit();
}

finish();
