'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { useEffect, useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { restoreSession, setApiLocale } from '@/lib/api-client';

export function Providers({ locale, children }: { locale: string; children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 30_000 } },
      }),
  );

  setApiLocale(locale);

  useEffect(() => {
    void restoreSession();
  }, []);

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
      <QueryClientProvider client={client}>
        {children}
        <Toaster position="bottom-right" theme="system" toastOptions={{ classNames: { toast: '!bg-card !text-foreground !border-border' } }} />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
