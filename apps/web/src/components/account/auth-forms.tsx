'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { useAuth } from '@/hooks/use-auth';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api-client';

const PASSWORD = z.string().min(10, 'passwordRule').max(128).regex(/^(?=.*[A-Za-z])(?=.*\d).+$/, 'passwordRule');

/** Only same-site paths: stops "/login?next=https://evil.example" open-redirects. */
function safeNext(raw: string | null): string {
  // No control characters or whitespace: browsers strip tabs/newlines, so "/<TAB>/evil.com" would become "//evil.com".
  return raw && /^\/(?![\/\\])[^\s\u0000-\u001f\\]*$/.test(raw) ? raw : '/account';
}

function Shell({ title, intro, children, footer }: { title: string; intro?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="container-shop flex justify-center py-12">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-card sm:p-8">
        <h1 className="text-2xl font-extrabold">{title}</h1>
        {intro && <p className="mt-1 mb-6 text-sm text-muted-foreground">{intro}</p>}
        {children}
        {footer && <div className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">{footer}</div>}
      </div>
    </div>
  );
}

const link = 'font-semibold text-primary hover:underline dark:text-gold-light';

/** "Send the link again" for an unconfirmed address. The API answers 202 whether or not the address exists. */
function ResendLink({ email }: { email: string }) {
  const t = useTranslations('auth');
  const c = useTranslations('common');
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
  if (state === 'sent') return <p role="status" className="text-sm text-success">{t('resendSent')}</p>;
  return (
    <div>
      <Button type="button" variant="outline" size="sm" loading={state === 'busy'} disabled={!email} onClick={async () => {
        setState('busy');
        try {
          await api('/auth/resend-verification', { method: 'POST', body: { email: email.trim() }, noRetry: true });
          setState('sent');
        } catch {
          setState('error');
        }
      }}>{t('resendLink')}</Button>
      {state === 'error' && <p role="alert" className="mt-2 text-sm text-promo">{c('errorGeneric')}</p>}
    </div>
  );
}

export function LoginForm() {
  const t = useTranslations('auth');
  const c = useTranslations('common');
  const router = useRouter();
  const params = useSearchParams();
  const { login } = useAuth();
  const next = safeNext(params.get('next'));
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(z.object({ email: z.string().trim().email('invalidEmail'), password: z.string().min(1, 'required') })),
  });

  return (
    <Shell title={t('loginTitle')} intro={t('loginIntro')} footer={<>{t('noAccount')} <Link href={`/register?next=${encodeURIComponent(next)}`} className={link}>{t('createAccount')}</Link></>}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (v) => {
          setError(null);
          setUnverifiedEmail(null);
          try {
            await login(v.email, v.password);
            router.push(next);
          } catch (e) {
            if (e instanceof ApiError && e.code === 'EMAIL_NOT_VERIFIED') {
              setUnverifiedEmail(v.email);
              setError(t('notVerified'));
              return;
            }
            setError(e instanceof ApiError && e.status === 401 ? t('invalidCredentials') : e instanceof ApiError ? e.message : c('errorGeneric'));
          }
        })}
      >
        <Field label={t('email')} htmlFor="email" error={errors.email && c(errors.email.message as 'required')}><Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} /></Field>
        <Field label={t('password')} htmlFor="password" error={errors.password && c(errors.password.message as 'required')}><Input id="password" type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register('password')} /></Field>
        <div className="text-right text-sm"><Link href="/forgot-password" className={link}>{t('forgot')}</Link></div>
        {error && <p role="alert" className="rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{error}</p>}
        {unverifiedEmail && <ResendLink email={unverifiedEmail} />}
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{t('signIn')}</Button>
      </form>
    </Shell>
  );
}

