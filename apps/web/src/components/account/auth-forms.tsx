'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, CheckCircle2, Eye, EyeOff, Heart, KeyRound, Lock, Mail, MailCheck, PackageSearch, Phone, UserPlus, UserRound, Zap, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { useAuth } from '@/hooks/use-auth';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const PASSWORD = z.string().min(10, 'passwordRule').max(128).regex(/^(?=.*[A-Za-z])(?=.*\d).+$/, 'passwordRule');

/** Only same-site paths: stops "/login?next=https://evil.example" open-redirects. */
function safeNext(raw: string | null): string {
  // No control characters or whitespace: browsers strip tabs/newlines, so "/<TAB>/evil.com" would become "//evil.com".
  return raw && /^\/(?![\/\\])[^\s\u0000-\u001f\\]*$/.test(raw) ? raw : '/account';
}

/**
 * Two-panel layout shared by every sign-in screen: a navy brand panel (desktop) beside the form. The forms keep their own markup;
 * this only supplies the frame, the heading and the "other action" footer.
 */
function Shell({ title, intro, children, footer, Icon = UserRound }: { title: string; intro?: string; children: ReactNode; footer?: ReactNode; Icon?: LucideIcon }) {
  const t = useTranslations('auth');
  const benefits = [
    { Icon: PackageSearch, text: t('benefit1') },
    { Icon: Heart, text: t('benefit2') },
    { Icon: Zap, text: t('benefit3') },
  ];
  return (
    <div className="container-shop py-8 sm:py-12 lg:py-16">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-[2rem] border border-border bg-card shadow-[0_30px_70px_-30px_rgb(33_39_176/0.4)] lg:grid-cols-[0.95fr_1.05fr]">
        <aside className="relative hidden overflow-hidden bg-[linear-gradient(140deg,#080c3d,#1d2399)] p-10 text-white lg:flex lg:flex-col lg:justify-center">
          <span aria-hidden className="pointer-events-none absolute -left-20 -top-20 size-72 rounded-full bg-white/10 blur-3xl" />
          <span aria-hidden className="pointer-events-none absolute -bottom-24 -right-16 size-80 rounded-full bg-[#6b73ff]/30 blur-3xl" />
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/fonehaus-logo.png" alt="FoneHaus" width={56} height={56} className="h-14 w-auto rounded-xl ring-1 ring-white/25" />
            <h2 className="mt-8 text-3xl font-extrabold leading-tight tracking-tight">{t('panelTitle')}</h2>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/75">{t('panelText')}</p>
            <ul className="mt-7 space-y-3.5">
              {benefits.map(({ Icon: B, text }) => (
                <li key={text} className="flex items-center gap-3 text-sm font-medium">
                  <span className="flex size-9 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20"><B className="size-4" aria-hidden /></span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
          {/* soft concentric rings: the same motif as the studio hero pictures, in plain brand blue */}
          <span aria-hidden className="pointer-events-none absolute -bottom-40 -right-40 size-[28rem] rounded-full border border-white/10" />
          <span aria-hidden className="pointer-events-none absolute -bottom-28 -right-28 size-[22rem] rounded-full border border-white/10 bg-white/[0.04]" />
          <span aria-hidden className="pointer-events-none absolute -bottom-16 -right-16 size-[16rem] rounded-full border border-white/15 bg-white/[0.06]" />
        </aside>

        <div className="p-7 sm:p-10 lg:p-12">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:text-gold-light">
            <Icon className="size-5" aria-hidden />
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight">{title}</h1>
          {intro && <p className="mt-2 text-sm text-muted-foreground">{intro}</p>}
          <div className={cn(intro ? 'mt-7' : 'mt-6')}>{children}</div>
          {footer && <div className="mt-7 border-t border-border pt-5 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

const link = 'font-semibold text-primary hover:underline dark:text-gold-light';
const fieldIcon = 'pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-primary/70 dark:text-gold-light';
const submitClass = 'h-12 w-full text-base';

/** Text input with a leading icon. */
const IconInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { icon: LucideIcon }>(function IconInput({ icon: Icon, className, ...props }, ref) {
  return (
    <div className="relative">
      <Icon className={fieldIcon} aria-hidden />
      <Input ref={ref} className={cn('h-12 pl-11', className)} {...props} />
    </div>
  );
});

/** Password input with a lock icon and a show / hide toggle. */
const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function PasswordInput({ className, ...props }, ref) {
  const t = useTranslations('auth');
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Lock className={fieldIcon} aria-hidden />
      <Input ref={ref} type={show ? 'text' : 'password'} className={cn('h-12 pl-11 pr-12', className)} {...props} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? t('hidePassword') : t('showPassword')} aria-pressed={show} className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground">
        {show ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
      </button>
    </div>
  );
});

function Alert({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-xl border border-promo/40 bg-promo/10 p-3 text-sm text-promo">{children}</p>;
}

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
    <Shell Icon={UserRound} title={t('loginTitle')} intro={t('loginIntro')} footer={<>{t('noAccount')} <Link href={`/register?next=${encodeURIComponent(next)}`} className={link}>{t('createAccount')}</Link></>}>
      <form
        noValidate
        className="space-y-5"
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
        <Field label={t('email')} htmlFor="email" error={errors.email && c(errors.email.message as 'required')}><IconInput icon={Mail} id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} /></Field>
        <Field label={t('password')} htmlFor="password" error={errors.password && c(errors.password.message as 'required')}><PasswordInput id="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register('password')} /></Field>
        <div className="-mt-1 text-right text-sm"><Link href="/forgot-password" className={link}>{t('forgot')}</Link></div>
        {error && <Alert>{error}</Alert>}
        {unverifiedEmail && <ResendLink email={unverifiedEmail} />}
        <Button type="submit" size="lg" className={submitClass} loading={isSubmitting}>{t('signIn')}<ArrowRight aria-hidden /></Button>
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
      <Shell Icon={MailCheck} title={t('checkInboxTitle')} footer={<Link href={`/login?next=${encodeURIComponent(next)}`} className={link}>{t('signIn')}</Link>}>
        <div className="space-y-4">
          <p role="status" className="text-sm leading-relaxed text-muted-foreground">{t('checkInboxBody', { email: pendingEmail })}</p>
          <ResendLink email={pendingEmail} />
        </div>
      </Shell>
    );
  }

  return (
    <Shell Icon={UserPlus} title={t('registerTitle')} intro={t('registerIntro')} footer={<>{t('haveAccount')} <Link href={`/login?next=${encodeURIComponent(next)}`} className={link}>{t('signIn')}</Link></>}>
      <form
        noValidate
        className="space-y-5"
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
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('firstName')} htmlFor="fn" error={msg(errors.firstName)}><IconInput icon={UserRound} id="fn" autoComplete="given-name" aria-invalid={!!errors.firstName} {...register('firstName')} /></Field>
          <Field label={t('lastName')} htmlFor="ln" error={msg(errors.lastName)}><IconInput icon={UserRound} id="ln" autoComplete="family-name" aria-invalid={!!errors.lastName} {...register('lastName')} /></Field>
        </div>
        <Field label={t('email')} htmlFor="em" error={msg(errors.email)}><IconInput icon={Mail} id="em" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} /></Field>
        <Field label={t('phone')} htmlFor="ph" error={msg(errors.phone)}><IconInput icon={Phone} id="ph" type="tel" autoComplete="tel" {...register('phone')} /></Field>
        <Field label={t('password')} htmlFor="pw" error={msg(errors.password)} hint={c('passwordRule')}><PasswordInput id="pw" autoComplete="new-password" aria-invalid={!!errors.password} {...register('password')} /></Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" size="lg" className={submitClass} loading={isSubmitting}>{t('create')}<ArrowRight aria-hidden /></Button>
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
    <Shell Icon={KeyRound} title={t('forgotTitle')} intro={t('forgotIntro')} footer={<Link href="/login" className={link}>{t('signIn')}</Link>}>
      {sent ? (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-success/40 bg-success/10 p-3 text-sm text-success"><CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />{t('linkSent')}</p>
      ) : (
        <form
          noValidate
          className="space-y-5"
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
          <Field label={t('email')} htmlFor="fe" error={errors.email && c(errors.email.message as 'required')}><IconInput icon={Mail} id="fe" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} /></Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" className={submitClass} loading={isSubmitting}>{t('sendLink')}<ArrowRight aria-hidden /></Button>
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
    <Shell Icon={KeyRound} title={t('resetTitle')} footer={<Link href="/login" className={link}>{t('signIn')}</Link>}>
      {state === 'done' && <p role="status" className="rounded-xl border border-success/40 bg-success/10 p-3 text-sm text-success">{t('resetDone')}</p>}
      {state === 'invalid' && <Alert>{t('resetInvalid')} <Link href="/forgot-password" className="underline">{t('forgotTitle')}</Link></Alert>}
      {state === 'form' && (
        <form
          noValidate
          className="space-y-5"
          onSubmit={handleSubmit(async (v) => {
            try {
              await api('/auth/reset-password', { method: 'POST', body: { token, newPassword: v.newPassword }, noRetry: true });
              setState('done');
            } catch {
              setState('invalid');
            }
          })}
        >
          <Field label={t('newPassword')} htmlFor="np" error={errors.newPassword && c(errors.newPassword.message as 'required')} hint={c('passwordRule')}><PasswordInput id="np" autoComplete="new-password" aria-invalid={!!errors.newPassword} {...register('newPassword')} /></Field>
          <Button type="submit" size="lg" className={submitClass} loading={isSubmitting}>{t('resetSubmit')}<ArrowRight aria-hidden /></Button>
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
    <Shell Icon={MailCheck} title={t('verifyTitle')} intro={state === 'form' ? t('verifyHint') : undefined} footer={<Link href="/login" className={link}>{t('signIn')}</Link>}>
      {state === 'form' ? (
        <form onSubmit={submit} className="space-y-5" noValidate>
          <Field label={t('password')} htmlFor="vp"><PasswordInput id="vp" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" className={submitClass} loading={busy} disabled={!password}>{t('verifyConfirm')}<ArrowRight aria-hidden /></Button>
        </form>
      ) : (
        <div className="space-y-3"><Alert>{t('verifyInvalid')}</Alert><Link href="/login" className={link}>{t('resendLink')}</Link></div>
      )}
    </Shell>
  );
}
