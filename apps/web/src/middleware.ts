import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  // Everything except the API proxy, uploads, the backoffice (own routing), Next internals and static files.
  matcher: ['/((?!api|uploads|admin|healthz|_next|_vercel|seed|brand/|.*\\..*).*)'],
};