export function RegisterForm() {
  const t = useTranslations('auth');
  const c = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const { register: signUp } = useAuth();
  const next = safeNext(params.get('next'));
  const [error, setError] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const schema = z.object({
    firstName: z.string().trim().min(1, 'required').max(80),
    lastName: z.string().trim().min(1, 'required').max(80),
    email: z.string().trim().email('invalidEmail'),
    phone: z.string().trim().regex(/^(\+?[0-9][0-9\s\-()]{5,19})?$/, 'invalidPhone').optional(),
    password: PASSWORD,
  });
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const msg = (e?: { message?: string }) => (e?.message ? c(e.message as 'required') : undefined);

  if (pendingEmail) {
    return (
      <Shell title={t('checkInboxTitle')} footer={<Link href={`/login?next=${encodeURIComponent(next)}`} className={link}>{t('signIn')}</Link>}>
        <div className="space-y-4">
          <MailCheck className="size-10 text-gold" aria-hidden />
          <p role="status" className="text-sm text-muted-foreground">{t('checkInboxBody', { email: pendingEmail })}</p>
          <ResendLink email={pendingEmail} />
        </div>
      </Shell>
    );
  }

  return (
    <Shell title={t('registerTitle')} intro={t('registerIntro')} footer={<>{t('haveAccount')} <Link href={`/login?next=${encodeURIComponent(next)}`} className={link}>{t('signIn')}</Link></>}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (v) => {
          setError(null);
          try {
            const user = await signUp({ ...v, phone: v.phone || undefined, locale });
            if (user) router.push(next);
            else setPendingEmail(v.email);
          } catch (e) {
            setError(e instanceof ApiError && e.status === 409 ? t('emailTaken') : e instanceof ApiError ? e.message : c('errorGeneric'));
          }
        })}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('firstName')} htmlFor="fn" error={msg(errors.firstName)}><Input id="fn" autoComplete="given-name" aria-invalid={!!errors.firstName} {...register('firstName')} /></Field>
          <Field label={t('lastName')} htmlFor="ln" error={msg(errors.lastName)}><Input id="ln" autoComplete="family-name" aria-invalid={!!errors.lastName} {...register('lastName')} /></Field>
        </div>
        <Field label={t('email')} htmlFor="em" error={msg(errors.email)}><Input id="em" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} /></Field>
        <Field label={t('phone')} htmlFor="ph" error={msg(errors.phone)}><Input id="ph" type="tel" autoComplete="tel" {...register('phone')} /></Field>
        <Field label={t('password')} htmlFor="pw" error={msg(errors.password)} hint={c('passwordRule')}><Input id="pw" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register('password')} /></Field>
        {error && <p role="alert" className="rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{t('create')}</Button>
      </form>
    </Shell>
  );
}

export function ForgotForm() {
  const t = useTranslations('auth');
  const c = useTranslations('common');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(z.object({ email: z.string().trim().email('invalidEmail') })) });

  return (
    <Shell title={t('forgotTitle')} intro={t('forgotIntro')} footer={<Link href="/login" className={link}>{t('signIn')}</Link>}>
      {sent ? (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 p-3 text-sm text-success"><CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />{t('linkSent')}</p>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit(async (v) => {
            setError(null);
            try {
              await api('/auth/forgot-password', { method: 'POST', body: v });
              setSent(true);
            } catch (e) {
              setError(e instanceof ApiError ? e.message : c('errorGeneric'));
            }
          })}
        >
          <Field label={t('email')} htmlFor="fe" error={errors.email && c(errors.email.message as 'required')}><Input id="fe" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} /></Field>
          {error && <p role="alert" className="text-sm text-promo">{error}</p>}
          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{t('sendLink')}</Button>
        </form>
      )}
    </Shell>
  );
}

export function ResetForm() {
  const t = useTranslations('auth');
  const c = useTranslations('common');
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<'form' | 'done' | 'invalid'>(token.length >= 20 ? 'form' : 'invalid');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(z.object({ newPassword: PASSWORD })) });

  return (
    <Shell title={t('resetTitle')} footer={<Link href="/login" className={link}>{t('signIn')}</Link>}>
      {state === 'done' && <p role="status" className="rounded-lg border border-success/40 bg-success/10 p-3 text-sm text-success">{t('resetDone')}</p>}
      {state === 'invalid' && <p role="alert" className="rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{t('resetInvalid')} <Link href="/forgot-password" className="underline">{t('forgotTitle')}</Link></p>}
      {state === 'form' && (
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit(async (v) => {
            try {
              await api('/auth/reset-password', { method: 'POST', body: { token, newPassword: v.newPassword }, noRetry: true });
              setState('done');
            } catch {
              setState('invalid');
            }
          })}
        >
          <Field label={t('newPassword')} htmlFor="np" error={errors.newPassword && c(errors.newPassword.message as 'required')} hint={c('passwordRule')}><Input id="np" type="password" autoComplete="new-password" aria-invalid={!!errors.newPassword} {...register('newPassword')} /></Field>
          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{t('resetSubmit')}</Button>
        </form>
      )}
    </Shell>
  );
}

export function VerifyEmailView() {
  const t = useTranslations('auth');
  const c = useTranslations('common');
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const { confirmEmail } = useAuth();
  const [password, setPassword] = useState('');
  const [state, setState] = useState<'form' | 'invalid'>(token.length >= 20 ? 'form' : 'invalid');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await confirmEmail(token, password);
      router.replace('/account');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') setError(t('verifyWrongPassword'));
      else if (err instanceof ApiError && err.status === 400) setState('invalid');
      else setError(err instanceof ApiError ? err.message : c('errorGeneric'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title={t('verifyTitle')} intro={state === 'form' ? t('verifyHint') : undefined} footer={<Link href="/login" className={link}>{t('signIn')}</Link>}>
      {state === 'form' ? (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label={t('password')} htmlFor="vp"><Input id="vp" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {error && <p role="alert" className="rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{error}</p>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!password}>{t('verifyConfirm')}</Button>
        </form>
      ) : (
        <div className="space-y-3"><p role="alert" className="rounded-lg border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{t('verifyInvalid')}</p><Link href="/login" className={link}>{t('resendLink')}</Link></div>
      )}
    </Shell>
  );
}
