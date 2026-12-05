import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import type { Order, PaymentMethodConfig } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AppConfig } from '../../config/app-config';
import { RedisService } from '../../redis/redis.service';
import { PaymentConfigService } from './payment-config.service';

export interface PayPalCredentials {
  clientId: string;
  clientSecret: string;
  webhookId: string | undefined;
  environment: 'SANDBOX' | 'LIVE';
  currency: string;
  brandName: string;
}

export interface PayPalCapture {
  id: string;
  status: string;
  amount: { currency_code: string; value: string } | undefined;
  customId: string | undefined;
}

/** Thin PayPal REST v2 client (Orders: create + capture; Notifications: verify webhook signature). */
@Injectable()
export class PayPalService {
  private readonly logger = new Logger(PayPalService.name);

  constructor(
    private readonly config: AppConfig,
    private readonly redis: RedisService,
    private readonly paymentConfig: PaymentConfigService,
  ) {}

  credentials(row: PaymentMethodConfig): PayPalCredentials {
    const cfg = (row.config ?? {}) as { clientId?: string; currency?: string; brandName?: string };
    const secrets = this.paymentConfig.secretsOf(row);
    return {
      clientId: (cfg.clientId && !/REPLACE-IN-ADMIN/i.test(cfg.clientId) ? cfg.clientId : this.config.paypalEnv.clientId) ?? '',
      clientSecret: secrets.clientSecret ?? '',
      webhookId: secrets.webhookId,
      environment: row.environment,
      currency: cfg.currency ?? 'USD',
      brandName: cfg.brandName ?? 'FoneHaus',
    };
  }

  private baseUrl(env: 'SANDBOX' | 'LIVE'): string {
    return this.config.paypalApiBaseOverride ?? (env === 'LIVE' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');
  }

  private async request<T>(creds: PayPalCredentials, method: 'GET' | 'POST', path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<{ status: number; data: T }> {
    const token = await this.accessToken(creds);
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl(creds.environment)}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', ...extraHeaders },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      this.logger.error(`PayPal ${method} ${path} failed: ${(error as Error).message}`);
      throw new BadGatewayException('Could not reach PayPal. Please try again in a moment.');
    }
    const text = await res.text();
    let data: unknown = undefined;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      /* non-JSON error page */
    }
    return { status: res.status, data: data as T };
  }

  private async accessToken(creds: PayPalCredentials): Promise<string> {
    const cacheKey = `paypal:token:${creds.environment}:${createHash('sha256').update(creds.clientId + creds.clientSecret).digest('hex').slice(0, 16)}`;
    const cached = await this.redis.client.get(cacheKey).catch(() => null);
    if (cached) return cached;

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl(creds.environment)}/v1/oauth2/token`, {
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials',
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      this.logger.error(`PayPal token request failed: ${(error as Error).message}`);
      throw new BadGatewayException('Could not reach PayPal. Please try again in a moment.');
    }
    if (!res.ok) {
      this.logger.error(`PayPal rejected our credentials (HTTP ${res.status}) — check client ID/secret and the sandbox/live setting`);
      throw new BadGatewayException('PayPal is not available right now');
    }
    const json = (await res.json()) as { access_token: string; expires_in: number };
    await this.redis.client.set(cacheKey, json.access_token, 'EX', Math.max(60, json.expires_in - 120)).catch(() => undefined);
    return json.access_token;
  }

  /** Create a PayPal order for one of our orders. `custom_id` carries our order id so webhooks can find it. */
  async createOrder(creds: PayPalCredentials, order: Pick<Order, 'id' | 'orderNumber' | 'total' | 'currency'>, attempt: string): Promise<string> {
    const { status, data } = await this.request<{ id?: string; message?: string }>(
      creds,
      'POST',
      '/v2/checkout/orders',
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: order.orderNumber,
            custom_id: order.id,
            invoice_id: order.orderNumber,
            description: `FoneHaus order ${order.orderNumber}`.slice(0, 127),
            amount: { currency_code: order.currency, value: Number(order.total).toFixed(2) },
          },
        ],
        payment_source: { paypal: { experience_context: { brand_name: creds.brandName, shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW' } } },
      },
      { 'PayPal-Request-Id': `${order.orderNumber}-${attempt}` },
    );
    if (status >= 300 || !data?.id) {
      this.logger.error(`PayPal create order failed (HTTP ${status}): ${JSON.stringify(data)?.slice(0, 500)}`);
      throw new BadGatewayException('PayPal could not start the payment. Please try again.');
    }
    return data.id;
  }

  async captureOrder(creds: PayPalCredentials, paypalOrderId: string, orderNumber: string): Promise<{ status: string; capture: PayPalCapture | null; raw: unknown }> {
    const { status, data } = await this.request<{
      status?: string;
      purchase_units?: Array<{ payments?: { captures?: Array<{ id: string; status: string; amount?: { currency_code: string; value: string }; custom_id?: string }> } }>;
    }>(creds, 'POST', `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, undefined, { 'PayPal-Request-Id': `capture-${paypalOrderId}`, Prefer: 'return=representation' });

    if (status >= 300) {
      this.logger.warn(`PayPal capture for ${orderNumber} failed (HTTP ${status}): ${JSON.stringify(data)?.slice(0, 400)}`);
      return { status: 'FAILED', capture: null, raw: data };
    }
    const c = data?.purchase_units?.[0]?.payments?.captures?.[0];
    return {
      status: data?.status ?? 'UNKNOWN',
      capture: c ? { id: c.id, status: c.status, amount: c.amount, customId: c.custom_id } : null,
      raw: data,
    };
  }

  /** Ask PayPal whether a webhook call is genuine (signature verification happens on their side). */
  async verifyWebhook(creds: PayPalCredentials, headers: Record<string, string | string[] | undefined>, event: unknown): Promise<boolean> {
    if (!creds.webhookId) {
      this.logger.error('PayPal webhook received but no webhook ID is configured — rejecting');
      return false;
    }
    const h = (name: string) => {
      const v = headers[name];
      return Array.isArray(v) ? v[0] : v;
    };
    const { status, data } = await this.request<{ verification_status?: string }>(creds, 'POST', '/v1/notifications/verify-webhook-signature', {
      auth_algo: h('paypal-auth-algo'),
      cert_url: h('paypal-cert-url'),
      transmission_id: h('paypal-transmission-id'),
      transmission_sig: h('paypal-transmission-sig'),
      transmission_time: h('paypal-transmission-time'),
      webhook_id: creds.webhookId,
      webhook_event: event,
    });
    return status < 300 && data?.verification_status === 'SUCCESS';
  }
}
