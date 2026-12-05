import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Where the NestJS API lives from the Next.js server's point of view. The browser never talks to it directly:
// it calls /api/* and /uploads/* on the shop's own origin, which are proxied here (nginx does the same in production).
// That keeps cookies first-party and removes any need for CORS.
const API = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/$/, '');

const isProd = process.env.NODE_ENV === 'production';

// Content-Security-Policy. Next.js hydrates with inline scripts, so script-src needs 'unsafe-inline' (a nonce-based policy would
// force every page to render dynamically). Everything else is locked to this origin; the only third party is PayPal's
// checkout SDK. `unsafe-eval` is allowed in development only (React's debugging tools need it).
const PAYPAL = ['https://www.paypal.com', 'https://www.sandbox.paypal.com'];
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"} ${PAYPAL.join(' ')} https://www.paypalobjects.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:", // product photos, receipts shown as blob: URLs in the backoffice, PayPal logos
  "font-src 'self' data:",
  `connect-src 'self' ${PAYPAL.join(' ')} https://api-m.paypal.com https://api-m.sandbox.paypal.com${isProd ? '' : ' ws: wss:'}`,
  `frame-src ${PAYPAL.join(' ')}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ['upgrade-insecure-requests'] : []),
].join('; ');

const securityHeaders = [
  ...(isProd ? [{ key: 'Content-Security-Policy', value: csp }] : []),
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self), usb=(), interest-cohort=()' },
  // PayPal opens its login in a popup; same-origin-allow-popups keeps window.opener available for it.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@fonehaus/shared'],
  // Docker/VPS builds set NEXT_OUTPUT=standalone (not on Windows: it needs symlink rights).
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Backoffice pages: never cached by browsers or proxies, never indexed.
      { source: '/admin/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    ];
  },
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${API}/api/:path*` },
      { source: '/uploads/:path*', destination: `${API}/uploads/:path*` },
    ];
  },
  experimental: { optimizePackageImports: ['lucide-react'] },
};

export default withNextIntl(config);
