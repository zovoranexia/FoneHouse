import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import '../globals.css';

const inter = Inter({ subsets: ['latin', 'latin-ext'], variable: '--font-inter', display: 'swap' });

// The backoffice is staff-only, English-only and must never be indexed.
export const metadata: Metadata = {
  title: { default: 'Backoffice | FoneHaus', template: '%s | FoneHaus Backoffice' },
  robots: { index: false, follow: false, nocache: true },
  icons: { icon: [{ url: '/brand/icon-32.png', sizes: '32x32' }, { url: '/brand/icon-192.png', sizes: '192x192' }], apple: '/brand/icon-180.png' },
};

export const viewport: Viewport = { themeColor: '#2127b0' };
export const dynamic = 'force-dynamic';

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable}`}>
      <body className="min-h-dvh">
        <Providers locale="en">{children}</Providers>
      </body>
    </html>
  );
}
