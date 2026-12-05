import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { isLocale, type Locale } from '@fonehaus/shared';
import nodemailer, { type Transporter } from 'nodemailer';
import { AppConfig } from '../config/app-config';
import { RedisService } from '../redis/redis.service';
import { renderEmail, type EmailKind, type EmailVars } from './email-templates';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;

  constructor(
    private readonly config: AppConfig,
    private readonly redis: RedisService,
  ) {
    this.transporter = config.smtp.host
      ? nodemailer.createTransport({
          host: config.smtp.host,
          port: config.smtp.port,
          secure: config.smtp.port === 465,
          auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.password } : undefined,
        })
      : null;
    if (!this.transporter) this.logger.warn('SMTP_HOST is not set — e-mails are written to the log instead of being sent');
  }

  /**
   * Fire-and-forget: a mail failure must never fail or roll back the order action that triggered it.
   * Returns once the attempt has finished (callers normally do not await it).
   */
  async send(to: string, kind: EmailKind, locale: string, vars: EmailVars): Promise<void> {
    const lang: Locale = isLocale(locale) ? locale : 'en';
    const { subject, html, text } = renderEmail(kind, lang, vars);
    try {
      if (!this.transporter) {
        this.logger.log(`[mail:${kind}] to=${to} subject="${subject}"`);
        // Development convenience (never in production): keep the last messages in Redis so tests and developers can read
        // them, e.g. to follow a password-reset link without an SMTP server.
        if (!this.config.isProd) {
          await this.redis.client.lpush('dev:outbox', JSON.stringify({ to, kind, locale: lang, subject, text, at: new Date().toISOString() })).catch(() => undefined);
          await this.redis.client.ltrim('dev:outbox', 0, 99).catch(() => undefined);
          await this.redis.client.expire('dev:outbox', 3600).catch(() => undefined);
        }
        return;
      }
      await this.transporter.sendMail({ from: this.config.smtp.from, to, subject, text, html });
    } catch (error) {
      this.logger.error(`Could not send "${kind}" e-mail to ${to}: ${(error as Error).message}`);
    }
  }

  /** Convenience for call sites that do not wait for delivery. */
  queue(to: string, kind: EmailKind, locale: string, vars: EmailVars): void {
    void this.send(to, kind, locale, vars);
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
