// Shared helpers for the end-to-end suites (smoke-commerce.mjs). Plain Node, no dependencies except ioredis.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

export { assert };

try {
  process.loadEnvFile(fileURLToPath(new URL('../../../.env', import.meta.url)));
} catch {
  /* rely on the environment */
}

// SMOKE_API_URL, not API_URL: the repo .env already uses API_URL for the server's own base address (without /api).
export const API = process.env.SMOKE_API_URL ?? 'http://localhost:4000/api';
export const ORIGIN = API.replace(/\/api$/, '');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const run = Date.now().toString(36);
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// ── harness ───────────────────────────────────────────────────────────────
const results = [];
export const group = (name) => console.log(`\n${name}`);
export async function check(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`  ✔ ${name}`);
  } catch (error) {
    results.push(false);
    console.log(`  ✖ ${name}\n      ${String(error.message).split('\n').join('\n      ')}`);
  }
}
export function finish() {
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed${failed ? `, ${failed} FAILED` : ''}`);
  process.exit(failed ? 1 : 0);
}

// ── cookies ───────────────────────────────────────────────────────────────
export class Jar {
  cookies = new Map();
  absorb(res) {
    for (const raw of res.headers.getSetCookie?.() ?? []) {
      const [pair, ...attrs] = raw.split(';');
      const [name, ...v] = pair.split('=');
      const value = v.join('=');
      const expired = attrs.some((a) => /^\s*max-age=0/i.test(a)) || attrs.some((a) => /^\s*expires=.*1970/i.test(a));
      if (expired || value === '') this.cookies.delete(name.trim());
      else this.cookies.set(name.trim(), value);
    }
  }
  header() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  has(name) {
    return this.cookies.has(name);
  }
}

// ── http ──────────────────────────────────────────────────────────────────
export async function http(method, path, { token, body, headers = {}, form, jar, raw = false } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (jar?.header()) h.Cookie = jar.header();
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  }
  const res = await fetch(`${API}${path}`, { method, headers: h, body: payload });
  jar?.absorb(res);
  if (raw) return { status: res.status, headers: res.headers, buffer: Buffer.from(await res.arrayBuffer()) };
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: res.status, json, text, headers: res.headers, setCookie: res.headers.getSetCookie?.() ?? [] };
}
export const get = (p, o) => http('GET', p, o);
export const post = (p, body, o) => http('POST', p, { ...o, body });
export const put = (p, body, o) => http('PUT', p, { ...o, body });
export const patch = (p, body, o) => http('PATCH', p, { ...o, body });
export const del = (p, o) => http('DELETE', p, o);
export const expectStatus = (res, status, what = '') => assert.equal(res.status, status, `${what} expected ${status}, got ${res.status}: ${(res.text ?? '').slice(0, 400)}`);

export async function login(email, password) {
  const res = await post('/auth/login', { email, password });
  expectStatus(res, 200, `login ${email}`);
  return { token: res.json.accessToken, user: res.json.user };
}

export function pngForm(fields = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  form.set('file', new Blob([PNG], { type: 'image/png' }), 'receipt.png');
  return form;
}

// ── redis (local runs only) ───────────────────────────────────────────────
let redisClient;
export async function redis() {
  if (!redisClient) {
    const { default: Redis } = await import('ioredis');
    redisClient = new Redis(process.env.REDIS_URL);
  }
  return redisClient;
}
export async function closeRedis() {
  await redisClient?.quit();
}
/** Local runs: clear rate-limit counters so repeated runs do not trip them. Never against a remote API. */
export async function resetRateLimits() {
  if (!new URL(API).hostname.match(/^(localhost|127\.0\.0\.1)$/) || !process.env.REDIS_URL) return;
  const r = await redis();
  const keys = await r.keys('rl:*');
  if (keys.length) await r.del(...keys);
}
