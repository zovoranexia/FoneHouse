'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { useAuth } from '@/hooks/use-auth';
import { ApiError } from '@/lib/api-client';

/** Only same-site /admin paths — blocks "?next=https://evil.example" open redirects. */
function safeNext(raw: string | null): string {
  return raw && /^\/admin(?:[\/?#][^\s\u0000-\u001f\\]*)?$/.test(raw) ? raw : '/admin';
}

export function AdminLoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { login, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await login(email.trim(), password);
      if (!user.isStaff) {
        await logout();
        setError('This account does not have backoffice access.');
        return;
      }
      router.replace(safeNext(params.get('next')));
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? 'Invalid email or password.' : err instanceof ApiError && err.status === 429 ? 'Too many attempts. Please wait a few minutes.' : err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-7 shadow-card">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/fonehaus-logo.png" alt="FoneHaus" width={64} height={64} className="h-16 w-auto rounded-md" />
          <div>
            <h1 className="text-xl font-extrabold">FoneHaus Backoffice</h1>
            <p className="mt-1 text-sm text-muted-foreground">Staff sign-in</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Email" htmlFor="admin-email">
            <Input id="admin-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Password" htmlFor="admin-password">
            <Input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!email || !password}>
            Sign in
          </Button>
        </form>
      </div>
    </div>
  );
}
